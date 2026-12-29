"use client";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Search, ArrowUpRight, Clock3, Layers, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useMemo } from "react";
import { isOverdue, moveMonth, formatDueDate } from "@/lib/dates";
import { monthLabel, isPlanClosed, monthlyPlanFor, monthlyPlanTitle, trackLabel } from "@/lib/plan-month";
import { clearDraft, productionDraftKey, saveDraft, useDraft, type Draft } from "@/lib/draft";
import {
  CLOSED_TASK_STATUSES,
  isDiscarded,
  type Plan,
  type PlanTrack,
  type Project,
  type Task,
  type UserRole,
  type Tag,
} from "@/lib/types";
import { Avatar } from "./avatar";
import { SingleChoice, ProjectChoice, projectOptions, foldText } from "./task-options";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { InlineNotes } from "./project-controls";
import { formatMeta } from "./tag-icon";
import { planProgress } from "@/lib/plan-queue";
import { ProjectSelect } from "./project-choice";

type Summary = Pick<Task, "planId" | "status" | "formatTagIds" | "dueDate" | "assigneeId">;
type Props = {
  projects: Project[];
  initialPlans: Plan[];
  initialTasks: Summary[];
  selectedProjectId?: string;
  currentUserId: string;
  currentUserRole: UserRole;
  canPlan: boolean;
  today: string;
  formatTags?: Tag[];
  preview?: boolean;
  onCreate?: (plan: Plan) => void;
  create?: boolean;
  month?: string;
};
export function planLabel(plan: Plan) {
  return plan.periodMonth ? monthLabel(plan.periodMonth) : plan.title;
}
export function planType(plan: Plan) {
  if (plan.periodMonth) return trackLabel(plan.track);
  // Processo e apresentação não são mais criados aqui, mas os antigos continuam abrindo.
  return plan.kind === "process" ? "Processo" : plan.kind === "presentation" ? "Apresentação" : "Campanha";
}
/** Mês e tipo juntos, para onde o orgânico e o pago aparecem lado a lado. */
export function planOption(plan: Plan) {
  return plan.periodMonth ? planLabel(plan) + " · " + planType(plan) : planLabel(plan);
}
export const TRACKS: { value: PlanTrack; label: string }[] = [
  { value: "organic", label: "Orgânico" },
  { value: "paid", label: "Tráfego pago" },
];
export function PlanProgress({ tasks }: { tasks: Pick<Task, "status">[] }) {
  const { total, done } = planProgress(tasks);
  return (
    <div className="pl-progress" data-complete={total > 0 && done === total}>
      <span>
        <strong>{done}</strong> de {total} <small>finalizados</small>
      </span>
      <i style={total && total < 36 ? { backgroundSize: 100 / total + "% 100%" } : undefined}>
        <b style={{ width: (total ? (100 * done) / total : 0) + "%" }} />
      </i>
    </div>
  );
}
export function Mix({ tasks, tags }: { tasks: Pick<Task, "formatTagIds" | "status">[]; tags: Tag[] }) {
  const mix = new Map<string, number>();
  for (const t of tasks) {
    if (isDiscarded(t)) continue;
    const key = t.formatTagIds?.[0] || "";
    mix.set(key, (mix.get(key) || 0) + 1);
  }
  return (
    <div className="pl-mix">
      {Array.from(mix)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, count]) => {
          const label = tags.find((t) => t.id === id)?.label || "Sem formato";
          const { Icon, tone } = formatMeta(label);
          return (
            <span key={id} data-tone={tone} title={label} aria-label={count + " " + label}>
              <Icon size={15} />
              {count}
            </span>
          );
        })}
    </div>
  );
}
export function Period({
  value,
  change,
  plans,
  current,
  creating = false,
}: {
  value: string;
  change: (v: string) => void;
  plans: Plan[];
  current: string;
  creating?: boolean;
}) {
  const months = Array.from(
    new Set([
      ...plans.map((p) => p.periodMonth || ""),
      ...Array.from({ length: 19 }, (_, i) => moveMonth(current, i - 6)),
      value,
    ]),
  )
    .filter((m) => m && (!creating || m >= current))
    .sort();
  return (
    <div className="pl-period">
      <button
        aria-label="Mês anterior"
        disabled={creating && value === current}
        onClick={() => change(moveMonth(value, -1))}
      >
        <ChevronLeft size={16} />
      </button>
      <SingleChoice
        buttonClass="pl-choice"
        title="Mês do plano"
        value={value}
        choose={change}
        options={() => months.map((id) => ({ id, label: monthLabel(id), hint: id === current ? "Atual" : undefined }))}
      >
        <CalendarDays size={15} />
        {monthLabel(value)}
      </SingleChoice>
      <button aria-label="Próximo mês" onClick={() => change(moveMonth(value, 1))}>
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
type PlanDraft = { projectId: string; type: PlanTrack | "campaign"; period: string; title: string };
function NewPlan({
  draftKey,
  draft,
  projects,
  initialPlans,
  selectedProjectId = "",
  today,
  month,
  preview,
  onCreate,
  close,
  currentUserId,
}: Props & { draftKey: string; draft: Draft<PlanDraft> | null; close: () => void }) {
  const current = today.slice(0, 7);
  const first = month && month > current ? month : current;
  const saved = draft?.value;
  const [period, setPeriod] = useState(saved && saved.period >= current ? saved.period : first);
  const [id, setId] = useState(saved?.projectId || selectedProjectId);
  const [type, setType] = useState<PlanDraft["type"]>(saved?.type || "organic");
  const [title, setTitle] = useState(saved?.title || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const project = projects.find((p) => p.id === id);
  const monthly = type !== "campaign";
  const existing = monthly && monthlyPlanFor(initialPlans, { projectId: id, periodMonth: period, track: type });
  const other = type === "paid" ? "organic" : "paid";
  const otherFree =
    existing && !monthlyPlanFor(initialPlans, { projectId: id, periodMonth: period, track: other }) ? other : null;
  useEffect(() => {
    saveDraft<PlanDraft>(draftKey, { projectId: id, type, period, title });
  }, [draftKey, id, type, period, title]);
  function dismiss(keep: boolean) {
    if (keep && (id || title.trim())) saveDraft<PlanDraft>(draftKey, { projectId: id, type, period, title }, false);
    else clearDraft(draftKey);
    close();
  }
  const base = preview ? "/design-system/os/planos" : "/planos";
  // O plano novo está vazio: a pessoa já cai na montagem da produção.
  function openPlan(planId: string) {
    clearDraft(draftKey);
    saveDraft(productionDraftKey(planId, currentUserId), []);
    location.assign(base + "/" + planId);
  }
  async function save() {
    if (!project || busy || existing) return;
    setBusy(true);
    setError("");
    const body = {
      projectId: id,
      title: monthly ? monthlyPlanTitle(project.name, period, type) : title.trim(),
      kind: "content",
      periodMonth: monthly ? period : undefined,
      track: monthly ? type : undefined,
    } as const;
    try {
      if (preview) {
        const now = new Date().toISOString();
        const plan: Plan = {
          ...body,
          status: "draft",
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
          source: "native",
        };
        onCreate?.(plan);
        openPlan(plan.id);
        return;
      }
      const res = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Não foi possível criar o plano.");
      openPlan(data.plan.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar. Tente novamente.");
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(v) => !v && !busy && dismiss(true)}>
      <DialogContent className="os-create pl-dialog !max-w-[520px]">
        <DialogTitle>Novo plano</DialogTitle>
        <div className="pl-fields">
          <div>
            Projeto
            <ProjectChoice projects={projects} value={id} choose={setId} buttonClass="pc-select" />
          </div>
          <div>
            Tipo
            <ProjectSelect
              label="Tipo de plano"
              value={type}
              change={(v) => setType(v as PlanDraft["type"])}
              options={[
                { value: "organic", label: "Mensal · Orgânico" },
                { value: "paid", label: "Mensal · Tráfego pago" },
                { value: "campaign", label: "Campanha" },
              ]}
            />
          </div>
        </div>
        {monthly ? (
          <>
            <Period value={period} change={setPeriod} plans={initialPlans} current={current} creating />
            <p>
              {existing ? (
                <>
                  {project?.name} já tem o plano {trackLabel(type).toLowerCase()} de {monthLabel(period)}.{" "}
                  {otherFree && (
                    <button className="pl-text pl-inline" onClick={() => setType(otherFree)}>
                      Criar o de {otherFree === "paid" ? "tráfego pago" : "conteúdo orgânico"}
                    </button>
                  )}
                </>
              ) : (
                "Cada cliente tem um plano orgânico e um de tráfego pago por mês. O mês encerra sozinho e as pendências podem ser transferidas."
              )}
            </p>
          </>
        ) : (
          <>
            <InlineNotes
              aria-label="Nome da campanha"
              placeholder="Nome da campanha"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <p>A campanha não tem mês fixo, e o cliente pode ter várias ao mesmo tempo.</p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          {existing ? (
            <>
              <button className="pc-manage" onClick={() => dismiss(false)}>
                Cancelar
              </button>
              <Link className="os-new" href={base + "/" + existing.id} onClick={() => clearDraft(draftKey)}>
                Abrir plano
              </Link>
            </>
          ) : (
            <>
              <button className="pc-manage" onClick={() => dismiss(false)} disabled={busy}>
                Cancelar
              </button>
              <button className="os-new" disabled={!project || (!monthly && !title.trim()) || busy} onClick={save}>
                {busy ? "Criando…" : "Criar plano"}
              </button>
            </>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  );
}
export function PlanosView(props: Props) {
  const {
    projects,
    initialPlans: plans,
    initialTasks,
    today,
    currentUserRole,
    canPlan,
    preview,
    formatTags = [],
  } = props;
  const current = today.slice(0, 7);
  const [month, setMonth] = useState(props.month || current);
  const [projectId, setProject] = useState(props.selectedProjectId || "");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("month");
  const [creating, setCreating] = useState(!!props.create);
  const draftKey = "plano-novo:" + props.currentUserId + (preview ? ":previa" : "");
  const draft = useDraft<PlanDraft>(draftKey);
  const project = projects.find((p) => p.id === projectId);
  const rows = useMemo(() => {
    const byPlan = new Map<string, Summary[]>();
    for (const t of initialTasks) {
      if (!t.planId || isDiscarded(t) || (currentUserRole === "diretor_criativo" && t.assigneeId !== props.currentUserId)) continue;
      if (!byPlan.has(t.planId)) byPlan.set(t.planId, []);
      byPlan.get(t.planId)!.push(t);
    }
    const indexed = new Map(projects.map((p) => [p.id, p]));
    return plans
      .flatMap((plan) => {
        const client = indexed.get(plan.projectId);
        if (
          !client ||
          plan.kind === "brand" ||
          (projectId && client.id !== projectId) ||
          !foldText(client.name + " " + planLabel(plan)).includes(foldText(query.trim()))
        )
          return [];
        const tasks = byPlan.get(plan.id) || [];
        if (!tasks.length && (currentUserRole === "diretor_criativo" || plan.status === "archived")) return [];
        const closed = isPlanClosed(plan, current);
        const open = tasks.filter((t) => !CLOSED_TASK_STATUSES.includes(t.status));
        const late = open.filter((t) => isOverdue(t.dueDate, t.status)).length;
        const next = open
          .map((t) => t.dueDate)
          .filter(Boolean)
          .sort()[0];
        const waiting = open.filter((t) => t.status === "aprovacao_copy" || t.status === "para_aprovacao").length;
        return [{ plan, client, tasks, closed, open, late, next, waiting }];
      })
      .sort(
        (a, b) =>
          Number(a.closed) - Number(b.closed) ||
          Number(!a.plan.periodMonth) - Number(!b.plan.periodMonth) ||
          (b.plan.periodMonth || "").localeCompare(a.plan.periodMonth || "") ||
          a.client.name.localeCompare(b.client.name, "pt-BR") ||
          Number(a.plan.track === "paid") - Number(b.plan.track === "paid"),
      );
  }, [plans, projects, projectId, query, initialTasks, currentUserRole, props.currentUserId, current]);
  const shown = rows.filter(({ plan, closed, open }) =>
    filter === "month"
      ? plan.periodMonth === month || (!plan.periodMonth && !closed && month === current)
      : filter === "extra"
        ? !plan.periodMonth
        : filter === "pending"
          ? closed && open.length
          : true,
  );
  const base = preview ? "/design-system/os/planos" : "/planos";
  const pending = rows.reduce((a, r) => a + (r.closed ? r.open.length : 0), 0);
  const tasks = shown.flatMap((r) => r.tasks);
  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page">
      <header className="os-title">
        <h1>Planos</h1>
        <div className="pl-actions">
          {canPlan && (
            <button className="os-new" onClick={() => setCreating(true)}>
              <Plus size={17} />
              Novo plano
            </button>
          )}
        </div>
      </header>
      <nav className="os-tabs" aria-label="Planos">
        {[
          ["month", "Por mês"],
          ["extra", "Campanhas"],
          ["all", "Todos os planos"],
          ...(pending ? [["pending", "Pendências anteriores · " + pending]] : []),
        ].map(([id, label]) => (
          <button key={id} aria-current={filter === id ? "page" : undefined} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </nav>
      <div className="pl-line pl-filters">
        {filter === "month" && <Period value={month} change={setMonth} plans={plans} current={current} />}
        {filter === "month" && month !== current && (
          <button className="pl-text" onClick={() => setMonth(current)}>
            Mês atual
          </button>
        )}
        <div className="pl-actions">
          <label className="pl-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Buscar cliente ou plano"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button aria-label="Limpar busca" onClick={() => setQuery("")}>
                <X size={14} />
              </button>
            )}
          </label>
          <SingleChoice
            title="Projeto"
            buttonClass="pc-select"
            value={projectId}
            choose={setProject}
            options={() => [
              { id: "", label: "Todos os projetos", icon: <Layers size={16} /> },
              ...projectOptions(projects),
            ]}
          >
            {project ? (
              <>
                <Avatar name={project.name} imageUrl={project.avatarUrl} size={22} />
                {project.name}
              </>
            ) : (
              <>
                <Layers size={16} />
                Todos os projetos
              </>
            )}
          </SingleChoice>
        </div>
      </div>
      <div className="pl-surface">
        <div className="pl-line pl-overview">
          <div>
            <h2>
              {filter === "month"
                ? "Produção do mês"
                : filter === "pending"
                  ? "Pendências de planos encerrados"
                  : filter === "extra"
                    ? "Campanhas"
                    : "Todos os períodos"}
            </h2>
            <p>
              {shown.length} {shown.length === 1 ? "plano" : "planos"}
              {filter === "month" && month === current && shown.some((r) => !r.plan.periodMonth)
                ? " · Inclui campanhas em andamento"
                : ""}
            </p>
          </div>
          {tasks.length > 0 && <PlanProgress tasks={tasks} />}
        </div>
        <div className="pl-grid pl-head">
          <span>Cliente e plano</span>
          <span>Formatos</span>
          <span>Produção</span>
          <span>Próxima entrega</span>
          <span>Com o cliente</span>
        </div>
        {shown.map(({ plan, client, tasks, closed, open, late, next, waiting }) => (
          <Link className="pl-grid pl-entry" key={plan.id} href={base + "/" + plan.id} prefetch={false}>
            <div className="pl-person">
              <Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={40} />
              <div>
                <strong>{client.name}</strong>
                <small>
                  <span className="pl-track" data-paid={plan.track === "paid"}>
                    {planType(plan)}
                  </span>{" "}
                  {planLabel(plan)}
                  {closed && " · Encerrado"}
                </small>
              </div>
            </div>
            {tasks.length ? <Mix tasks={tasks} tags={formatTags} /> : <small>Sem itens</small>}
            {tasks.length ? (
              <PlanProgress tasks={tasks} />
            ) : (
              <span className="pl-text">{canPlan ? "Planejar produção" : "Em planejamento"}</span>
            )}
            <div className="pl-next" data-late={!!late && !closed}>
              {closed ? (
                open.length ? (
                  open.length + " pendentes"
                ) : (
                  "Encerrado"
                )
              ) : late ? (
                <>
                  <Clock3 size={14} />
                  {late} em atraso
                </>
              ) : next ? (
                formatDueDate(next)
              ) : !open.length && tasks.length ? (
                "Concluído"
              ) : (
                "Sem data"
              )}
            </div>
            <span className="pl-wait" data-active={!!waiting && !closed}>
              {closed ? "Arquivado" : waiting ? waiting + " em análise" : "Sem pendências"}
            </span>
            <ArrowUpRight size={17} />
          </Link>
        ))}
        {!shown.length && (
          <div className="pl-empty">
            Nenhum plano encontrado.{" "}
            {query || projectId ? (
              <button
                className="pl-text"
                onClick={() => {
                  setQuery("");
                  setProject("");
                }}
              >
                Limpar filtros
              </button>
            ) : (
              <button
                className="pl-text"
                onClick={() => {
                  setFilter("month");
                  setMonth(current);
                }}
              >
                Ver mês atual
              </button>
            )}
          </div>
        )}
      </div>
      {(creating || draft?.open) && canPlan && (
        <NewPlan
          {...props}
          draftKey={draftKey}
          draft={draft}
          selectedProjectId={projectId}
          month={month}
          close={() => setCreating(false)}
        />
      )}
    </main>
  );
}
