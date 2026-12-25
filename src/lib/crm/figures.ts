// As contas do CRM. Nenhuma tela soma nada por conta própria.
import { isoDateInSaoPaulo } from "@/lib/dates";
import type { ActivityKind, CrmActivity, CrmContact, CrmDeal, CrmStage } from "./types";

const DAY = 86_400_000;
export const daysSince = (iso: string, now = Date.now()) => Math.max(0, Math.floor((now - Date.parse(iso)) / DAY));

/** "1.990", "1990,50" e "R$ 1.990,00" em centavos. Vazio é zero; o que não é valor, nulo. */
export function centsFrom(text: string): number | null {
  const raw = text.replace(/R\$|\s/g, "");
  if (!raw) return 0;
  const plain = raw.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replaceAll(".", "").replace(",", ".") : raw;
  const cents = /^\d+(\.\d{1,2})?$/.test(plain) ? Math.round(Number(plain) * 100) : NaN;
  return Number.isSafeInteger(cents) && cents <= 100_000_000_00 ? cents : null;
}

export const ACTIVITIES: { id: ActivityKind; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" }, { id: "ligacao", label: "Ligação" }, { id: "reuniao", label: "Reunião" }, { id: "email", label: "E-mail" }, { id: "tarefa", label: "Tarefa" },
];

export const contactTitle = (contact: Pick<CrmContact, "name" | "business">) => contact.business || contact.name;

const byDue = (a: CrmActivity, b: CrmActivity) => (a.dueOn + (a.dueTime ?? "99")).localeCompare(b.dueOn + (b.dueTime ?? "99"));
export const openActivities = (deal: CrmDeal) => deal.activities.filter((item) => !item.doneAt).sort(byDue);
export const nextStep = (deal: CrmDeal): CrmActivity | undefined => openActivities(deal)[0];

/** Dias que o lead está parado, contando do último contato. Zero = não está. Quem
 * tem próximo passo marcado para hoje ou depois não está parado: está esperando. */
export function stalledDays(deal: CrmDeal, stage: CrmStage | undefined, today = isoDateInSaoPaulo(Date.now()), now = Date.now()): number {
  if (deal.status !== "aberto" || !stage?.staleDays) return 0;
  const next = nextStep(deal);
  if (next && next.dueOn >= today) return 0;
  const days = daysSince(deal.touchedAt, now);
  return days >= stage.staleDays ? days : 0;
}

export type Attention = "novo" | "atrasado" | "hoje" | "sem-passo" | "parado";
/** Por que este lead precisa de alguém agora. Nulo = está em dia. */
export function attention(deal: CrmDeal, stage: CrmStage | undefined, today: string, now = Date.now()): Attention | null {
  if (deal.status !== "aberto") return null;
  if (!deal.seenAt) return "novo";
  const next = nextStep(deal);
  if (next && next.dueOn < today) return "atrasado";
  if (next?.dueOn === today) return "hoje";
  if (stalledDays(deal, stage, today, now)) return "parado";
  return next ? null : "sem-passo";
}

export type Sum = { count: number; month: number; once: number };
export function sum(deals: CrmDeal[], weight: (deal: CrmDeal) => number = () => 1): Sum {
  return deals.reduce((total, deal) => ({ count: total.count + 1, month: total.month + Math.round(deal.monthCents * weight(deal)), once: total.once + Math.round(deal.onceCents * weight(deal)) }), { count: 0, month: 0, once: 0 });
}
/** O que está em aberto vezes a chance de cada etapa. */
export function forecast(deals: CrmDeal[], stages: CrmStage[]): Sum {
  const chance = new Map(stages.map((stage) => [stage.id, stage.chance / 100]));
  return sum(deals.filter((deal) => deal.status === "aberto"), (deal) => chance.get(deal.stageId) ?? 0);
}

export type Period = { from: string | null; to: string | null };
export const inPeriod = (iso: string | null, { from, to }: Period) => {
  if (!iso) return false;
  const day = isoDateInSaoPaulo(Date.parse(iso));
  return (!from || day >= from) && (!to || day <= to);
};

type Row = { id: string; leads: number; open: number; won: number; lost: number; month: number; once: number };
function table(deals: CrmDeal[], key: (deal: CrmDeal) => string): Row[] {
  const rows = new Map<string, Row>();
  for (const deal of deals) {
    const id = key(deal);
    const row = rows.get(id) ?? { id, leads: 0, open: 0, won: 0, lost: 0, month: 0, once: 0 };
    row.leads++;
    if (deal.status === "aberto") row.open++;
    if (deal.status === "perdido") row.lost++;
    if (deal.status === "ganho") { row.won++; row.month += deal.monthCents; row.once += deal.onceCents; }
    rows.set(id, row);
  }
  return [...rows.values()].sort((a, b) => b.month + b.once - (a.month + a.once) || b.won - a.won || b.leads - a.leads || a.id.localeCompare(b.id));
}

export function results(deals: CrmDeal[], stages: CrmStage[], period: Period) {
  // Funil e origem olham quem CHEGOU no período; venda e perda, quem FECHOU nele.
  const arrived = deals.filter((deal) => inPeriod(deal.createdAt, period));
  const won = deals.filter((deal) => deal.status === "ganho" && inPeriod(deal.closedAt, period));
  const lost = deals.filter((deal) => deal.status === "perdido" && inPeriod(deal.closedAt, period));
  const last = Math.max(0, ...stages.map((stage) => stage.position));
  const reached = (deal: CrmDeal) => (deal.status === "ganho" ? last + 1 : Math.max(deal.furthest, stages.find((stage) => stage.id === deal.stageId)?.position ?? 1));
  const first = Math.min(...stages.map((stage) => stage.position));
  const funnel = [
    ...stages.map((stage) => ({ id: stage.id, label: stage.name, count: stage.position === first ? arrived.length : arrived.filter((deal) => reached(deal) >= stage.position).length })),
    { id: "ganho", label: "Fechou", count: arrived.filter((deal) => deal.status === "ganho").length },
  ];
  const reasons = new Map<string, number>();
  for (const deal of lost) reasons.set(deal.lostReason || "Sem motivo", (reasons.get(deal.lostReason || "Sem motivo") ?? 0) + 1);
  const cycle = won.map((deal) => (Date.parse(deal.closedAt!) - Date.parse(deal.createdAt)) / DAY);
  return {
    arrived: arrived.length, won: sum(won), lost: lost.length,
    /** De cada 100 decididos no período, quantos fecharam. */
    winRate: won.length + lost.length ? Math.round((won.length / (won.length + lost.length)) * 100) : null,
    cycleDays: cycle.length ? Math.round(cycle.reduce((total, days) => total + days, 0) / cycle.length) : null,
    funnel, channels: table(arrived, (deal) => deal.channel),
    campaigns: table(arrived.filter((deal) => deal.origin.utm_campaign), (deal) => `${deal.channel}\n${deal.origin.utm_campaign}`),
    ads: table(arrived.filter((deal) => deal.paid && deal.origin.utm_content), (deal) => `${deal.channel}\n${deal.origin.utm_content}`),
    pages: table(arrived.filter((deal) => deal.form), (deal) => deal.form!.version),
    reasons: [...reasons].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  };
}

/** A lista de leads em planilha. Aspas e fórmula são neutralizadas: o nome veio
 * de um formulário público e o Excel executa o que começa com = + - @. */
export function toCsv(rows: string[][]): string {
  const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`;
  return "\ufeff" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
}
