"use client";
import Link from "next/link";
import { CompletionMark } from "./project-controls";
import { ArrowUpRight, Building2, CalendarDays, Layers, ListChecks, MessagesSquare, Target } from "lucide-react";
import { Avatar } from "./avatar";
import { projectStats } from "@/lib/project-overview";
import type { ProjectProfile, Project, Member, Plan, Task } from "@/lib/types";
import { planProgress } from "@/lib/plan-queue";
import type { TimelineItem } from "@/lib/timeline/model";
import { EmptyState } from "./vz";

type Stats = ReturnType<typeof projectStats>;
export function ProjectCounts({ stats }: { stats: Stats }) {
  return (
    <div className="pc-counts">
      {[
        [stats.open, "Abertas"],
        [stats.waiting, "Em aprovação"],
        [stats.late, "Atrasadas"],
      ].map(([n, label]) => (
        <span key={label} className={n && label === "Atrasadas" ? "pc-danger" : ""}>
          <b>{n}</b>
          {label}
        </span>
      ))}
    </div>
  );
}
export function ProjectReading({
  project,
  profile,
  stats,
  team,
  approvalDays,
  items,
  today,
}: {
  project: Project;
  profile: Partial<ProjectProfile>;
  stats: Stats;
  team: Member[];
  approvalDays?: number;
  items: TimelineItem[];
  today: string;
}) {
  const active = items
    .filter((i) => i.status === "vigente" && (!i.startsOn || i.startsOn <= today) && (!i.endsOn || i.endsOn >= today))
    .toSorted((a, b) => (b.startsOn || b.createdAt).localeCompare(a.startsOn || a.createdAt));
  const objective = active.find((i) => i.kind === "objetivo"),
    goal = active.find((i) => i.kind === "meta");
  const contact = profile.responsavelNome || (project.client !== project.name ? project.client : "");
  return (
    <div className="pc-reading">
      <article className="pc-goal">
        <h2>
          <Target />
          Objetivo atual
        </h2>
        <strong>{objective?.title || goal?.title || profile.desejo || "Objetivo em aberto"}</strong>
        <p>
          {objective && goal
            ? goal.title
            : (objective || goal)?.detail || profile.estrategia || (objective || goal ? "" : "Registre o objetivo na linha do tempo.")}
        </p>
        <a href="#historia">
          Linha do tempo <ArrowUpRight />
        </a>
      </article>
      <article>
        <h2>
          <Building2 />
          Sobre o cliente
        </h2>
        <p>
          {profile.oQueFaz ||
            profile.quemEh ||
            profile.segmento ||
            project.clientRole ||
            "O guia ainda não tem uma apresentação do cliente."}
        </p>
        <Link href="?aba=gestao" prefetch={false}>
          Guia do cliente <ArrowUpRight />
        </Link>
      </article>
      <article>
        <h2>
          <ListChecks />
          Operação
        </h2>
        <ProjectCounts stats={stats} />
        <Link prefetch={false} href="?aba=calendario">
          <CalendarDays /> {stats.next === "Sem prazo futuro" ? "Ver tarefas" : "Próxima entrega · " + stats.next}{" "}
          <ArrowUpRight />
        </Link>
      </article>
      <article>
        <h2>
          <MessagesSquare />
          Relacionamento
        </h2>
        <dl>
          {contact && (
            <div>
              <dt>Contato</dt>
              <dd>{contact}</dd>
            </div>
          )}
          {approvalDays && (
            <div>
              <dt>Aprovação</dt>
              <dd>
                {approvalDays} {approvalDays === 1 ? "dia" : "dias"}
              </dd>
            </div>
          )}
          {team.length > 0 && (
            <div>
              <dt>Equipe</dt>
              <dd className="pc-people">
                {team.map((m) => (
                  <span key={m.id} title={m.name}>
                    <Avatar name={m.name} imageUrl={m.avatarUrl} size={28} />
                  </span>
                ))}
              </dd>
            </div>
          )}
        </dl>
        {!contact && !approvalDays && !team.length && <p>{profile.perfilDoCliente || "Sem contato cadastrado."}</p>}
      </article>
    </div>
  );
}
const state = { active: "Em andamento", completed: "Concluído", draft: "Rascunho", archived: "Arquivado" };
const kindLabels = { content: "Conteúdo", brand: "Marca", process: "Processo", presentation: "Apresentação" };
export type PlanTask = Pick<Task, "planId" | "kind" | "status">;
export function ClientPlans({
  plans,
  tasks,
  projectId,
  canEdit,
  preview,
}: {
  plans: Plan[];
  tasks: PlanTask[];
  projectId: string;
  canEdit: boolean;
  preview: boolean;
}) {
  return (
    <section>
      <div className="pc-line">
        <h2>Planos do cliente</h2>
        {canEdit && (
          <Link className="os-new" href={(preview?"/design-system/os":"")+"/planos?novo=1&cliente=" + projectId}>
            Novo plano <ArrowUpRight size={15} />
          </Link>
        )}
      </div>
      <div className="pc-plans">
        {plans.map((plan) => {
          const scoped = tasks.filter((t) => t.planId === plan.id);
          const contents = scoped.filter((t) => t.kind === "conteudo");
          const group = plan.kind === "content" ? contents : scoped;
          const { done, total } = planProgress(group);
          const percent = total ? Math.round((100 * done) / total) : 0;
          const body = (
            <>
              <div className="pc-line">
                <span className="pc-muted">
                  <Layers size={16} /> {kindLabels[plan.kind] || "Apresentação"}
                </span>
                <span className="pc-pill" data-state={plan.status}>
                  {state[plan.status]}
                </span>
              </div>
              <h3>{plan.title}</h3>
              <div className="pc-line">
                <span>
                  {done} de {total} {plan.kind === "content" ? "conteúdos finalizados" : "tarefas finalizadas"}
                </span>
                <b>{percent}%</b>
              </div>
              <progress max={100} value={percent} />
            </>
          );
          return preview ? (
            <details key={plan.id}>
              <summary>
                {body}
                <span>
                  Ver itens <ArrowUpRight size={15} />
                </span>
              </summary>
              <Link className="pl-text" href={"/design-system/os/planos/"+plan.id}>Abrir plano <ArrowUpRight size={15}/></Link>
              {group.map((t, i) => (
                <div key={i} className="pc-plan-row">
                  <CompletionMark done={t.status === "finalizado"} />
                  {"name" in t ? String(t.name) : t.status}
                </div>
              ))}
            </details>
          ) : (
            <Link prefetch={false} key={plan.id} href={"/planos/" + plan.id}>
              {body}
              <span>
                Abrir plano <ArrowUpRight size={15} />
              </span>
            </Link>
          );
        })}
      </div>
      {!plans.length && (
        <EmptyState icon={<Layers />} title="Nenhum plano" description="Os planos deste projeto aparecerão aqui." />
      )}
    </section>
  );
}
