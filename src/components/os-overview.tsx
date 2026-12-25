import { Tally } from "@/components/tally";
import { ArrowDownRight, ArrowUpRight, ChevronRight, Clock3, Search, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import type { DashboardComparison, DashboardMetrics, DashboardPending } from "@/lib/dashboard-metrics";
import type { DashboardPeriod } from "@/lib/dashboard-period";
import { formatDueDate, formatDuration } from "@/lib/dates";
import { TASK_STATUSES } from "@/lib/types";
import { Avatar } from "./avatar";
import { ProductionChart } from "./os-chart";
import type { ClientOption } from "./os-controls";

type Props = {
  metrics: DashboardMetrics;
  comparison?: DashboardComparison;
  projects: ClientOption[];
  period?: DashboardPeriod;
  navigate: (section: "fluxo" | "clientes") => void;
  preview?: boolean;
};

type Queue = "late" | "approval" | "blocked";
const queues: Record<Queue, string> = { late: "Em atraso", approval: "Em aprovação", blocked: "Bloqueadas" };
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
function status(task: DashboardPending) {
  return TASK_STATUSES.find((s) => s.value === task.status)?.label;
}
function delay(days: number) {
  return days === 1 ? "1 dia" : days + " dias";
}

export function Overview({ metrics: m, comparison: c, projects, period, navigate, preview }: Props) {
  const { punctuality: p, periodTotals: volume } = m;
  const approvals = m.pending.filter((t) => t.approvalMs !== undefined).sort((a, b) => b.approvalMs! - a.approvalMs!);
  const late = m.pending.filter((t) => t.delay).sort((a, b) => b.delay - a.delay);
  const blocked = m.pending.filter((t) => t.blocked);
  const byQueue = { approval: approvals, late, blocked };
  const [queue, setQueue] = useState<Queue>(!late.length && approvals.length ? "approval" : "late");
  const [search, setSearch] = useState("");
  const [client, setClient] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const table = useRef<HTMLElement>(null);
  const customers = [...new Set(approvals.map((t) => t.projectId))].map((id) => {
    const tasks = approvals.filter((t) => t.projectId === id);
    return { id, tasks, project: projects.find((p) => p.id === id) };
  });
  const owner = (t: DashboardPending) => m.members.find((a) => a.memberId === t.assigneeId);
  const filtered = byQueue[queue].filter(
    (t) =>
      (!client || t.projectId === client) &&
      normalize([t.name, t.projectName, owner(t)?.name, status(t)].join(" ")).includes(normalize(search.trim())),
  );
  function select(q: Queue, project?: string, scroll = true) {
    setQueue(q);
    setSearch("");
    setClient(project);
    setExpanded(false);
    if (scroll)
      requestAnimationFrame(() => {
        table.current?.focus({ preventScroll: true });
        table.current?.scrollIntoView({ block: "start" });
      });
  }
  const delta = c?.completed ? Math.round(((volume.completed - c.completed) * 100) / c.completed) : undefined;
  const textCount = approvals.filter((t) => t.status === "aprovacao_copy").length;
  const pieces = approvals.length - textCount;

  return (
    <>
      <section className="os-summary" aria-label="Resumo da operação">
        <button onClick={() => navigate("fluxo")}>
          <span>
            Entregas <ArrowUpRight />
          </span>
          <strong><Tally>{volume.completed}</Tally></strong>
          <small title={c ? "Anterior · " + c.completed + " entregas" : undefined}>
            {delta !== undefined ? (
              <>
                <b>
                  {delta < 0 ? <ArrowDownRight /> : delta > 0 ? <ArrowUpRight /> : null}
                  {Math.abs(delta)}%
                </b>{" "}
                vs. anterior
              </>
            ) : (
              volume.created + " criadas"
            )}
          </small>
        </button>
        <button onClick={() => navigate("fluxo")}>
          <span>
            No prazo <ArrowUpRight />
          </span>
          <strong><Tally>{p.delivered ? p.originalRate + "%" : "—"}</Tally></strong>
          <small>{p.delivered ? p.keptOriginal + " de " + p.delivered + " entregas" : "Sem entregas com prazo"}</small>
        </button>
        <button onClick={() => select("approval")}>
          <span>
            Em aprovação <ArrowUpRight />
          </span>
          <strong><Tally>{approvals.length}</Tally></strong>
          <small>
            {textCount} {textCount === 1 ? "texto" : "textos"} · {pieces} {pieces === 1 ? "peça" : "peças"}
          </small>
        </button>
        <button onClick={() => select("late")}>
          <span>
            Em atraso <ArrowUpRight />
          </span>
          <strong><Tally>{late.length}</Tally></strong>
          <small>{late.length ? "Maior atraso de " + delay(late[0].delay) : "Sem atrasos"}</small>
        </button>
        <div className="os-dog" aria-hidden="true" />
      </section>
      <div className="os-pair">
        <ProductionChart metrics={m} period={period} />
        <section className="os-panel os-wait">
          <header>
            <h2>Aguardando aprovação</h2>
            <button aria-label="Analisar clientes" onClick={() => navigate("clientes")}>
              <ArrowUpRight size={20} />
            </button>
          </header>
          {customers.length ? (
            <>
              <div className="os-wait-list">
                {customers.slice(0, 4).map(({ id, tasks, project }) => (
                  <button key={id} onClick={() => select("approval", id)}>
                    <Avatar
                      name={tasks[0].projectName}
                      size={34}
                      color={project?.avatarColor}
                      imageUrl={project?.avatarUrl}
                    />
                    <span>
                      <strong>{tasks[0].projectName}</strong>
                      <small>
                        {tasks.length} {tasks.length === 1 ? "conteúdo" : "conteúdos"}
                      </small>
                    </span>
                    <span className="os-time" title="Espera mais longa">
                      <Clock3 size={13} />
                      {formatDuration(tasks[0].approvalMs!)}
                    </span>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
              <button className="os-more" onClick={() => select("approval")}>
                Ver todas as aprovações ({approvals.length}) <ArrowUpRight size={16} />
              </button>
            </>
          ) : (
            <p className="os-empty">Nenhum conteúdo aguardando o cliente.</p>
          )}
        </section>
      </div>
      <section ref={table} tabIndex={-1} className="os-panel os-queue" aria-label="Pendências">
        <header>
          <h2>Pendências</h2>
          <div className="os-filters">
            {(Object.keys(queues) as Queue[]).map((q) => (
              <button key={q} aria-pressed={queue === q} onClick={() => select(q, undefined, false)}>
                {queues[q]} <b>{byQueue[q].length}</b>
              </button>
            ))}
          </div>
          <label>
            <Search size={15} />
            <input
              type="search"
              aria-label="Buscar nas pendências"
              placeholder="Buscar tarefa ou pessoa"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </header>
        {client && (
          <button className="os-more" onClick={() => setClient(undefined)}>
            {customers.find((c) => c.id === client)?.tasks[0].projectName} <X size={15} /> Limpar filtro
          </button>
        )}
        <div className="os-row os-columns">
          <span>Tarefa</span>
          <span>Projeto</span>
          <span>Responsável</span>
          <span>Etapa</span>
          <span>{queue === "approval" ? "Espera" : queue === "late" ? "Atraso" : "Prazo"}</span>
        </div>
        {filtered.slice(0, expanded ? undefined : 6).map((t) => {
          const person = owner(t);
          return (
            <Link key={t.id} href={"/tarefas/" + t.id} className="os-row" prefetch={preview ? false : undefined}>
              <strong>{t.name}</strong>
              <span>{t.projectName}</span>
              <span>
                {person && <Avatar name={person.name} imageUrl={person.avatarUrl} size={24} />}
                {person?.name ?? "Sem responsável"}
              </span>
              <span>{status(t)}</span>
              <b className={queue === "late" ? "os-late" : ""}>
                {queue === "approval"
                  ? formatDuration(t.approvalMs!)
                  : queue === "late"
                    ? delay(t.delay)
                    : formatDueDate(t.dueDate)}
              </b>
              <ArrowUpRight size={16} />
            </Link>
          );
        })}
        {!filtered.length && (
          <p className="os-empty">{search ? "Nenhuma tarefa encontrada." : "Nenhuma pendência nesta fila."}</p>
        )}
        {filtered.length > 6 && (
          <button className="os-more" onClick={() => setExpanded(!expanded)}>
            {expanded ? "Mostrar menos" : "Ver todas (" + filtered.length + ")"}
          </button>
        )}
      </section>
    </>
  );
}
