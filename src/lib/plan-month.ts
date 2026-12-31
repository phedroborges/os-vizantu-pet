import { currentMonthKey } from "./dates";

// A data de entrega não muda o plano. A escolha explícita sempre prevalece.

const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isMonth(value: unknown): value is string {
  return typeof value === "string" && MONTH_PATTERN.test(value);
}

/** "2026-10-23" → "2026-10". Data inválida ou ausente → null. */
export function monthOfDate(date?: string | null): string | null {
  const month = date?.slice(0, 7);
  return isMonth(month) ? month : null;
}

/** "2026-10" → "Outubro de 2026". */
export function monthLabel(month: string): string {
  return `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} de ${month.slice(0, 4)}`;
}

/** "Orgânico" ou "Tráfego pago". Plano mensal antigo, sem marca, é orgânico. */
export function trackLabel(track?: string | null): string {
  return track === "paid" ? "Tráfego pago" : "Orgânico";
}

/** O plano que já ocupa aquele mês. Cada cliente tem no máximo um orgânico e um pago. */
export function monthlyPlanFor<T extends { id: string; projectId: string; periodMonth?: string; track?: string }>(
  plans: T[], wanted: { projectId: string; periodMonth: string; track: string; exceptId?: string },
): T | undefined {
  return plans.find(p => p.id !== wanted.exceptId && p.projectId === wanted.projectId && p.periodMonth === wanted.periodMonth
    && (p.track || "organic") === wanted.track);
}

/** Título que a casa já usa nos planos mensais: "Casa Caramelo | 10/26". */
export function monthlyPlanTitle(projectName: string, month: string, track?: string): string {
  return `${projectName} | ${month.slice(5, 7)}/${month.slice(2, 4)}${track === "paid" ? " · Tráfego pago" : ""}`;
}

/** Nome que o cliente vê: "Plano de Outubro de 2026" ou o título da campanha. */
export function planDisplayName(plan: { title: string; periodMonth?: string | null; track?: string | null }): string {
  return isMonth(plan.periodMonth) ? `Plano de ${monthLabel(plan.periodMonth)}${plan.track === "paid" ? " · Tráfego pago" : ""}` : plan.title;
}

/** Sem escolha explícita, usa o mês atual. O prazo não determina o plano. */
export function targetMonth(_task: { kind: string; dueDate?: string | null }, plan?: { periodMonth?: string | null }, month = currentMonthKey()): string | null {
  return plan ? null : month;
}

/** O orgânico do mês nasce sozinho: excluir só faria ele voltar. */
export function isAutomaticPlan(plan: { periodMonth?: string | null; track?: string | null }): boolean {
  return Boolean(plan.periodMonth) && plan.track !== "paid";
}

export function isPlanClosed(plan: { periodMonth?: string | null; status?: string }, month = currentMonthKey()): boolean {
  return plan.status === "archived" || plan.status === "completed" || Boolean(plan.periodMonth && plan.periodMonth < month);
}

export function isClientPlanAvailable(plan: { periodMonth?: string | null; status?: string; kind?: string }, month = currentMonthKey()): boolean {
  return (plan.kind === "content" || plan.kind === "process") && !isPlanClosed(plan, month);
}
