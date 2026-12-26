// Monta o relatório de atendimento de um cliente a partir do que foi lido do Tintim.
// Função pura: quem busca e guarda é o tintim.ts.

import { measure, sameSeller, summarize, type Attendance, type OpeningHours, type ServiceFlow, type ServiceReport, type ServiceSource, type ServiceStretch, type StoredAttendance } from "./analysis";

/** Um contato do cliente. Sem nome, telefone nem texto: só o que a conta precisa. */
export type ServiceContact = {
  id: string; source: ServiceSource; bought: boolean; first: string; last: string;
  /** Quando a etapa mudou pela última vez: é a data da compra de quem comprou. */
  changed: string | null;
  /** Atendimentos medidos nas mensagens. Vazio para quem não falou no período. */
  items: StoredAttendance[];
};
export type ServiceClient = {
  account: string;
  /** O horário de partida. O que a equipe ajusta na tela fica guardado em hours.ts e vale no lugar deste. */
  hours: OpeningHours;
  /** "conversa" só onde as frases de venda da equipe foram conferidas; no resto, vale a marca do Tintim. */
  sale: "conversa" | "tintim";
  /** Apelido que a pessoa usa e o nome dela. */
  names?: Record<string, string>;
  /** Contatos que já se sabe que não são clientes: entregador, fornecedor, golpe. */
  ignore?: string[];
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WEEKS = 4;
const QUIET_DAYS = 15;
/** Dias contados no horário de São Paulo, que não tem horário de verão. */
const local = (at: number) => new Date(at - 3 * HOUR);
const midnight = (at: number) => Math.floor((at - 3 * HOUR) / DAY) * DAY + 3 * HOUR;
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const longDay = (at: number) => `${local(at).getUTCDate()} de ${MONTHS[local(at).getUTCMonth()]}`;
const shortMonth = (at: number) => MONTHS[local(at).getUTCMonth()].slice(0, 3);

/** Segunda-feira de três semanas atrás: a tela compara a semana atual com as três anteriores. */
export function periodStart(now: number): number {
  const today = midnight(now);
  return today - ((local(today).getUTCDay() + 6) % 7) * DAY - (WEEKS - 1) * 7 * DAY;
}

function weekLabel(start: number, now: number) {
  const days = Math.min(7, Math.floor((midnight(now) - start) / DAY) + 1);
  const end = start + (days - 1) * DAY;
  const from = `${local(start).getUTCDate()}${shortMonth(start) === shortMonth(end) ? "" : ` ${shortMonth(start)}`}`;
  const span = days === 1 ? `${from} ${shortMonth(end)}` : `${from} a ${local(end).getUTCDate()} ${shortMonth(end)}`;
  return days === 7 ? span : `${span} (${days} ${days === 1 ? "dia" : "dias"})`;
}

/** No modo "tintim", a venda fica no pedido que estava aberto quando a compra foi marcada. */
function withSales(contact: ServiceContact, client: ServiceClient, now: number): Attendance[] {
  const items = contact.items.map((item) => measure(item, client.hours, now));
  if (client.sale === "conversa") return items.map((item) => ({ ...item, unmarkedSale: item.sold && !contact.bought }));
  const changed = contact.bought && contact.changed ? Date.parse(contact.changed) : -Infinity;
  const buying = items.findLast((item) => item.kind === "pedido" && Date.parse(item.startedAt) <= changed);
  return items.map((item) => ({ ...item, sold: item === buying, unmarkedSale: false }));
}

export function buildReport(all: ServiceContact[], client: ServiceClient, now: number): ServiceReport {
  const start = periodStart(now);
  const within = (at: string, from: number, to: number) => Date.parse(at) >= from && Date.parse(at) < to;
  const contacts = all.filter((contact) => !client.ignore?.includes(contact.id));
  const read = contacts.filter((contact) => Date.parse(contact.last) >= start);
  // A marca de compra muda depois da conversa, então vale a de agora.
  const items = sameSeller(read.flatMap((contact) => withSales(contact, client, now))
    .map((item) => ({ ...item, seller: item.seller && (client.names?.[item.seller] ?? item.seller) }))
    .filter((item) => within(item.startedAt, start, Infinity)));
  const fresh = contacts.filter((contact) => within(contact.first, start, Infinity));
  const bought = (list: ServiceContact[]) => list.filter((contact) => contact.bought).length;
  const paid = (contact: ServiceContact) => contact.source === "meta" || contact.source === "google";
  const cut = midnight(now) - QUIET_DAYS * DAY;
  const known = contacts.filter((contact) => Date.parse(contact.first) < cut + DAY);
  const quiet = known.filter((contact) => Date.parse(contact.last) < cut + DAY);
  const period = `${longDay(start)} a ${longDay(now)}`;
  const stretch = (from: number, to: number): ServiceStretch => {
    const list = fresh.filter((contact) => within(contact.first, from, to));
    const { attendances, messages, firstReply, laterReplies, quick, introduced, sold, unanswered } = summarize(items.filter((item) => within(item.startedAt, from, to)));
    return { conversations: list.length, ads: list.filter(paid).length, sold: bought(list), service: { attendances, messages, firstReply, laterReplies, quick, introduced, sold, unanswered } };
  };
  const talks = Map.groupBy(items, (item) => item.conversationId);
  const flows = new Map<string, ServiceFlow>();
  for (const contact of fresh) {
    const talk = talks.get(contact.id) ?? [];
    const channel = contact.source === "meta" ? "meta_ads" : contact.source === "google" ? "google_ads" : "direto";
    const status = contact.bought || talk.some((item) => item.sold) ? "ganho" : talk.at(-1)?.unanswered ? "perdido" : "aberto";
    const flow = flows.get(channel + status) ?? { channel, door: "whatsapp", status, count: 0 };
    flow.count++;
    flows.set(channel + status, flow);
  }
  return {
    period,
    conversations: read.length,
    hours: client.hours,
    sale: client.sale,
    others: all.length - contacts.length,
    summary: summarize(items),
    weeks: Array.from({ length: WEEKS }, (_, index) => {
      const from = start + index * 7 * DAY;
      return { label: weekLabel(from, now), ...stretch(from, from + 7 * DAY) };
    }),
    before: stretch(start + (WEEKS - 2) * 7 * DAY, now - 7 * DAY),
    flows: [...flows.values()],
    clients: { quietDays: QUIET_DAYS, active: known.length - quiet.length, quiet: quiet.length, quietBuyers: bought(quiet), since: `Quem já tinha falado até ${longDay(cut)}` },
  };
}
