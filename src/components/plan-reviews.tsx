"use client";
import { useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  History,
  Image as ImageIcon,
  MessageCircle,
  Send,
  type LucideIcon,
} from "lucide-react";
import { isDiscarded, type Plan, type Tag, type Task, type PlanApprovalResponse, type PlanItemApproval, type Project } from "@/lib/types";
import { canReviewItem, approvalRound, approvalStage, type ApprovalStage } from "@/lib/approval-workflow";
import { APPROVAL_DISPLAY_LABELS, approvalDisplay } from "@/lib/approval-history";
import { externalReviewNote, missingForRound } from "@/lib/plan-review";
import { missingForApproval, NO_SCRIPT_HINT } from "@/lib/task-readiness";
import { Dialog, DialogTitle, DialogContent } from "./ui/dialog";
import { CompletionMark, InlineNotes } from "./project-controls";
import { ClientLinkPanel } from "./client-link-panel";
import { ProjectSelect } from "./project-choice";
import { formatMeta } from "./tag-icon";
import { ApprovalSteps } from "./approval-steps";
import type { StepTone } from "@/lib/client-steps";

type Decision = PlanApprovalResponse["status"];
type Props = {
  project: Project;
  plan: Plan;
  tasks: Task[];
  tags: Tag[];
  editable: boolean;
  closed: boolean;
  preview: boolean;
  open: (t: Task) => void;
  approvals: PlanItemApproval[];
  responses: PlanApprovalResponse[];
  onRound: (tasks: Task[], stage: ApprovalStage) => void;
  onDecision: (response: PlanApprovalResponse) => void;
};
const STAGES: { stage: ApprovalStage; title: string; done: string; send: string; Icon: LucideIcon }[] = [
  { stage: "copy", title: "Texto e referência", done: "liberados", send: "Enviar textos", Icon: FileText },
  { stage: "creative", title: "Material", done: "aprovados", send: "Enviar materiais", Icon: ImageIcon },
];
/** O mesmo rótulo que a equipe lê decide a cor e o ícone da etapa. */
function stepTone(label: string): StepTone {
  if (["Aprovado", "Finalizado", "Liberado", "Liberado para criação"].includes(label)) return "done";
  if (label === "Em análise" || label === "Reenviado ao cliente") return "client";
  if (label === "Ajuste solicitado" || label === "Reprovado") return "adjust";
  if (label === "Pronto para enviar") return "ready";
  if (label.startsWith("Falta")) return "missing";
  return label === "Depois do texto" ? "locked" : "working";
}
function CopyDrive({ url }: { url: string }) {
  const [status, setStatus] = useState("");
  return (
    <div className="pl-actions">
      <a className="pl-text" href={url} target="_blank" rel="noreferrer">
        Material <ExternalLink size={13} />
      </a>
      <button
        className="pl-text"
        data-success={status === "Copiado"}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setStatus("Copiado");
            setTimeout(() => setStatus(""), 2200);
          } catch {
            setStatus("Tentar novamente");
          }
        }}
      >
        {status === "Copiado" ? <Check size={14} /> : <Copy size={14} />}
        {status || "Copiar Drive"}
      </button>
    </div>
  );
}
function ResponseForm({
  task,
  version,
  plan,
  preview,
  close,
  onDecision,
}: { task: Task; version: number; close: () => void } & Pick<Props, "plan" | "preview" | "onDecision">) {
  const [source, setSource] = useState<"WhatsApp" | "Drive">("WhatsApp");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [decision, setDecision] = useState<Decision>("approved");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    try {
      const body = {
        taskId: task.id,
        reviewVersion: version,
        source,
        reviewerName: name.trim(),
        comment: note.trim(),
        status: decision,
      };
      if (!preview) {
        const res = await fetch("/api/plans/" + plan.id + "/external-review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw Error((await res.json()).error || "Não foi possível registrar a resposta.");
      }
      onDecision({
        ...body,
        comment: externalReviewNote(source, "equipe da prévia", note),
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      });
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível registrar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(v) => !v && !busy && close()}>
      <DialogContent className="pl-dialog os-create !max-w-[510px]">
        <DialogTitle>Registrar resposta do cliente</DialogTitle>
        <p>
          {task.name} · Material, rodada {approvalRound(version)}
        </p>
        <div className="pl-fields">
          <div>
            Canal
            <ProjectSelect
              label="Canal"
              value={source}
              change={(v) => setSource(v as typeof source)}
              options={["WhatsApp", "Drive"].map((value) => ({ value, label: value }))}
            />
          </div>
          <div>
            Decisão recebida
            <ProjectSelect
              label="Decisão"
              value={decision}
              change={(v) => setDecision(v as Decision)}
              options={[
                { value: "approved", label: "Aprovado" },
                { value: "changes_requested", label: "Pediu ajustes" },
                { value: "rejected", label: "Reprovado" },
              ]}
            />
          </div>
        </div>
        <InlineNotes
          aria-label="Nome do cliente"
          placeholder="Quem respondeu pelo cliente?"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <InlineNotes
          aria-label="Comentário do cliente"
          placeholder={decision === "approved" ? "Comentário do cliente (opcional)" : "Descreva o ajuste ou o motivo"}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <p>Essa decisão encerra a rodada. Seu nome ficará no histórico junto com a origem da resposta.</p>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button className="pc-manage" disabled={busy} onClick={close}>
            Cancelar
          </button>
          <button
            className="os-new"
            disabled={busy || !name.trim() || (decision !== "approved" && !note.trim())}
            onClick={save}
          >
            {busy ? "Salvando…" : "Confirmar resposta"}
          </button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
export function PlanReviews({
  project,
  plan,
  tasks,
  tags,
  editable,
  closed,
  preview,
  open,
  approvals,
  responses,
  onRound,
  onDecision,
}: Props) {
  const [respond, setRespond] = useState<Task>();
  const [stage, setStage] = useState<ApprovalStage>();
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("Todos");
  const [error, setError] = useState("");
  const byId = new Map(approvals.map((a) => [a.taskId, a]));
  const all = tasks
    .map((task) => {
      const approval = byId.get(task.id);
      const history = responses
        .filter((r) => r.taskId === task.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const waiting =
        !!approval &&
        canReviewItem({
          status: task.status,
          materialLink: task.driveLink || null,
          approvalStatus: approval.status,
          reviewVersion: approval.reviewVersion,
        });
      const revision = approval?.reviewVersion ?? 1;
      const creative = revision >= 100;
      const missing = {
        copy: missingForRound(task, approval, "copy"),
        creative: missingForRound(task, approval, "creative"),
      };
      const copyReady = missing.copy?.length === 0,
        materialReady = missing.creative?.length === 0;
      const display =
        approval &&
        approvalDisplay({
          approvalStatus: approval.status,
          reviewVersion: revision,
          taskStatus: task.status,
          hadRequest: history.some(
            (r) => approvalStage(r.reviewVersion) === approvalStage(revision) && r.status !== "approved",
          ),
        });
      const done = task.status === "finalizado" || task.status === "aprovado";
      const adjust = task.status === "ajuste";
      const state = isDiscarded(task) ? "Descartados" : waiting
        ? "Com o cliente"
        : adjust
          ? "Ajustes"
          : copyReady || materialReady
            ? "Prontos"
            : done
              ? "Concluídos"
              : "Em produção";
      const text =
        creative || done
          ? "Liberado"
          : waiting
            ? "Em análise"
            : copyReady
              ? "Pronto para enviar"
              : display
                ? APPROVAL_DISPLAY_LABELS[display]
                : ["rascunho", "aguardando_informacao"].includes(task.status)
                  ? missing.copy?.length
                    ? "Falta " + missing.copy.join(", ")
                    : "Em preparação"
                  : "Liberado";
      const material = done
        ? task.status === "finalizado"
          ? "Finalizado"
          : "Aprovado"
        : creative && waiting
          ? "Em análise"
          : materialReady
            ? "Pronto para enviar"
            : creative && display && display !== "pending"
              ? APPROVAL_DISPLAY_LABELS[display]
              : task.status === "para_aprovacao" && !task.driveLink
                ? "Falta material"
                : task.status === "revisao"
                  ? "Falta " + missingForApproval(task).join(", ")
                  : "Em produção";
      const textTone = stepTone(text);
      const next = textTone !== "done" && material === "Em produção" ? "Depois do texto" : material;
      return {
        task,
        history,
        waiting,
        creative,
        state,
        missing,
        steps: isDiscarded(task) ? [{ label: "Descartado", tone: "locked" as const }] : [
          { label: text, tone: textTone },
          { label: next, tone: stepTone(next) },
        ],
      };
    })
    .sort(
      (a, b) => Number(b.waiting) - Number(a.waiting) || Number(b.state === "Ajustes") - Number(a.state === "Ajustes"),
    );
  const rows = all.filter((r) => !isDiscarded(r.task));
  function ready(s: ApprovalStage) {
    return rows.filter((r) => r.missing[s]?.length === 0);
  }
  function incomplete(s: ApprovalStage) {
    return rows.filter((r) => r.missing[s]?.length);
  }
  async function submit() {
    if (!stage || busy || !ids.length) return;
    setBusy(true);
    setError("");
    try {
      if (!preview) {
        const response = await fetch("/api/plans/" + plan.id + "/approval-round", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage, taskIds: ids }),
        });
        if (!response.ok) {
          const data = await response.json();
          throw Error(
            [
              data.error || "Não foi possível concluir. Confira os itens antes de tentar novamente.",
              ...(data.blockers ?? []),
            ].join("\n"),
          );
        }
      }
      onRound(
        tasks.filter((t) => ids.includes(t.id)),
        stage,
      );
      setStage(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao abrir a rodada.");
    } finally {
      setBusy(false);
    }
  }
  const shown = filter === "Todos" ? rows : all.filter((r) => r.state === filter);
  return (
    <div className="pl-stack">
      <div className="pl-line">
        <div>
          <h2>Revisão do cliente</h2>
          <p>Primeiro o cliente libera o texto e a referência. Depois aprova o material pronto.</p>
        </div>
        {!closed && (
          <ClientLinkPanel
            projectName={project.name}
            projectId={project.id}
            planId={plan.id}
            preview={preview}
            canEdit={editable}
          />
        )}
      </div>
      <ol className="pl-stages">
        {STAGES.map(({ stage: s, title, done, send, Icon }, i) => {
          const count = (tone: StepTone) => rows.filter((r) => r.steps[i]?.tone === tone).length;
          const finished = count("done");
          const notes = [
            [count("client"), "com o cliente"],
            [count("adjust"), "em ajuste"],
            [incomplete(s).length, incomplete(s).length === 1 ? "incompleto" : "incompletos"],
          ].filter(([n]) => n);
          return (
            <li key={s} data-complete={rows.length > 0 && finished === rows.length}>
              <span className="pl-stage-icon">
                <Icon size={18} />
              </span>
              <div className="pl-stage-info">
                <small>Etapa {i + 1}</small>
                <h3>{title}</h3>
              </div>
              {editable && (
                <button
                  className={ready(s).length ? "os-new" : "pc-manage"}
                  disabled={!ready(s).length && !incomplete(s).length}
                  onClick={() => {
                    setError("");
                    setStage(s);
                    setIds(ready(s).map((r) => r.task.id));
                  }}
                >
                  <Send size={14} />
                  {send} ({ready(s).length})
                </button>
              )}
              <div className="pl-progress" data-complete={rows.length > 0 && finished === rows.length}>
                <span>
                  <strong>{finished}</strong> de {rows.length} <small>{done}</small>
                </span>
                <i
                  style={rows.length && rows.length < 36 ? { backgroundSize: 100 / rows.length + "% 100%" } : undefined}
                >
                  <b style={{ width: (rows.length ? (100 * finished) / rows.length : 0) + "%" }} />
                </i>
              </div>
              <p>{notes.length ? notes.map(([n, label]) => n + " " + label).join(" · ") : "Nada pendente"}</p>
            </li>
          );
        })}
      </ol>
      <div className="pl-line">
        <div className="pl-queues">
          {["Todos", "Com o cliente", "Ajustes", "Prontos", ...(all.length > rows.length ? ["Descartados"] : [])].map((key) => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {key} <strong>{key === "Todos" ? rows.length : all.filter((r) => r.state === key).length}</strong>
            </button>
          ))}
        </div>
      </div>
      <div className="pl-surface">
        {shown.map(({ task, history, creative, waiting, steps }) => {
          const { Icon, tone } = formatMeta(
            task.formatTagIds.map((id) => tags.find((t) => t.id === id)?.label).find(Boolean),
          );
          return (
            <div className="pl-review" key={task.id}>
              <span className="pl-kind">
                <span data-tone={tone}>
                  <Icon size={16} />
                </span>
              </span>
              <div>
                <button className="pl-title" onClick={() => open(task)}>
                  {task.name}
                </button>
                {history.length > 0 && (
                  <details>
                    <summary>
                      <History size={13} /> {history[0].reviewerName} ·{" "}
                      {history.length === 1 ? "1 resposta" : history.length + " respostas"}
                    </summary>
                    {history.map((r) => (
                      <p key={r.id}>
                        <b>
                          {r.reviewVersion >= 100 ? "Material" : "Texto"} · {approvalRound(r.reviewVersion)}ª rodada ·{" "}
                          {APPROVAL_DISPLAY_LABELS[r.status]}
                        </b>
                        <br />
                        {r.reviewerName} · {new Date(r.createdAt).toLocaleDateString("pt-BR")}
                        <br />
                        {r.comment}
                      </p>
                    ))}
                  </details>
                )}
              </div>
              <ApprovalSteps steps={steps}>
                {task.driveLink && /^https?:\/\//i.test(task.driveLink) ? <CopyDrive url={task.driveLink} /> : null}
              </ApprovalSteps>
              {waiting && creative && editable ? (
                <button className="pc-manage" onClick={() => setRespond(task)}>
                  <MessageCircle size={14} />
                  Registrar resposta
                </button>
              ) : (
                <button className="pl-text" onClick={() => open(task)}>
                  Ver conteúdo
                </button>
              )}
            </div>
          );
        })}
        {!shown.length && <p className="pl-empty">Nenhum conteúdo nesta fila.</p>}
      </div>
      {respond && (
        <ResponseForm
          task={respond}
          version={byId.get(respond.id)!.reviewVersion}
          preview={preview}
          plan={plan}
          onDecision={onDecision}
          close={() => setRespond(undefined)}
        />
      )}
      {stage && (
        <Dialog open onOpenChange={(v) => !v && !busy && setStage(undefined)}>
          <DialogContent className="pl-dialog os-create !max-w-[560px]">
            <DialogTitle>
              {stage === "copy" ? "Enviar textos para revisão" : "Enviar materiais para revisão"}
            </DialogTitle>
            <p>
              {preview
                ? "Simulação local. Nenhuma mensagem será enviada."
                : stage === "copy"
                  ? "Os textos ficarão disponíveis no portal. Compartilhe o link com o cliente."
                  : "Os materiais ficarão disponíveis no portal. Os avisos do WhatsApp seguem as configurações do projeto."}
            </p>
            <div className="pl-picker">
              {ready(stage).map(({ task }) => (
                <button
                  aria-pressed={ids.includes(task.id)}
                  key={task.id}
                  onClick={() => setIds(ids.includes(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id])}
                >
                  <CompletionMark done={ids.includes(task.id)} />
                  {task.name}
                </button>
              ))}
              {!ready(stage).length && <p>Nenhum conteúdo completo para enviar agora.</p>}
            </div>
            {incomplete(stage).length > 0 && (
              <div className="pl-incomplete">
                <strong>Incompletos, não vão para o cliente ({incomplete(stage).length})</strong>
                <div className="pl-picker">
                  {incomplete(stage).map(({ task, missing }) => (
                    <button
                      key={task.id}
                      disabled={busy}
                      onClick={() => {
                        setStage(undefined);
                        open(task);
                      }}
                    >
                      {task.name}
                      <small>Falta {missing[stage]?.join(", ")}</small>
                    </button>
                  ))}
                </div>
                {incomplete(stage).some((r) => r.missing[stage]?.includes("roteiro")) && <p>{NO_SCRIPT_HINT}</p>}
              </div>
            )}
            {error && <p role="alert">{error}</p>}
            <footer>
              <button className="pc-manage" disabled={busy} onClick={() => setStage(undefined)}>
                Cancelar
              </button>
              <button className="os-new" disabled={busy || !ids.length} onClick={submit}>
                {busy ? "Enviando…" : (preview ? "Simular envio" : "Confirmar envio") + " (" + ids.length + ")"}
              </button>
            </footer>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
