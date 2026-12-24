import { DashboardReport, type DashboardQuery } from "@/components/dashboard-report";
import { AdminShell } from "@/components/admin-shell";
import { filterTasksByAccess, filterTasksByListAccess } from "@/lib/authz";
import { requirePageAccess } from "@/lib/page-guard";
import { listClientLinkAccess } from "@/lib/client-links";
import { listClientApprovalActivity, listMembers, listProjects, listTags, listTasks } from "@/lib/storage";

export const dynamic = "force-dynamic";

type HomeProps = { searchParams: Promise<DashboardQuery> };

export default async function Home({ searchParams }: HomeProps) {
  const user = await requirePageAccess("dashboard");

  const [allTasks, allProjects, members, tags, events, links] = await Promise.all([
    // O painel mede períodos passados, então lê também os planos de meses encerrados.
    listTasks({ projectIds: user.accessibleProjectIds, listKinds: user.accessibleListKinds, all: true, includeArchivedPlans: true }), listProjects(), listMembers(), listTags(),
    listClientApprovalActivity(), listClientLinkAccess(),
  ]);
  const tasks = filterTasksByListAccess(filterTasksByAccess(allTasks, user.accessibleProjectIds), user.accessibleListKinds);
  const projects = user.accessibleProjectIds === "all" ? allProjects : allProjects.filter((p) => user.accessibleProjectIds.includes(p.id));
  return (
    <AdminShell active="dashboard" user={user}>
      <DashboardReport query={await searchParams} tasks={tasks} projects={projects} members={members}
        tags={tags} clientActivity={{ events, links }} nowIso={new Date().toISOString()} />
    </AdminShell>
  );
}
