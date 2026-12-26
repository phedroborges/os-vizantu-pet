// Os resultados são apresentados por mês e por caminho: Orgânico, Tráfego e
// Físico. Aqui se decide, pela URL, qual mês e qual caminho estão abertos.
import { resolveDashboardPeriod, shiftDay, type DashboardPeriod } from "../dashboard-period";
import { isoDateInSaoPaulo } from "../dates";
import type { ProjectResult } from "./types";

export const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const RESULT_PATHS = ["organico", "trafego", "fisico", "relatorio"] as const;
export type ResultsPath = (typeof RESULT_PATHS)[number];
export type ResultsView = {
  /** "2026-12" */
  month: string;
  /** Ausente quando a URL não pede um: a tela abre no que tiver número. */
  path?: ResultsPath;
  /** Os dias que o atendimento lê: o mês, ou o que o filtro dele pediu. */
  period: DashboardPeriod;
  /** Alguém escolheu o mês, em vez de cair no atual. */
  chosen: boolean;
};
type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

export function monthLabel(month: string): string {
  return `${MONTH_NAMES[Number(month.slice(5)) - 1]} de ${month.slice(0, 4)}`;
}

function monthPeriod(month: string, today: string): DashboardPeriod {
  if (month === today.slice(0, 7)) return resolveDashboardPeriod({ periodo: "mes" }, today);
  const next = shiftDay(`${month}-28`, 4).slice(0, 7);
  return resolveDashboardPeriod({ de: `${month}-01`, ate: shiftDay(`${next}-01`, -1) }, today);
}

export function resolveResultsView(query: { aba?: Param; mes?: Param; caminho?: Param; periodo?: Param; de?: Param; ate?: Param }, today: string): ResultsView {
  const current = today.slice(0, 7);
  const path = RESULT_PATHS.find((item) => item === one(query.caminho)) ?? (one(query.aba) === "atendimento" ? "fisico" : undefined);
  if (one(query.periodo) || one(query.de) || one(query.ate)) {
    const period = resolveDashboardPeriod(query, today);
    return { month: (period.range?.to ?? today).slice(0, 7), path, period, chosen: true };
  }
  const asked = one(query.mes);
  const chosen = !!asked && /^20\d{2}-(0[1-9]|1[0-2])$/.test(asked) && asked <= current;
  const month = chosen ? asked : current;
  return { month, path, period: monthPeriod(month, today), chosen };
}

const NAMES = MONTH_NAMES.map((name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
const WRITTEN = new RegExp(`\\b(${NAMES.flatMap((name) => [name, name.slice(0, 3)]).join("|")})\\b`, "g");

/** O mês do relatório. O período é texto livre ("Outubro a dezembro de 2026"):
 * vale o último mês citado e, sem nenhum, o mês em que foi publicado. */
export function reportMonth({ report, createdAt }: Pick<ProjectResult, "report" | "createdAt">): string {
  const published = createdAt.length > 10 ? isoDateInSaoPaulo(Date.parse(createdAt)) : createdAt;
  const text = (report.period ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const year = text.match(/\b20\d{2}\b/g)?.at(-1) ?? published.slice(0, 4);
  const name = text.match(WRITTEN)?.at(-1);
  const number = name ? NAMES.findIndex((item) => item.startsWith(name)) + 1 : Number([...text.matchAll(/\b\d{1,2}\/(\d{1,2})(?:\/|\b)/g)].at(-1)?.[1]);
  return number >= 1 && number <= 12 ? `${year}-${String(number).padStart(2, "0")}` : published.slice(0, 7);
}
