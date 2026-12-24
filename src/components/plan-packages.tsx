"use client";
import { useState, useEffect } from "react";
import { Camera, ChevronRight, Minus, Plus, PackageOpen } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { formatMeta } from "./plan-calendar";
import { InlineNotes, CompletionMark } from "./project-controls";
import { Avatar } from "./avatar";
import { MemberChoice } from "./task-options";
import { formatRequiresCapture } from "@/lib/approval-workflow";
import { formatDueDate } from "@/lib/dates";
import { packagePrep, prepSummary } from "@/lib/package-prep";
import { useConfirm } from "./confirm-dialog";
import { PlanProgress, Mix } from "./planos-view";
import { CLIENT_ASSIGNEE, packageAssignee } from "@/lib/assignee-inheritance";
import { clearDraft, saveDraft, type Draft } from "@/lib/draft";
import { MAX_ITEMS, themeLines, themesProblem } from "@/lib/plan-themes";
import type { Member, Plan, PlanCaptacao, PlanItemApproval, Project, Task, Tag } from "@/lib/types";

function toDraft(rows: Row[]): BuilderDraft {
  return rows.map(({ tag, ...row }) => ({ ...row, tagId: tag.id }));
}
type Common = {
  plan: Plan;
  project: Project;
  members: Member[];
  tags: Tag[];
  packages: PlanCaptacao[];
  preview: boolean;
  tasks: Task[];
};
type Row = { tag: Tag; count: number; capture: boolean; editor?: string; recorder?: string; themes?: string };
export type BuilderDraft = (Omit<Row, "tag"> & { tagId: string })[];
export function draftTotal(draft: Draft<BuilderDraft> | null) {
  return draft?.value.reduce((n, r) => n + r.count, 0) ?? 0;
}
export function PackageBuilder({
  plan,
  project,
  members,
  tags,
  packages,
  preview,
  draftKey,
  draft,
  close,
  add,
  finish,
}: Common & {
  draftKey: string;
  draft: Draft<BuilderDraft> | null;
  close: () => void;
  add: (pack: PlanCaptacao, tasks: Task[]) => void;
  finish: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    tags.map((tag, i) => ({
      count: tags.length === 1 && i === 0 ? 5 : 0,
      capture: formatRequiresCapture([tag.label]),
      ...draft?.value.find((r) => r.tagId === tag.id),
      tag,
    })),
  );
  const [restored] = useState(() => draftTotal(draft) > 0);
  useEffect(() => {
    saveDraft<BuilderDraft>(draftKey, toDraft(rows));
  }, [draftKey, rows]);
  function dismiss(keep: boolean) {
    if (keep && rows.some((r) => r.count)) saveDraft<BuilderDraft>(draftKey, toDraft(rows), false);
    else clearDraft(draftKey);
    close();
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = rows.filter((r) => r.count > 0);
  const total = selected.reduce((n, r) => n + r.count, 0);
  const blocked = selected.some((r) => themesProblem(themeLines(r.themes), r.count));
  const { confirm, ConfirmDialog } = useConfirm();
  async function discard() {
    const themes = rows.reduce((n, r) => n + themeLines(r.themes).length, 0);
    if (
      themes &&
      !(await confirm({
        title: "Descartar montagem",
        message: themes === 1 ? "O tema escrito será apagado." : "Os " + themes + " temas escritos serão apagados.",
        danger: true,
        confirmLabel: "Descartar",
      }))
    )
      return;
    dismiss(false);
  }
  function change(id: string, patch: Partial<Row>) {
    setRows((old) => old.map((r) => (r.tag.id === id ? { ...r, ...patch } : r)));
  }
  function preset(values: Record<string, number>) {
    const ids = new Map(
      Object.keys(values).map((key) => [key, rows.find((r) => formatMeta(r.tag.label).label === key)?.tag.id]),
    );
    if ([...ids.values()].some((v) => !v)) return null;
    return (
      <button
        key={Object.keys(values).join()}
        className="pc-manage"
        disabled={busy}
        onClick={() =>
          setRows(
            rows.map((r) => {
              const key = formatMeta(r.tag.label).label;
              return { ...r, count: ids.get(key) === r.tag.id ? values[key] : 0 };
            }),
          )
        }
      >
        {Object.entries(values)
          .map(([k, v]) => v + " " + (k === "Carrossel" ? "carrosséis" : k === "Estático" ? "estáticos" : k))
          .join(" · ")}
      </button>
    );
  }
  async function create() {
    if (busy || !total || blocked) return;
    setBusy(true);
    setError("");
    let completed = 0;
    try {
      for (const { tag, count, capture, recorder, editor, themes } of selected) {
        const names = themeLines(themes);
        const name = tag.label;
        let label = name,
          seq = 1;
        while (packages.some((p) => p.label === label)) label = name + " · " + ++seq;
        const payload = {
          planId: plan.id,
          label,
          packageKind: capture ? ("capture" as const) : ("creation" as const),
          sequenceOrder: packages.length + completed,
          editingAssigneeId: editor === CLIENT_ASSIGNEE ? undefined : editor,
          recordingAssigneeId: capture ? recorder : undefined,
          clientProduces: editor === CLIENT_ASSIGNEE || undefined,
        };
        let pack: PlanCaptacao, items: Task[];
        if (preview) {
          const now = new Date().toISOString();
          pack = { ...payload, id: crypto.randomUUID(), createdAt: now };
          items = Array.from({ length: count }, (_, index) => ({
            id: crypto.randomUUID(),
            projectId: plan.projectId,
            planId: plan.id,
            planKind: plan.kind,
            captacaoId: pack.id,
            name: names[index] || "Novo conteúdo · " + name + " (" + (index + 1) + ")",
            sequenceOrder: index,
            kind: "conteudo",
            status: "rascunho",
            ...packageAssignee(pack),
            formatTagIds: [tag.id],
            categoryTagIds: [],
            channelTagIds: [],
            lists: ["criativa"],
            images: [],
            comments: [],
            statusHistory: [],
            createdAt: now,
            updatedAt: now,
          }));
        } else {
          const res = await fetch("/api/plan-captacoes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...payload, itemCount: count, formatTagId: tag.id, names }),
          });
          const data = await res.json();
          if (!res.ok) throw Error(data.error || "Não foi possível criar " + name + ".");
          pack = data.captacao;
          items = data.tasks;
        }
        add(pack, items);
        completed++;
        change(tag.id, { count: 0, themes: "" });
      }
      clearDraft(draftKey);
      finish();
    } catch (e) {
      setError(
        (completed ? completed + " pacote(s) já salvo(s). " : "") +
          (e instanceof Error ? e.message : "Confira os pacotes antes de tentar novamente."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(v) => !v && !busy && dismiss(true)}>
      <DialogContent className="os-create pl-dialog pl-builder !max-w-[800px]" showCloseButton={!busy}>
        <div>
          <DialogTitle>Montar produção</DialogTitle>
          <p>
            {restored
              ? "Continuamos de onde você parou. Nada foi criado ainda."
              : "Cada formato com quantidade vira um pacote. Temas e equipe podem ficar para depois."}
          </p>
        </div>
        <div className="pl-actions">
          {preset({ Reels: 8, Carrossel: 2, Stories: 2 })}
          {preset({ Reels: 4, Carrossel: 4, Estático: 4 })}
          {!!total && (
            <button className="pl-text" disabled={busy} onClick={() => setRows(rows.map((r) => ({ ...r, count: 0 })))}>
              Zerar
            </button>
          )}
        </div>
        <fieldset disabled={busy} className="pl-builder-rows">
          {rows.map(({ tag, count, capture, editor, recorder, themes }) => {
            const written = themeLines(themes).length;
            const problem = themesProblem(themeLines(themes), count);
            const { Icon, tone } = formatMeta(tag.label);
            const choose = (n: number) => change(tag.id, { count: Math.min(MAX_ITEMS, Math.max(0, Math.trunc(n))) });
            return (
              <div className="pl-build-row" key={tag.id} data-used={count > 0}>
                <div className="pl-kind">
                  <span data-tone={tone}>
                    <Icon size={16} />
                  </span>
                  {tag.label}
                </div>
                <div className="pl-step">
                  <button aria-label={"Diminuir " + tag.label} disabled={!count} onClick={() => choose(count - 1)}>
                    <Minus size={14} />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={MAX_ITEMS}
                    aria-label={"Quantidade de " + tag.label}
                    value={count || ""}
                    placeholder="0"
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => choose(Number(e.target.value))}
                  />
                  <button
                    aria-label={"Aumentar " + tag.label}
                    disabled={count >= MAX_ITEMS}
                    onClick={() => choose(count + 1)}
                  >
                    <Plus size={14} />
                  </button>
                </div>
                {!!count && (
                  <>
                    <div className="pl-role">
                      <small>Edição / design</small>
                      <MemberChoice
                        value={editor}
                        members={members}
                        client={project}
                        choose={(id) => change(tag.id, { editor: id || undefined })}
                        buttonClass="pc-select"
                      />
                    </div>
                    <div className="pl-role">
                      <button
                        className="pl-capture"
                        aria-pressed={capture}
                        onClick={() => change(tag.id, { capture: !capture })}
                      >
                        <Camera size={14} />
                        Captação <i />
                      </button>
                      {capture && (
                        <MemberChoice
                          value={recorder}
                          members={members}
                          choose={(id) => change(tag.id, { recorder: id || undefined })}
                          buttonClass="pc-select"
                        />
                      )}
                    </div>
                    <div className="pl-themes">
                      <InlineNotes
                        aria-label={"Temas de " + tag.label}
                        placeholder="Escreva ou cole os temas, um por linha"
                        value={themes || ""}
                        onChange={(e) => {
                          const lines = themeLines(e.target.value).length;
                          // Escreveu mais temas que a quantidade: a quantidade acompanha.
                          change(tag.id, {
                            themes: e.target.value,
                            count: lines > written ? Math.min(MAX_ITEMS, Math.max(count, lines)) : count,
                          });
                        }}
                      />
                      {problem ? (
                        <small role="alert">{problem}</small>
                      ) : (
                        !!written && <small>{written + " de " + count + " com tema"}</small>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
          {!tags.length && <p>Cadastre um formato em Tarefas para montar pacotes.</p>}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button className="pc-manage" disabled={busy} onClick={discard}>
            {total ? "Descartar" : "Cancelar"}
          </button>
          <button className="os-new" disabled={busy || !total || blocked} onClick={create}>
            {busy
              ? "Criando…"
              : selected.length > 1
                ? "Criar " + selected.length + " pacotes com " + total + " conteúdos"
                : "Criar pacote com " + total + (total === 1 ? " conteúdo" : " conteúdos")}
          </button>
        </footer>
      </DialogContent>
      {ConfirmDialog}
    </Dialog>
  );
}
export function PlanPackages({ packages, tasks, approvals, dates, members, tags, project, editable, open }: Pick<Common, "packages" | "tasks" | "members" | "tags" | "project"> & {
  approvals: PlanItemApproval[];
  dates: Record<string, string>;
  editable: boolean;
  open: (id: string) => void;
}) {
  if (!packages.length)
    return (
      <div className="pl-empty">
        <PackageOpen size={26} />
        Nenhum pacote neste plano.{editable && " Monte a produção escolhendo as quantidades por formato."}
      </div>
    );
  return (
    <div className="pl-surface">
      <div className="pl-grid pl-head pk-grid">
        <span>Pacote</span>
        <span>Data</span>
        <span>Quem faz</span>
        <span>Preparo</span>
        <span>Andamento</span>
        <span />
      </div>
      {packages.map((pack) => {
        const items = tasks.filter((task) => task.captacaoId === pack.id);
        const date = dates[pack.id];
        const prep = packagePrep({ pack, date, tasks: items, approvals });
        const person = members.find((member) => member.id === pack.editingAssigneeId);
        const recorder = members.find((member) => member.id === pack.recordingAssigneeId);
        const team = [recorder, person?.id === recorder?.id ? undefined : person].filter((member) => member !== undefined);
        return (
          <button type="button" className="pl-grid pl-entry pk-grid" key={pack.id} onClick={() => open(pack.id)}>
            <span className="pk-name">
              <strong>{pack.label}</strong>
              <span>
                <Mix tasks={items} tags={tags} />
                {prep.capture ? <small><Camera size={13} />Com gravação</small> : null}
              </span>
            </span>
            <span>{date ? formatDueDate(date) : <small>Sem data</small>}</span>
            <span className="pk-team">
              {team.map((member) => (
                <span key={member.id}><Avatar name={member.name} imageUrl={member.avatarUrl} size={24} />{member.name.split(" ")[0]}</span>
              ))}
              {pack.clientProduces ? <span><Avatar name={project.name} imageUrl={project.avatarUrl} color={project.avatarColor} size={24} />{project.name}</span> : null}
              {!team.length && !pack.clientProduces ? <small>Ninguém</small> : null}
            </span>
            <span className="pk-state" data-ready={prep.total > 0 && (prep.finished || !prep.missing)}>
              <CompletionMark done={prep.total > 0 && (prep.finished || !prep.missing)} />
              {prepSummary(prep)}
            </span>
            <PlanProgress tasks={items} />
            <ChevronRight size={17} />
          </button>
        );
      })}
    </div>
  );
}
