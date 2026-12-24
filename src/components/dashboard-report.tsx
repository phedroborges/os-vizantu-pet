import { buildDashboardReport } from "@/lib/dashboard-metrics";
import { dayRangeInstants, resolveDashboardPeriod } from "@/lib/dashboard-period";
import { isoDateInSaoPaulo } from "@/lib/dates";
import { DashboardView } from "./dashboard-view";

export type DashboardQuery = Record<string, string | string[] | undefined>;
type Props = Parameters<typeof buildDashboardReport>[0] & { query: DashboardQuery; preview?: boolean };

// O filtro só recebe projetos e demandas já autorizados pela página.
export function DashboardReport({ query, preview, ...input }: Props) {
  const period = resolveDashboardPeriod(query, isoDateInSaoPaulo(Date.parse(input.nowIso)));
  const selected = input.projects.find((p) => p.id === query.projeto);
  const report = buildDashboardReport({
    ...input,
    tasks: selected ? input.tasks.filter((t) => t.projectId === selected.id) : input.tasks,
    projects: selected ? [selected] : input.projects,
    window: period.range && dayRangeInstants(period.range),
    previous: period.previous && dayRangeInstants(period.previous),
  });
  const projects = input.projects.map(({ id, name, avatarUrl, avatarColor }) => ({ id, name, avatarUrl, avatarColor }));
  return <DashboardView {...report} projects={projects} projectId={selected?.id} period={period} preview={preview} />;
}
