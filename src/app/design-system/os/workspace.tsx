"use client";
import { useState, useSyncExternalStore } from "react";
import { VzLoading } from "@/components/vz/loading";
import { ProjetosView } from "@/components/projetos-view";
import { ProjectProfileView } from "@/components/project-profile-view";
import { abasDoProjeto } from "@/lib/permissions";
import { projectSection } from "@/lib/project-overview";
import { contractRequest, demoContracts, demoHistory, demoProfile, demoTeam } from "./demo-contracts";
import { demoFileUrl, filesRequest } from "./demo-files";
import { reports, managementSamples } from "./client-sample";
import { demoReview } from "./demo-review";
import type { LocalMonth } from "./local-month";
import { buildReport } from "@/lib/service/report";
import { demoHours, demoService } from "./demo-service";
import { resolveResultsView } from "@/lib/results/month";
import { DemoPlans, demoPlans } from "./planos/demo";
import { isoDateInSaoPaulo } from "@/lib/dates";
import type { Task, Plan, ProjectProfile } from "@/lib/types";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { ReadyNudge } from "@/components/ready-nudge";
import { TarefasView } from "@/components/tarefas-view";
import { defaultPreferences } from "@/lib/preferences";
import { CANAIS, CATEGORIAS, FORMATOS, MEMBROS, USUARIO, CORES_STATUS } from "../previa/mock";
import { readDemo as read, writeDemo } from "./demo-store";
import { demoData } from "./demo-tasks";

const subscribe = () => () => {};
type Props = {
  area: "projetos" | "tarefas" | "planos";
  client?: string;
  create?: boolean;
  creative?: boolean;
  month?: string;
  id?: string;
  aba?: string;
  pacote?: string;
  taskId?: string;
  nudge?: boolean;
  /** Leitura real de um mês, guardada só neste computador. */
  local?: LocalMonth;
};
export function DemoWorkspace(props: Props) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return (
    <AdminShell active={props.area} user={USUARIO} preview>
      {ready ? <Workspace {...props} /> : <VzLoading label="Abrindo prévia…" />}
    </AdminShell>
  );
}
function DemoNudge() {
  const [tasks] = useState(() => {
    const { projects, tasks: all } = demoData();
    return all.slice(0, 6).map((task, i) => {
      const project = projects.find((item) => item.id === task.projectId);
      return { id: task.id, name: task.name, projectName: project?.name ?? "", avatarUrl: project?.avatarUrl, avatarColor: project?.avatarColor, waitingMs: (6.5 - i) * 86_400_000 };
    });
  });
  return <ReadyNudge preview={tasks} />;
}
function Workspace(props: Props) {
  const { area, id, aba, taskId, local } = props;
  const [{ projects, tasks, key, nowIso }, setData] = useState(demoData);
  const query = useSearchParams();
  function save(list: Task[]) {
    writeDemo(key, id ? [...tasks.filter((t) => t.projectId !== id), ...list] : list);
  }
  if (area === "tarefas")
    return (
      <>
      {props.nudge && <DemoNudge />}
      <TarefasView
        preview
        onPreviewTasks={save}
        initialTasks={tasks}
        initialTaskId={taskId}
        initialProjects={projects}
        initialMembers={MEMBROS}
        initialFormatTags={FORMATOS}
        initialChannelTags={CANAIS}
        categoryTags={CATEGORIAS}
        initialStatusColors={CORES_STATUS}
        initialPreferences={defaultPreferences()}
        currentUserId={USUARIO.id}
      />
      </>
    );
  const allPlans = read<Plan[]>("demo-plans-" + key, demoPlans(projects, nowIso));
  if (area === "planos")
    return <DemoPlans {...props} projects={projects} plans={allPlans} tasks={tasks} storageKey={key} />;
  if (!id) return <ProjetosView preview canDelete initialProjects={projects} initialTasks={tasks} />;
  const project = projects.find((p) => p.id === id);
  if (!project)
    return (
      <main className="admin-page">
        <Link href="/design-system/os/projetos">Voltar aos projetos</Link>
      </main>
    );
  const sample = id.startsWith("pet-");
  const demo = id === "pet-0" ? managementSamples(project) : null;
  const abas = abasDoProjeto(USUARIO.role);
  const plans = allPlans.filter((p) => p.projectId === id);
  const resultsView = resolveResultsView(Object.fromEntries(query), isoDateInSaoPaulo(Date.parse(nowIso)));
  const service = sample && projectSection(aba, abas) === "resultados" ? demoService(read("demo-hours-" + id, demoHours), resultsView.period, Date.parse(nowIso)) : undefined;
  const real = service && local?.month === resultsView.month ? local : undefined;
  const state = real
    ? { period: resultsView.period, report: buildReport(real.contacts, { ...real.client, hours: read("demo-hours-real-" + id, real.client.hours) }, Date.parse(real.readAt), resultsView.period), review: real.review, updatedAt: real.readAt }
    : service && { period: resultsView.period, report: service, review: demoReview(service) };
  return (
    <ProjectProfileView
      preview
      onPreviewProject={(next) => {
        const updated = projects.map((p) => (p.id === next.id ? next : p));
        sessionStorage.setItem("demo-projects", JSON.stringify(updated));
        setData((current) => ({ ...current, projects: updated }));
      }}
      tab={projectSection(aba, abas)}
      abas={abas}
      project={project}
      initialProfile={demoProfile(project) as ProjectProfile | null}
      initialCredentials={demo?.accounts ?? []}
      canManageCredentials
      canViewCredentials
      secretsConfigured
      initialTasks={tasks.filter((t) => t.projectId === id)}
      onPreviewTasks={save}
      satisfactionScores={[]}
      canEditProfile
      isOwner
      canEditTasks
      initialTeam={demoTeam(id)}
      formatTags={FORMATOS}
      channelTags={CANAIS}
      categoryTags={CATEGORIAS}
      members={MEMBROS}
      initialPlans={plans}
      initialSurveys={demo?.surveys ?? []}
      initialContracts={demoContracts().filter((contract) => contract.projectId === id)}
      request={contractRequest}
      previewFiles={{ request: filesRequest, fileUrl: demoFileUrl }}
      initialSources={read("demo-sources-" + id, [])}
      aiEnabled={false}
      currentUserId={USUARIO.id}
      colors={CORES_STATUS}
      approvalDays={read("demo-communication-" + id, { approvalDeadlineDays: 3 }).approvalDeadlineDays}
      timeline={{
        itens: demoHistory(id),
        hoje: isoDateInSaoPaulo(Date.parse(nowIso)),
      }}
      previewResults={sample ? reports(id) : []}
      resultsView={resultsView}
      service={state}
      traffic={real?.traffic}
      resultsNotice={real ? `Dados locais de ${real.name} · Leitura de ${real.review.read} conversas · Atualizado em ${new Date(real.readAt).toLocaleString("pt-BR", {timeZone:"America/Sao_Paulo", dateStyle:"short",timeStyle:"short"})}` : "Demonstração · Dados simulados neste período"}
      previewServiceHours={(hours) => {
        writeDemo((real ? "demo-hours-real-" : "demo-hours-") + id, hours);
        setData((current) => ({ ...current }));
      }}
    />
  );
}
