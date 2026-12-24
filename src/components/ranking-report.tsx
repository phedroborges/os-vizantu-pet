import { DashboardControls } from "@/components/os-controls";
import { TeamRanking } from "@/components/team-ranking";
import type { DashboardQuery } from "@/components/dashboard-report";
import { buildDashboardReport } from "@/lib/dashboard-metrics";
import { dayRangeInstants, resolveDashboardPeriod } from "@/lib/dashboard-period";
import { isoDateInSaoPaulo } from "@/lib/dates";
import type { Member, Task } from "@/lib/types";

/** O ranking de quem não abre o painel. Para o navegador vai só o pódio. */
export function RankingReport({ query, tasks, members, nowIso }: { query: DashboardQuery; tasks: Task[]; members: Member[]; nowIso: string }) {
  // A disputa é do mês, então é nele que a tela abre.
  const period = resolveDashboardPeriod(query, isoDateInSaoPaulo(Date.parse(nowIso)), "mes");
  const { metrics } = buildDashboardReport({
    tasks,
    projects: [],
    members,
    tags: [],
    nowIso,
    window: period.range && dayRangeInstants(period.range),
    previous: period.previous && dayRangeInstants(period.previous),
  });
  return (
    <main className="admin-page dashboard os-dashboard">
      <header className="os-title">
        <h1>
          Ranking<span>.</span>
        </h1>
        <DashboardControls projects={[]} period={period} />
      </header>
      <TeamRanking ranking={metrics.ranking} periodLabel={period.label.toLowerCase()} compares={!!period.previous} />
    </main>
  );
}
