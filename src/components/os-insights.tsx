import { Tally } from "@/components/tally";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown, ArrowRight, CircleAlert, MessageSquare, CheckCircle2 } from "lucide-react";
import {
  TIMED_STATUSES,
  type DashboardMetrics,
  type DashboardMemberMetric,
  type DashboardClientStage,
} from "@/lib/dashboard-metrics";
import { formatDuration, formatDueDate } from "@/lib/dates";
import type { DashboardPeriod } from "@/lib/dashboard-period";
import type { ClientOption } from "./os-controls";
import { ProductionChart } from "./os-chart";
import { Avatar } from "./avatar";
import { TeamRanking } from "./team-ranking";
import type { MetricKey } from "./dashboard-view";

type Tab = "fluxo" | "clientes" | "equipe" | "producao" | "qualidade";
type Props = {
  m: DashboardMetrics;
  projects: ClientOption[];
  period?: DashboardPeriod;
  info: (key: MetricKey) => ReactNode;
};
type Field = [string, string | number, string];
const duration = (v?: number) => (v == null ? "—" : v === 0 ? "0 min" : formatDuration(v));
const percent = (v: number, total: number) => (total ? Math.round((100 * v) / total) + "%" : "—");
const count = (v: number, s: string, p: string) => v + " " + (v === 1 ? s : p);
const date = (v?: string) => (v ? formatDueDate(v) : "—");
const approval = (key: string) => key === "aprovacao_copy" || key === "para_aprovacao";

function Strip({ values, dog }: { values: Field[]; dog: string }) {
  return (
    <section className="os-summary os-strip" aria-label="Resumo da seção">
      {values.map(([title, value, note]) => (
        <div key={title}>
          <span>{title}</span>
          <strong data-long={String(value).length >= 7}><Tally>{value}</Tally></strong>
          <small>{note}</small>
        </div>
      ))}
      <div className="os-dog" style={{ backgroundImage: "url(/os/" + dog + "-p.webp)" }} aria-hidden="true" />
    </section>
  );
}
function Panel({
  title,
  hint,
  action,
  children,
  caption,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  caption?: string;
}) {
  return (
    <section className="os-panel os-detail">
      <header>
        <h2>
          {title}
          {hint}
        </h2>
        {action}
      </header>
      {caption && <p className="os-caption">{caption}</p>}
      {children}
    </section>
  );
}
function Switch({ labels, index, onChange }: { labels: string[]; index: number; onChange: (n: number) => void }) {
  return (
    <div className="os-segment">
      {labels.map((label, i) => (
        <button key={label} aria-pressed={index === i} onClick={() => onChange(i)}>
          {label}
        </button>
      ))}
    </div>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="os-empty">{children}</p>;
}
function Person({ member }: { member: DashboardMemberMetric }) {
  return (
    <span className="os-identity">
      <Avatar name={member.name} imageUrl={member.avatarUrl} size={34} />
      <span>
        <strong>{member.name}</strong>
        <small>{member.area === "criacao" ? "Criação" : "Estratégia"}</small>
      </span>
    </span>
  );
}
function Meter({ values, max }: { values: number[]; max: number }) {
  return (
    <span className="os-meter" aria-hidden="true">
      {values.map((v, i) => (
        <i key={i} style={{ width: (100 * v) / Math.max(max, 1) + "%" }} />
      ))}
    </span>
  );
}
function ProjectBadge({ id, name, projects }: { id: string; name: string; projects: ClientOption[] }) {
  const project = projects.find((p) => p.id === id);
  return <Avatar name={name} imageUrl={project?.avatarUrl} color={project?.avatarColor} size={34} />;
}

function Team({ m, period, info }: Props) {
  const [selected, setSelected] = useState("");
  const [byLoad, setByLoad] = useState(0);
  const people = m.members.toSorted((a, b) => (byLoad ? b.totalActivity - a.totalActivity : b.openTasks - a.openTasks));
  const person = people.find((p) => p.memberId === selected) ?? people[0];
  const steps = person
    ? TIMED_STATUSES.filter((s) => person.statusTasks[s.value])
        .map(({ label, value }) => ({ label, value, avg: person.statusMs[value] / person.statusTasks[value] }))
        .sort((a, b) => b.avg - a.avg)
    : [];
  const max = Math.max(1, ...people.map((p) => p.totalActivity));
  return (
    <>
      <TeamRanking ranking={m.ranking} periodLabel={period?.label.toLowerCase()} compares={!!period?.previous} />
      <Panel
        title="Carga e atividade"
        hint={info("participacao")}
        action={<Switch labels={["Por carga", "Por atividade"]} index={byLoad} onChange={setByLoad} />}
        caption="As ações somam criações, alterações e comentários. A carga considera tarefas abertas no fim do período."
      >
        <div className="os-facts">
          {[
            ["Maior carga", m.mostLoaded?.name],
            ["Mais ações", m.mostActive?.name],
            ["Maior tempo de criação", m.slowestCreative?.name],
            ["Sem ações ou carteira", m.idleMembers.map((x) => x.name).join(", ") || "—"],
          ].map(([a, b]) => (
            <div key={a}>
              {a}
              <strong>{b || "—"}</strong>
            </div>
          ))}
        </div>
        <div className="os-activity os-col-label">
          <span>Pessoa</span>
          <span>Abertas</span>
          <span>Criadas</span>
          <span>Alterações</span>
          <span>Comentários</span>
          <span>Total de ações</span>
        </div>
        {people.map((p) => (
          <div key={p.memberId} className="os-activity">
            <Person member={p} />
            <b data-label="Abertas">{p.openTasks}</b>
            <span data-label="Criadas">{p.created}</span>
            <span data-label="Alterações">{p.changes}</span>
            <span data-label="Comentários">{p.comments}</span>
            <span className="os-activity-count">
              <Meter values={[p.created, p.changes, p.comments]} max={max} />
              {p.totalActivity}
            </span>
          </div>
        ))}
      </Panel>
      {person && (
        <Panel
          title="Tempo por etapa"
          hint={info("gargalos")}
          caption="Escolha uma pessoa para ver as etapas mais demoradas. A espera pelo cliente fica fora da média da equipe."
        >
          <div className="os-people">
            {people.map((p) => (
              <button key={p.memberId} onClick={() => setSelected(p.memberId)} aria-pressed={p === person}>
                <Person member={p} />
              </button>
            ))}
          </div>
          <div className="os-breakdown">
            <span>
              Média por tarefa{" "}
              <b>{duration(person.timedTasks ? person.totalStatusMs / person.timedTasks : undefined)}</b>
            </span>
            <span>
              Tarefas medidas <b>{person.timedTasks}</b>
            </span>
            <span>
              Produção <b>{duration(person.workingMs)}</b>
            </span>
            <span>
              Fila <b>{duration(person.waitingMs)}</b>
            </span>
            <span>
              Com o cliente <b>{duration(person.clientMs)}</b>
            </span>
          </div>
          {steps.length ? (
            <>
              <div className="os-step-row os-col-label">
                <span>Etapa</span>
                <span>Tempo médio por tarefa</span>
                <span>Tarefas</span>
                <span>Maior tempo</span>
              </div>
              {steps.map((s) => (
                <div key={s.value} className="os-step-row">
                  <span>
                    {s.label}
                    {approval(s.value) && <small>Cliente</small>}
                  </span>
                  <span className={approval(s.value) ? "os-client-meter" : ""}>
                    <Meter values={[s.avg]} max={steps[0].avg} />
                    <b>{duration(s.avg)}</b>
                  </span>
                  <span data-label="Tarefas">{person.statusTasks[s.value]}</span>
                  <span data-label="Maior tempo">{duration(person.statusMaxMs[s.value])}</span>
                </div>
              ))}
            </>
          ) : (
            <Empty>Sem tempo registrado neste período.</Empty>
          )}
        </Panel>
      )}
    </>
  );
}
function Flow({ m, info, period }: Props) {
  const f = m.flowEfficiency,
    p = m.punctuality,
    l = m.leadTime;
  const [mode, setMode] = useState(0);
  const [active, setActive] = useState<number>();
  const rows =
    m.bucketUnit === "dia" && period?.range
      ? m.cumulativeFlow.filter((r) => r.start >= period.range!.from)
      : m.cumulativeFlow;
  const point = rows[active ?? rows.length - 1] ?? rows.at(-1);
  const highest = Math.max(1, ...rows.map((r) => (mode ? r.em_andamento + r.nao_iniciada : r.total)));
  const avg = (v: number) => duration(f.tasks ? v / f.tasks : undefined);
  const ratio = f.workingMs + f.waitingMs ? f.ratio : undefined;
  return (
    <>
      <Strip
        dog="salsicha"
        values={[
          ["Criadas", m.periodTotals.created, "No período"],
          ["Finalizadas", m.periodTotals.completed, "No período"],
          [
            "No prazo original",
            percent(p.keptOriginal, p.delivered),
            p.delivered ? p.keptOriginal + " de " + p.delivered + " entregas" : "Sem entregas com prazo",
          ],
          ["Em atraso", m.overdueTasks, "No fim do período"],
        ]}
      />
      <div className="os-duo os-asym">
        <Panel
          title="Fluxo de tarefas"
          hint={info("fluxo")}
          action={<Switch labels={["Todas", "Fila e produção"]} index={mode} onChange={setMode} />}
          caption={
            period?.range
              ? "Situação ao fim de cada " + (m.bucketUnit === "mes" ? "mês" : m.bucketUnit) + "."
              : "Situação ao fim de cada uma das últimas 8 semanas."
          }
        >
          {point && (
            <div className="os-key">
              <span>
                Na fila <b>{point.nao_iniciada}</b>
              </span>
              <span>
                Em produção <b>{point.em_andamento}</b>
              </span>
              {!mode && (
                <span>
                  Entregues <b>{point.feita}</b>
                </span>
              )}
              <b>{point.label}</b>
            </div>
          )}
          <div className="os-stacks" onPointerLeave={() => setActive(undefined)} onBlur={() => setActive(undefined)}>
            {rows.map((r, i) => (
              <button
                key={r.start}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                data-current={active === i}
                aria-label={
                  r.label +
                  ", " +
                  r.nao_iniciada +
                  " na fila, " +
                  r.em_andamento +
                  " em produção, " +
                  r.feita +
                  " entregues"
                }
              >
                {[r.nao_iniciada, r.em_andamento, mode ? 0 : r.feita].map((v, j) => (
                  <i key={j} style={{ height: (100 * v) / highest + "%" }} />
                ))}
              </button>
            ))}
          </div>
          <div className="os-endpoints">
            <span>{rows.at(0)?.label}</span>
            <span>{rows.length > 1 ? rows.at(-1)?.label : ""}</span>
          </div>
        </Panel>
        <Panel title="Eficiência do fluxo" hint={info("eficiencia")}>
          <div className="os-dial">
            <svg viewBox="0 0 220 120" aria-hidden="true">
              <path d="M12 110 A98 98 0 0 1 208 110" fill="none" stroke="var(--rule)" strokeWidth="20" />
              <path
                d="M12 110 A98 98 0 0 1 208 110"
                fill="none"
                stroke="var(--violet)"
                strokeWidth="20"
                pathLength="100"
                strokeDasharray={(ratio ?? 0) + " 100"}
              />
            </svg>
            <div>
              <b><Tally>{ratio == null ? "—" : ratio + "%"}</Tally></b>
              <small>do tempo da equipe</small>
            </div>
          </div>
          <div className="os-stat-list">
            {[
              ["Produção", f.workingMs],
              ["Espera interna", f.waitingMs],
              ["Espera pelo cliente", f.clientMs],
            ].map(([a, b]) => (
              <div key={a}>
                {a} por tarefa<b>{avg(Number(b))}</b>
              </div>
            ))}
          </div>
        </Panel>
      </div>
      <div className="os-duo os-asym">
        <ProductionChart metrics={m} period={period} info={info("entrada")} />
        <Panel title="Tempo em atraso" hint={info("atraso")} caption="Tarefas abertas por faixa de atraso">
          <div className="os-late-bars">
            {m.delayBuckets.map((d) => (
              <div key={d.label}>
                <span>{d.label}</span>
                <Meter max={Math.max(...m.delayBuckets.map((x) => x.count))} values={[d.count]} />
                <b>{d.count}</b>
              </div>
            ))}
          </div>
          <div className="os-note">
            {m.overdueTasks
              ? percent(m.overdueTasks, m.activeTasks) + " das tarefas abertas estão atrasadas."
              : "Nenhuma tarefa em atraso."}
          </div>
        </Panel>
      </div>
      <div className="os-duo">
        <Panel title="Tempo até a conclusão" hint={info("previsibilidade")}>
          {l.samples ? (
            <>
              <div className="os-hist">
                {l.histogram.map((h) => (
                  <div key={h.label}>
                    <b>{h.count}</b>
                    <i style={{ height: (h.count / Math.max(...l.histogram.map((k) => k.count))) * 75 + "%" }} />
                    <small>{h.label}</small>
                  </div>
                ))}
              </div>
              <div className="os-breakdown">
                <span>
                  Mediana <b>{duration(l.p50Ms)}</b>
                </span>
                <span>
                  Prazo de 85% <b>{duration(l.p85Ms)}</b>
                </span>
                <span>
                  Média <b>{duration(l.averageMs)}</b>
                </span>
              </div>
            </>
          ) : (
            <Empty>Sem entregas para medir.</Empty>
          )}
        </Panel>
        <Panel title="Cumprimento de prazos" hint={info("promessa")}>
          {p.delivered ? (
            <>
              {[p.keptOriginal, p.keptCurrent].map((v, i) => (
                <div className="os-on-time" key={i}>
                  <div>
                    <span>
                      {i ? "Prazo atual" : "Prazo original"}
                      <small>
                        {v} de {p.delivered} entregas
                      </small>
                    </span>
                    <b>{percent(v, p.delivered)}</b>
                  </div>
                  <Meter values={[v]} max={p.delivered} />
                </div>
              ))}
              <p className="os-note">
                Em média, as entregas fecharam{" "}
                {p.averageSlipDays
                  ? Math.abs(p.averageSlipDays).toLocaleString("pt-BR") +
                    " dias " +
                    (p.averageSlipDays > 0 ? "depois do" : "antes do")
                  : "no"}{" "}
                prazo original.
              </p>
            </>
          ) : (
            <Empty>Sem entregas com prazo.</Empty>
          )}
        </Panel>
      </div>
    </>
  );
}

function Tasks({ items, comments = false }: { items: DashboardMetrics["reworkTasks"]; comments?: boolean }) {
  return items.length ? (
    <div>
      {items.map((t) => (
        <Link key={t.id} href={"/tarefas/" + t.id} className="os-task">
          <span>
            <strong>{t.name}</strong>
            <small>{t.projectName}</small>
          </span>
          {comments ? (
            <b>
              <MessageSquare size={14} />
              {t.count}
            </b>
          ) : (
            <span>
              <strong>{duration(t.totalMs)}</strong>
              <small>{t.visits}× em ajuste</small>
            </span>
          )}
          <ArrowUpRight size={16} />
        </Link>
      ))}
    </div>
  ) : (
    <Empty>Sem registros neste período.</Empty>
  );
}
function Production({ m, info }: Props) {
  const [area, setArea] = useState(0);
  const members = m.members
    .filter((p) => !area || p.area === (area === 1 ? "estrategia" : "criacao"))
    .map((p) => {
      const creation = p.area === "criacao";
      return {
        p,
        team: creation ? p.creativeAverageMs : p.strategyAverageMs,
        wait: creation ? p.creativeClientAverageMs : p.strategyClientAverageMs,
        n: creation ? p.creativeDeliveries : p.strategyTasks,
      };
    })
    .filter((p) => p.team != null)
    .sort((a, b) => b.team! - a.team!);
  const max = Math.max(1, ...members.map((x) => x.team! + (x.wait ?? 0)));
  const maxPhase = Math.max(1, ...m.phases.map((x) => x.teamMs + x.clientMs));
  return (
    <>
      <Strip
        dog="pastor"
        values={[
          ["Ciclo criativo", duration(m.averageCreativeMs), "Média da equipe"],
          ["Espera pela peça", duration(m.averageCreativeClientMs), "Média por entrega"],
          ["Ciclos fechados", m.creativeDeliveries, "Entregas medidas"],
          [
            "Retrabalho",
            percent(m.reworkedTasks, m.creativeTasks),
            m.reworkedTasks + " de " + m.creativeTasks + " tarefas",
          ],
        ]}
      />
      <Panel
        title="Da estratégia à publicação"
        hint={info("fases")}
        action={
          <div className="os-key os-split-key">
            <span>Equipe</span>
            <span>Cliente</span>
          </div>
        }
      >
        <div className="os-phases">
          {m.phases.map((phase, i) => (
            <div key={phase.key}>
              <h3>
                <em>0{i + 1}</em>
                {["Estratégia", "Criação", "Entrega e postagem"][i]}
              </h3>
              <b>{phase.tasks ? duration(phase.teamMs + phase.clientMs) : "—"}</b>
              <small>média · {count(phase.tasks, "tarefa", "tarefas")}</small>
              <Meter values={[phase.teamMs, phase.clientMs]} max={maxPhase} />
              <div className="os-endpoints">
                <span>
                  Equipe <b>{phase.tasks ? duration(phase.teamMs) : "—"}</b>
                </span>
                <span>
                  Cliente <b>{phase.tasks ? duration(phase.clientMs) : "—"}</b>
                </span>
              </div>
            </div>
          ))}
        </div>
      </Panel>
      <Panel
        title="Tempo por pessoa"
        hint={info(area === 0 ? "tempos" : area === 1 ? "estrategia" : "velocidade")}
        action={<Switch index={area} labels={["Todos", "Estratégia", "Criação"]} onChange={setArea} />}
        caption="A média da equipe exclui o tempo com o cliente. Em estratégia, cada unidade é uma tarefa. Em criação, é uma entrega."
      >
        <div className="os-prod-row os-col-label">
          <span>Pessoa</span>
          <span>Volume</span>
          <span>Tempo médio total</span>
          <span>Equipe</span>
          <span>Cliente</span>
        </div>
        {members.map(({ p, team, wait, n }) => (
          <div key={p.memberId} className="os-prod-row">
            <Person member={p} />
            <span data-label="Volume">{n}</span>
            <Meter values={[team!, wait ?? 0]} max={max} />
            <b data-label="Equipe">{duration(team)}</b>
            <span data-label="Cliente">{duration(wait)}</span>
          </div>
        ))}
        {!members.length && <Empty>Sem tempo medido para esta seleção.</Empty>}
      </Panel>
      <Panel title="Mais tempo em ajuste" hint={info("retrabalho")}>
        <Tasks items={m.reworkTasks} />
      </Panel>
    </>
  );
}

function Stage({ stage: s }: { stage: DashboardClientStage }) {
  return (
    <div className="os-breakdown">
      <span>
        Tarefas <b>{s.tasks}</b>
      </span>
      <span>
        Envios <b>{s.rounds}</b>
      </span>
      <span>
        Envios por tarefa <b>{s.tasks ? (s.rounds / s.tasks).toFixed(1).replace(".", ",") : "—"}</b>
      </span>
      <span>
        Aguardando <b>{s.waitingNow}</b>
      </span>
      <span>
        Maior espera aberta <b>{s.waitingNow ? duration(s.longestWaitingMs) : "—"}</b>
      </span>
    </div>
  );
}
function Clients({ m, info, projects }: Props) {
  const [sort, setSort] = useState(0);
  const [reviewers, setReviewers] = useState(0);
  const [order, setOrder] = useState(0);
  const w = m.clientWait,
    total = (m.averageCreativeClientMs ?? 0) + (m.averageCreativeMs ?? 0);
  const delayed = w.projects
    .map((p) => ({
      ...p,
      waiting: p.creative.waitingNow + p.text.waitingNow,
      longest: Math.max(p.text.longestWaitingMs, p.creative.longestWaitingMs),
    }))
    .filter((p) => (sort === 0 ? p.waiting > 0 : p[sort === 1 ? "text" : "creative"].tasks > 0))
    .sort((a, b) =>
      sort === 0
        ? b.longest - a.longest
        : sort === 1
          ? (b.text.averageMs ?? 0) - (a.text.averageMs ?? 0)
          : (b.creative.averageMs ?? 0) - (a.creative.averageMs ?? 0),
    );
  const max = Math.max(
    1,
    ...delayed.map((p) =>
      sort === 0 ? p.longest : sort === 1 ? (p.text.averageMs ?? 0) : (p.creative.averageMs ?? 0),
    ),
  );
  const responses = reviewers ? m.reviewers : m.clientAdoption;
  const health = m.projectHealth.toSorted((a, b) =>
    order === 1 ? b.open - a.open : order === 2 ? b.rework - a.rework : b.overdue - a.overdue,
  );
  return (
    <>
      <Strip
        dog="caramelo"
        values={[
          [
            "Em aprovação",
            w.creative.waitingNow + w.text.waitingNow,
            w.text.waitingNow + " textos · " + w.creative.waitingNow + " peças",
          ],
          ["Texto", duration(w.text.averageMs), "Espera média"],
          ["Peça", duration(w.creative.averageMs), "Espera média"],
          ["Espera no ciclo", percent(m.averageCreativeClientMs ?? 0, total), "Do ciclo criativo"],
        ]}
      />
      <Panel
        title="Tempo de aprovação"
        hint={info(sort === 0 ? "cliente" : sort === 1 ? "rankTexto" : "rankCriativo")}
        action={<Switch labels={["Em espera", "Textos", "Peças"]} index={sort} onChange={setSort} />}
        caption={
          sort
            ? "Média por tarefa, incluindo os pedidos ainda abertos. Selecione um cliente para ver os envios."
            : "Clientes com conteúdo pendente, em ordem de maior espera. Selecione um cliente para ver os envios."
        }
      >
        <div className="os-wait-row os-col-label">
          <span>Projeto</span>
          <span>Textos</span>
          <span>Peças</span>
          <span>{sort ? "Espera média" : "Maior espera aberta"}</span>
        </div>
        {delayed.map((p) => {
          const value = sort === 0 ? p.longest : sort === 1 ? p.text.averageMs : p.creative.averageMs;
          return (
            <details className="os-expand" key={p.id + ":" + sort}>
              <summary className="os-wait-row">
                <span className="os-identity">
                  <ProjectBadge {...p} projects={projects} />
                  <strong>{p.name}</strong>
                </span>
                <span data-label="Textos">{sort ? p.text.tasks : p.text.waitingNow}</span>
                <span data-label="Peças">{sort ? p.creative.tasks : p.creative.waitingNow}</span>
                <span className="os-score">
                  <Meter max={max} values={[value ?? 0]} />
                  <b>{duration(value)}</b>
                  <ChevronDown size={15} />
                </span>
              </summary>
              <div className="os-stage">
                <b>Texto</b>
                <Stage stage={p.text} />
                <b>Peça</b>
                <Stage stage={p.creative} />
              </div>
            </details>
          );
        })}
        {!delayed.length && <Empty>Nenhuma aprovação nesta seleção.</Empty>}
      </Panel>
      <Panel
        title="Respostas pelo link"
        hint={info(reviewers ? "aprovadores" : "adocao_cliente")}
        action={<Switch index={reviewers} labels={["Clientes", "Aprovadores"]} onChange={setReviewers} />}
        caption={
          reviewers
            ? "Respostas identificadas pelo nome informado na aprovação."
            : "Veja quem respondeu e quem ainda não abriu o link."
        }
      >
        <div className="os-response os-col-label">
          <span>{reviewers ? "Pessoa" : "Projeto"}</span>
          <span>Aprovações</span>
          <span>Ajustes ou recusas</span>
          <span>Com comentário</span>
          <span>Última resposta</span>
          <span>Total</span>
        </div>
        {responses.map((r) => (
          <div key={"id" in r ? r.id : r.key} className="os-response">
            <span className="os-identity">
              {"id" in r ? <ProjectBadge {...r} projects={projects} /> : <Avatar name={r.name} size={34} />}
              <span>
                <strong>{r.name}</strong>
                <small>
                  {"id" in r
                    ? (r.lastAccessDate ? "Acesso em " + date(r.lastAccessDate) : "Sem acesso registrado") +
                      " · " +
                      count(r.reviewers, "pessoa", "pessoas")
                    : r.projectName}
                </small>
              </span>
            </span>
            <span data-label="Aprovações">{r.approvals}</span>
            <span data-label="Ajustes ou recusas">{r.changes}</span>
            <span data-label="Com comentário">{r.comments}</span>
            <span data-label="Última resposta">{date(r.lastActionDate)}</span>
            <b data-label="Total">{r.actions}</b>
          </div>
        ))}
        {!responses.length && <Empty>Sem registros pelo link neste período.</Empty>}
      </Panel>
      <Panel
        title="Carteira de clientes"
        hint={info("carteira")}
        action={<Switch labels={["Atrasos", "Abertas", "Retrabalho"]} index={order} onChange={setOrder} />}
      >
        <div className="os-health os-col-label">
          <span>Projeto</span>
          <span>Finalizadas</span>
          <span>Abertas</span>
          <span>Atrasos</span>
          <span>Retrabalho</span>
          <span>Avisos</span>
          <span>Prazo médio</span>
        </div>
        {health.map((p) => (
          <Link key={p.id} className="os-health" href={"/projetos/" + p.id}>
            <span className="os-identity">
              <ProjectBadge {...p} projects={projects} />
              <strong>{p.name}</strong>
            </span>
            <span data-label="Finalizadas">
              {p.done} de {p.total} · {p.progress}%<Meter max={100} values={[p.progress]} />
            </span>
            <span data-label="Abertas">{p.open}</span>
            <b className={p.overdue ? "os-danger" : ""} data-label="Atrasos">
              {p.overdue}
            </b>
            <span data-label="Retrabalho">{p.rework}</span>
            <span data-label="Avisos">{p.alerts}</span>
            <span data-label="Prazo médio">{duration(p.leadTimeMs)}</span>
            <ArrowUpRight size={15} />
          </Link>
        ))}
        {!health.length && <Empty>Sem tarefas registradas.</Empty>}
      </Panel>
    </>
  );
}
function Quality({ m, info }: Props) {
  const [filter, setFilter] = useState(0);
  const [chronology, setChronology] = useState(0);
  const [all, setAll] = useState(false);
  const alerts = m.alerts.filter((a) => filter === 0 || (filter === 1 ? a.critical : !a.critical));
  const moved = m.reschedules.filter((x) => chronology === 0 || (chronology === 1 ? x.movedDays > 0 : x.movedDays < 0));
  const postponed = m.reschedules.filter((x) => x.movedDays > 0);
  const average = postponed.reduce((sum, x) => sum + x.movedDays, 0) / postponed.length;
  const affected = new Set(m.alerts.map((a) => a.taskId)).size;
  return (
    <>
      <Strip
        dog="pitbull"
        values={[
          ["Bloqueios", m.criticalAlerts, "Aprovação sem material"],
          ["Avisos", m.alerts.length, "Em " + count(affected, "tarefa", "tarefas")],
          ["Reprogramadas", m.reschedules.length, count(postponed.length, "adiada", "adiadas")],
          [
            "Adiamento médio",
            postponed.length ? average.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "d" : "—",
            "Só tarefas adiadas",
          ],
        ]}
      />
      <Panel
        title="O que precisa de correção"
        hint={info("qualidade")}
        action={<Switch labels={["Todos", "Bloqueios", "Outros avisos"]} index={filter} onChange={setFilter} />}
      >
        {alerts.map((a) => (
          <Link key={a.id} className={"os-fix" + (a.critical ? " critical" : "")} href={"/tarefas/" + a.taskId}>
            <CircleAlert size={19} />
            <span>
              <strong>{a.taskName}</strong>
              <small>{a.projectName}</small>
            </span>
            <span>
              <b>{a.label}</b>
              <small>{a.message}</small>
            </span>
            <ArrowUpRight size={17} />
          </Link>
        ))}
        {!alerts.length && (
          <div className="os-allgood">
            <CheckCircle2 size={20} />
            Nenhum aviso nesta seleção.
          </div>
        )}
      </Panel>
      <div className="os-duo os-asym">
        <Panel
          title="Mudanças de prazo"
          hint={info("planejamento")}
          action={
            <Switch
              labels={["Todas", "Adiadas", "Antecipadas"]}
              index={chronology}
              onChange={(n) => {
                setChronology(n);
                setAll(false);
              }}
            />
          }
        >
          {moved.slice(0, all ? undefined : 6).map((r) => (
            <Link key={r.id} className="os-deadline" href={"/tarefas/" + r.taskId}>
              <span>
                <strong>{r.taskName}</strong>
                <small>
                  {r.projectName} · {count(r.changes, "mudança", "mudanças")}
                </small>
              </span>
              <span>
                <span>
                  {date(r.originalDate)} <ArrowRight size={13} /> {date(r.currentDate)}
                </span>
                <small>{r.completedDate ? "Finalizada em " + date(r.completedDate) : "Em aberto"}</small>
              </span>
              <b className={r.movedDays > 0 ? "os-danger" : ""}>
                {r.movedDays > 0 ? "+" : ""}
                {r.movedDays}d
              </b>
            </Link>
          ))}
          {!moved.length && <Empty>Nenhuma alteração de prazo.</Empty>}
          {moved.length > 6 && (
            <button className="os-more" onClick={() => setAll(!all)}>
              {all ? "Mostrar menos" : "Ver todas (" + moved.length + ")"}
            </button>
          )}
        </Panel>
        <Panel title="Mais comentários" hint={info("colaboracao")}>
          <Tasks items={m.topCommented} comments />
        </Panel>
      </div>
    </>
  );
}
export function Insights({ tab, ...props }: Props & { tab: Tab }) {
  const Section = { fluxo: Flow, clientes: Clients, producao: Production, equipe: Team, qualidade: Quality }[tab];
  return (
    <div className="os-insights">
      <Section {...props} />
    </div>
  );
}
