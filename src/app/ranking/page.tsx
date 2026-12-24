import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import type { DashboardQuery } from "@/components/dashboard-report";
import { RankingReport } from "@/components/ranking-report";
import { requirePageAccess } from "@/lib/page-guard";
import { rankingFicaNoPainel } from "@/lib/permissions";
import { listMembers, listTasks } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function RankingPage({ searchParams }: { searchParams: Promise<DashboardQuery> }) {
  const user = await requirePageAccess("ranking");
  const query = await searchParams;
  if (rankingFicaNoPainel(user.role)) {
    // Link antigo continua valendo, no mesmo período em que esta página abriria.
    const target = new URLSearchParams({ aba: "equipe" });
    for (const key of ["periodo", "de", "ate"]) {
      const value = query[key];
      if (typeof value === "string") target.set(key, value);
    }
    if (target.size === 1) target.set("periodo", "mes");
    redirect("/?" + target);
  }
  // O ranking é o mesmo para todo mundo: conta as tarefas de todos os clientes,
  // e não só as dos que a pessoa atende.
  const [tasks, members] = await Promise.all([
    listTasks({ all: true, projection: "production", includeArchivedPlans: true }),
    listMembers(),
  ]);
  return (
    <AdminShell active="ranking" user={user}>
      <RankingReport query={query} tasks={tasks} members={members} nowIso={new Date().toISOString()} />
    </AdminShell>
  );
}
