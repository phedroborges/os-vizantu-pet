// Monta o relatório de atendimento de um cliente a partir do que foi lido do Tintim.
// Função pura: quem busca e guarda é o tintim.ts.

import { measure, sameSeller, summarize, type Attendance, type OpeningHours, type ServiceEvery, type ServiceFlow, type ServiceReport, type ServiceSource, type ServiceStep, type ServiceStretch, type StoredAttendance } from "./analysis";
import { dayRangeInstants, resolveDashboardPeriod, shiftDay, type DashboardDayRange, type DashboardPeriod } from "../dashboard-period";

/** Um contato do cliente. Sem nome, telefone nem texto: só o que a conta precisa. */
export type ServiceContact = {
  id: string; source: ServiceSource; bought: boolean; first: string; last: string;
  /** Quando a etapa mudou pela última vez: é a data da compra de quem comprou. */
  changed: string | null;
  /** Quanto gastou, quando se sabe. O Tintim não traz: quem descobre é a leitura da conversa. */
  cents?: number;
  /** Em quantas vendas esse valor se divide, quando comprou mais de uma vez. */
  priced?: number;
  /** Atendimentos medidos nas mensagens. */
  items: StoredAttendance[];
  /** A conversa foi lida desde a primeira mensagem. */
  whole?: boolean;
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
  /** Primeiro dia com as conversas guardadas, quando a conta é mais antiga que elas. */
  since?: string;
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const QUIET_DAYS = 15;
/** Até quantos dias o gráfico abre de dia em dia. Acima disso, abre por mês. */
const DAILY = 62;
/** Acima disso os dias viram um borrão, e só semana e mês ficam disponíveis. */
const MOST_DAYS = 190;
/** Dias contados no horário de São Paulo, que não tem horário de verão. */
const dayOf = (at: number) => new Date(at - 3 * HOUR).toISOString().slice(0, 10);
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const date = (day: string) => Number(day.slice(8));
const month = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1];
const longDay = (day: string) => `${date(day)} de ${month(day)}`;
const shortDay = (day: string) => `${date(day)} ${month(day).slice(0, 3)}`;
const instants = (range: DashboardDayRange) => {
  const { fromIso, toIso } = dayRangeInstants(range);
  return [Date.parse(fromIso), Date.parse(toIso) + 1] as const;
};
const daysIn = (range: DashboardDayRange) => { const [from, to] = instants(range); return Math.round((to - from) / DAY); };
/** "26 de dezembro", "1 a 26 de dezembro", "27 de novembro a 26 de dezembro". */
function spoken({ from, to }: DashboardDayRange) {
  const year = from.slice(0, 4) === to.slice(0, 4) ? "" : ` de ${from.slice(0, 4)}`;
  if (from === to) return longDay(to);
  return `${from.slice(0, 7) === to.slice(0, 7) ? date(from) : longDay(from) + year} a ${longDay(to)}${year && ` de ${to.slice(0, 4)}`}`;
}

type Cut = Pick<ServiceStep, "label" | "short" | "partial"> & { from: number; to: number };
/** Os tamanhos de ponto que fazem sentido no período. O primeiro é como o gráfico abre. */
export function sizesFor(range: DashboardDayRange): ServiceEvery[] {
  const days = daysIn(range);
  if (days === 1) return ["hora"];
  const sizes: ServiceEvery[] = [];
  if (days <= MOST_DAYS) sizes.push("dia");
  if (days > 7) sizes.push("semana");
  if (range.from.slice(0, 7) !== range.to.slice(0, 7)) sizes.push("mês");
  return days > DAILY ? sizes.reverse() : sizes;
}
/** Divide o período nos pontos do gráfico. A hora anda de duas em duas. */
export function cutPeriod(range: DashboardDayRange, now: number, every: ServiceEvery): Cut[] {
  const days = daysIn(range);
  const [start, end] = instants(range);
  const cuts: Cut[] = [];
  if (every === "hora") {
    for (let hour = 0; hour < 24 && start + hour * HOUR <= now; hour += 2) {
      const to = start + (hour + 2) * HOUR;
      cuts.push({ label: `${hour}h às ${hour + 2}h`, short: `${hour}h`, partial: to > now, from: start + hour * HOUR, to });
    }
    return cuts;
  }
  for (let from = range.from; from <= range.to;) {
    // A semana vai de segunda a domingo.
    const last = every === "dia" ? from
      : every === "semana" ? shiftDay(from, (7 - new Date(from).getUTCDay()) % 7)
      : shiftDay(`${shiftDay(`${from.slice(0, 7)}-01`, 31).slice(0, 7)}-01`, -1);
    const span = { from, to: last < range.to ? last : range.to };
    const count = daysIn(span);
    const short = every === "dia" ? (days > 14 ? `${date(from)}/${from.slice(5, 7)}` : String(date(from))) : every === "semana" ? `${date(from)}/${from.slice(5, 7)}` : month(from).slice(0, 3);
    const whole = every === "dia" || (every === "semana" ? count === 7 : from.endsWith("-01") && span.to === last);
    const name = every === "mês" ? `${month(from).slice(0, 3)}${from.slice(0, 4) === range.to.slice(0, 4) ? "" : ` ${from.slice(0, 4)}`}`
      : count === 1 ? shortDay(from)
      : `${from.slice(0, 7) === span.to.slice(0, 7) ? date(from) : shortDay(from)} a ${shortDay(span.to)}`;
    const [first, limit] = instants(span);
    cuts.push({ label: whole ? name : `${name} (${count} ${count === 1 ? "dia" : "dias"})`, short, partial: !whole || limit > now, from: Math.max(first, start), to: Math.min(limit, end) });
    from = shiftDay(span.to, 1);
  }
  return cuts;
}

/** No modo "tintim", a venda fica no pedido que estava aberto quando a compra foi marcada. */
function withSales(contact: ServiceContact, client: ServiceClient, now: number): Attendance[] {
  const items = contact.items.map((item) => measure(item, client.hours, now));
  if (client.sale === "conversa") return items.map((item) => ({ ...item, unmarkedSale: item.sold && !contact.bought }));
  const changed = contact.bought && contact.changed ? Date.parse(contact.changed) : -Infinity;
  const buying = items.findLast((item) => item.kind === "pedido" && Date.parse(item.startedAt) <= changed);
  return items.map((item) => (item.read ? { ...item, unmarkedSale: item.sold && !contact.bought } : { ...item, sold: item === buying, unmarkedSale: false }));
}

export function buildReport(all: ServiceContact[], client: ServiceClient, now: number, period: DashboardPeriod = resolveDashboardPeriod({}, dayOf(now))): ServiceReport {
  const within = (at: string, from: number, to: number) => Date.parse(at) >= from && Date.parse(at) < to;
  const contacts = all.filter((contact) => !client.ignore?.includes(contact.id));
  const today = dayOf(now);
  // "Todo o período" começa no primeiro contato que o Tintim tem.
  const range = period.range ?? { from: contacts.reduce((first, contact) => { const day = dayOf(Date.parse(contact.first)); return day < first ? day : first; }, today), to: today };
  const [start, end] = instants(range);
  // A marca de compra muda depois da conversa, então vale a de agora.
  const measured = sameSeller(contacts.flatMap((contact) => withSales(contact, client, now))
    .map((item) => ({ ...item, seller: item.seller && (client.names?.[item.seller] ?? item.seller) })));
  const items = measured.filter((item) => within(item.startedAt, start, end));
  const fresh = contacts.filter((contact) => within(contact.first, start, end));
  const bought = (list: ServiceContact[]) => list.filter((contact) => contact.bought).length;
  const paid = (contact: ServiceContact) => contact.source === "meta" || contact.source === "google";
  const unread = (from: number, to: number) => contacts.filter((contact) => !contact.whole && Date.parse(contact.last) >= from && Date.parse(contact.first) < to).length;
  const cut = shiftDay(today, -QUIET_DAYS);
  const [, limit] = instants({ from: cut, to: cut });
  const known = contacts.filter((contact) => Date.parse(contact.first) < limit);
  const quiet = known.filter((contact) => Date.parse(contact.last) < limit);
  // Dia a dia num período longo passa por tudo centenas de vezes: a data é lida uma vez só.
  const arrivals = contacts.map((contact) => ({ at: Date.parse(contact.first), contact }));
  const talked = measured.map((item) => ({ at: Date.parse(item.startedAt), item }));
  const stretch = (from: number, to: number): ServiceStretch => {
    const list = arrivals.flatMap(({ at, contact }) => (at >= from && at < to ? [contact] : []));
    const { attendances, messages, firstReply, laterReplies, introduced, sold, unanswered } = summarize(talked.flatMap(({ at, item }) => (at >= from && at < to ? [item] : [])));
    return { conversations: list.length, ads: list.filter(paid).length, sold: bought(list), service: { attendances, messages, firstReply, laterReplies, introduced, sold, unanswered } };
  };
  const compare = (): ServiceReport["before"] => {
    if (!period.previous) return undefined;
    const [from, to] = instants(period.previous);
    // Hoje ainda não acabou: compara até esta mesma hora.
    const until = Math.min(to, now - daysIn(range) * DAY);
    // Conta que ainda não existia no começo daqueles dias pareceria um salto enorme.
    if (client.since && period.previous.from < client.since) return undefined;
    if (unread(from, until) || !contacts.some((contact) => Date.parse(contact.first) < from + DAY)) return undefined;
    return { label: spoken(period.previous), ...stretch(from, until) };
  };
  const sizes = sizesFor(range);
  const alive = (step: ServiceStep) => step.conversations + step.service.messages > 0;
  const view = (every: ServiceEvery) => {
    const steps = cutPeriod(range, now, every).map(({ from, to, ...step }): ServiceStep => ({ ...step, ...stretch(from, to) }));
    // Madrugada sem conversa só empurraria o gráfico do dia para o canto.
    return every === "hora" ? steps.slice(Math.max(0, steps.findIndex(alive)), steps.findLastIndex(alive) + 1) : steps;
  };
  const talks = Map.groupBy(items, (item) => item.conversationId);
  const flows = new Map<string, ServiceFlow>();
  for (const contact of fresh) {
    const talk = talks.get(contact.id) ?? [];
    const channel = contact.source === "meta" ? "meta_ads" : contact.source === "google" ? "google_ads" : contact.source === "bio" ? "instagram" : "direto";
    const status = contact.bought || talk.some((item) => item.sold) ? "ganho" : talk.at(-1)?.unanswered ? "perdido" : "aberto";
    const flow = flows.get(channel + status) ?? { channel, door: "whatsapp", status, count: 0, cents: 0, priced: 0 };
    flow.count++;
    if (status === "ganho" && contact.cents) { flow.cents += contact.cents; flow.priced += contact.priced ?? 1; }
    flows.set(channel + status, flow);
  }
  return {
    period: spoken(range),
    conversations: talks.size,
    reading: unread(start, end),
    hours: client.hours,
    sale: items.some((item) => item.read) ? "conversa" : client.sale,
    others: all.length - contacts.length,
    summary: summarize(items),
    every: sizes[0],
    views: Object.fromEntries(sizes.map((every) => [every, view(every)])),
    total: stretch(start, end),
    before: compare(),
    flows: [...flows.values()],
    clients: { quietDays: QUIET_DAYS, active: known.length - quiet.length, quiet: quiet.length, quietBuyers: bought(quiet), since: `Quem já tinha falado até ${longDay(cut)}` },
  };
}
