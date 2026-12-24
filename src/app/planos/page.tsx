import { AdminShell } from "@/components/admin-shell";
import { PlanosView } from "@/components/planos-view";
import { filterTasksByAccess, filterTasksByListAccess } from "@/lib/authz";
import { isMonth } from "@/lib/plan-month";
import { todayIso } from "@/lib/dates";
import { podePlanejar } from "@/lib/permissions";
import { requirePageAccess } from "@/lib/page-guard";
import { ensureMonthlyPlans, listPlans, listProjects, listTags, listPlanProgressItems } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function PlanosPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; novo?: string; cliente?: string | string[] }>;
}) {
  const user = await requirePageAccess("planos");
  const params = await searchParams;

  const projects = await listProjects();
  await ensureMonthlyPlans(
    projects
      .filter(
        (p) =>
          p.status === "ativo" && (user.accessibleProjectIds === "all" || user.accessibleProjectIds.includes(p.id)),
      )
      .map((p) => p.id),
  );
  const [plans, formatTags, allTasks] = await Promise.all([
    listPlans(),
    listTags("formato"),
    listPlanProgressItems({
      projectIds: user.accessibleProjectIds,
      listKinds: user.accessibleListKinds,
      includeArchivedPlans: true,
    }),
  ]);
  const canSee = (projectId: string) =>
    user.accessibleProjectIds === "all" || user.accessibleProjectIds.includes(projectId);
  const visibleProjects = projects.filter((project) => canSee(project.id));
  const visiblePlans = plans.filter((plan) => plan.kind !== "brand" && canSee(plan.projectId));
  // Etapa de marca antiga aparece em Tarefas e no projeto, não na fila de conteúdo.
  const brandPlanIds = new Set(plans.filter((plan) => plan.kind === "brand").map((plan) => plan.id));
  const tasks = filterTasksByListAccess(
    filterTasksByAccess(allTasks, user.accessibleProjectIds),
    user.accessibleListKinds,
  ).filter(
    (task) =>
      (!task.planId || !brandPlanIds.has(task.planId)) &&
      (user.role !== "diretor_criativo" || task.assigneeId === user.id),
  );

  const requested = Array.isArray(params.cliente) ? params.cliente[0] : params.cliente;
  const selected = visibleProjects.find((project) => project.id === requested);

  return (
    <AdminShell active="planos" user={user}>
      <PlanosView
        key={(selected?.id ?? "clientes") + ":" + todayIso()}
        projects={visibleProjects}
        formatTags={formatTags}
        create={params.novo === "1"}
        month={isMonth(params.mes) ? params.mes : undefined}
        initialPlans={visiblePlans}
        initialTasks={tasks}
        selectedProjectId={selected?.id}
        currentUserId={user.id}
        currentUserRole={user.role}
        canPlan={podePlanejar(user.role)}
        today={todayIso()}
      />
    </AdminShell>
  );
}
