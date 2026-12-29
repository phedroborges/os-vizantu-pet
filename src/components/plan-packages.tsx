"use client";
import { useState, useEffect } from "react";
import { Camera, ChevronRight, Minus, Plus, PackageOpen } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { formatMeta } from "./tag-icon";
import { PieceHint } from "./piece-hint";
import { InlineNotes, CompletionMark } from "./project-controls";
import { Avatar } from "./avatar";
import { MemberChoice, foldText } from "./task-options";
import { formatRequiresCapture } from "@/lib/approval-workflow";
import { formatDueDate } from "@/lib/dates";
import { packagePrep, prepSummary } from "@/lib/package-prep";
import { useConfirm } from "./confirm-dialog";
import { PlanProgress, Mix } from "./planos-view";
import { CLIENT_ASSIGNEE, inheritsCaptureEditor, packageAssignee } from "@/lib/assignee-inheritance";
import { clearDraft, saveDraft, type Draft } from "@/lib/draft";
import { MAX_ITEMS, themeLines, themesProblem } from "@/lib/plan-themes";
import { isDiscarded, type Member, type Plan, type PlanCaptacao, type PlanItemApproval, type Project, type Task, type Tag } from "@/lib/types";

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
              : "Cada tipo com quantidade vira um pacote. Temas e equipe podem ficar para depois."}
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
                  <PieceHint label={tag.label} />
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
          {!tags.length && <p>Nenhum tipo de peça disponível.</p>}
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
/** Pacote com o que já existe no plano. Só o PackageBuilder cria conteúdo novo. */
export function NewPackage({ plan, project, members, tags, packages, preview, tasks, drafted, close, produce, created, moved, finish }: Common & {
  /** Conteúdos esperando na montagem de novos, para continuar de onde parou. */
  drafted: number;
  close: () => void;
  produce: () => void;
  created: (pack: PlanCaptacao) => void;
  moved: (task: Task) => void;
  finish: (pack: PlanCaptacao) => void;
}) {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [capture, setCapture] = useState<boolean>();
  const [editor, setEditor] = useState<string>();
  const [recorder, setRecorder] = useState<string>();
  const [saved, setSaved] = useState<PlanCaptacao>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const formatOf = (task: Task) => tags.filter((tag) => task.formatTagIds.includes(tag.id)).map((tag) => tag.label);
  const items = tasks
    .filter((task) => !isDiscarded(task) && (!saved || task.captacaoId !== saved.id))
    .sort((a, b) => Number(!!a.captacaoId) - Number(!!b.captacaoId) || a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
  const shown = items.filter((task) => foldText([task.name, ...formatOf(task)].join(" ")).includes(foldText(query.trim())));
  const chosen = items.filter((task) => picked.includes(task.id));
  const formats = [...new Set(chosen.flatMap(formatOf))];
  const recorded = capture ?? formatRequiresCapture(formats);
  function suggested() {
    const base = formats.length === 1 ? formats[0] : "Pacote";
    let label = formats.length === 1 ? base : base + " " + (packages.length + 1),
      seq = 1;
    while (packages.some((pack) => pack.label === label)) label = base + " · " + ++seq;
    return label;
  }
  async function send(url: string, method: string, body: object) {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Error(data.error || "Não foi possível salvar. Tente novamente.");
    return data;
  }
  async function create() {
    if (busy) return;
    setBusy(true);
    setError("");
    let pack = saved;
    try {
      if (!pack) {
        const byClient = editor === CLIENT_ASSIGNEE;
        const payload = {
          planId: plan.id,
          label: name.trim() || suggested(),
          packageKind: recorded ? ("capture" as const) : ("creation" as const),
          sequenceOrder: packages.length,
          editingAssigneeId: byClient ? undefined : editor,
          recordingAssigneeId: recorded ? recorder : undefined,
          clientProduces: byClient || undefined,
        };
        pack = preview
          ? { ...payload, id: crypto.randomUUID(), createdAt: new Date().toISOString() }
          : ((await send("/api/plan-captacoes", "POST", payload)).captacao as PlanCaptacao);
        setSaved(pack);
        created(pack);
      }
      for (const task of chosen) {
        moved(
          preview
            ? { ...task, captacaoId: pack.id, ...(inheritsCaptureEditor(task.assigneeId, task.assigneeSource) ? packageAssignee(pack) : {}) }
            : (await send("/api/tasks/" + task.id, "PATCH", { captacaoId: pack.id })).task,
        );
        setPicked((old) => old.filter((id) => id !== task.id));
      }
      finish(pack);
    } catch (e) {
      setError((pack ? "O pacote foi criado, mas faltou adicionar o que continua marcado. " : "") + (e instanceof Error ? e.message : "Tente novamente."));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(v) => !v && !busy && close()}>
      <DialogContent className="os-create pl-dialog !max-w-[640px]" showCloseButton={!busy}>
        <div>
          <DialogTitle>Novo pacote</DialogTitle>
          <p>Escolha o que já existe neste plano. Nenhuma demanda nova é criada.</p>
        </div>
        <InlineNotes aria-label="Nome do pacote" placeholder={suggested()} value={name} disabled={busy || !!saved} onChange={(e) => setName(e.target.value)} />
        <fieldset disabled={busy || !!saved} className="pl-pack-team">
          <div className="pl-role">
            <small>Edição / design</small>
            <MemberChoice value={editor} members={members} client={project} choose={(id) => setEditor(id || undefined)} buttonClass="pc-select" />
          </div>
          <div className="pl-role">
            <button type="button" className="pl-capture" aria-pressed={recorded} onClick={() => setCapture(!recorded)}>
              <Camera size={14} />
              Captação <i />
            </button>
            {recorded && <MemberChoice value={recorder} members={members} choose={(id) => setRecorder(id || undefined)} buttonClass="pc-select" />}
          </div>
        </fieldset>
        {items.length > 0 && <input type="search" aria-label="Buscar demanda" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por título, código ou tipo" />}
        <div className="pl-picker">
          {shown.map((task) => {
            const on = picked.includes(task.id);
            return (
              <button type="button" key={task.id} disabled={busy} aria-pressed={on} onClick={() => setPicked((old) => (on ? old.filter((id) => id !== task.id) : [...old, task.id]))}>
                <CompletionMark done={on} />
                {task.name}
                <small>{packages.find((pack) => pack.id === task.captacaoId)?.label}</small>
              </button>
            );
          })}
          {!shown.length && <p>{items.length ? "Nada encontrado." : "Este plano ainda não tem demandas."}</p>}
        </div>
        {chosen.some((task) => task.captacaoId) && <p>O que já está em outro pacote sai dele.</p>}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" className="pl-text" disabled={busy || !!saved} onClick={produce}>
            {drafted ? "Continuar montagem de novos (" + drafted + ")" : "Criar conteúdos novos"}
          </button>
          <button type="button" className="os-new" disabled={busy || (!!saved && !chosen.length)} onClick={create}>
            {busy ? "Salvando…" : saved ? "Adicionar os que faltam (" + chosen.length + ")" : chosen.length ? "Criar pacote (" + chosen.length + ")" : "Criar pacote vazio"}
          </button>
        </footer>
      </DialogContent>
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
        Nenhum pacote neste plano.{editable && " Em Novo pacote, escolha as demandas que já existem no plano."}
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
