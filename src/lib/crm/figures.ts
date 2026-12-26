// As contas do CRM. Nenhuma tela soma nada por conta própria.
import { isoDateInSaoPaulo } from "@/lib/dates";
import type { ActivityKind, CrmActivity, CrmContact, CrmDeal, CrmFunnel, CrmStage } from "./types";

export const funnelStages = (stages: CrmStage[], funnel: CrmFunnel) =>
  stages.filter((stage) => stage.funnel === funnel).sort((a, b) => a.position - b.position);
/** Reativação é porta de entrada de ex-cliente, não degrau: lead novo não passa por ela. */
export const isReactivation = (stage: Pick<CrmStage, "funnel" | "name">) => stage.funnel === "aquisicao" && /reativa/i.test(stage.name);
/** A etapa para onde o negócio avança. */
export const nextStage = (stages: CrmStage[], stage: CrmStage) =>
  funnelStages(stages, stage.funnel).find((item) => item.position > stage.position && !isReactivation(item));
export const funnelLabel = (funnel: CrmFunnel) => (funnel === "recorrencia" ? "Recorrência" : "Aquisição");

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
/** Reuniões com convite que ainda vão acontecer: saem junto quando o lead sai. */
export const invitesAhead = (deal: CrmDeal, today: string) => openActivities(deal).filter((item) => item.googleEventId && item.dueOn >= today);
export const nextStep = (deal: CrmDeal): CrmActivity | undefined => openActivities(deal)[0];

/** O último contato de verdade: mensagem no WhatsApp, ou ligação, reunião e conversa dadas como feitas. */
export function lastContact(deal: CrmDeal): string | null {
  const done = deal.activities.flatMap((item) => (item.doneAt && item.kind !== "tarefa" ? [item.doneAt] : []));
  return [...done, ...(deal.chat?.lastAt ? [deal.chat.lastAt] : [])].sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
}

/** Dias que o lead está parado, contando do último contato. Zero = não está. Quem
 * tem próximo passo marcado para hoje ou depois não está parado: está esperando. */
export function stalledDays(deal: CrmDeal, stage: CrmStage | undefined, today = isoDateInSaoPaulo(Date.now()), now = Date.now()): number {
  if (deal.status !== "aberto" || !stage?.staleDays) return 0;
  const next = nextStep(deal);
  if (next && next.dueOn >= today) return 0;
  const days = daysSince(deal.touchedAt, now);
  return days >= stage.staleDays ? days : 0;
}

export type Attention = "novo" | "responder" | "atrasado" | "hoje" | "sem-passo" | "parado";
/** Por que este lead precisa de alguém agora. Nulo = está em dia. */
export function attention(deal: CrmDeal, stage: CrmStage | undefined, today: string, now = Date.now()): Attention | null {
  if (deal.status !== "aberto") return null;
  if (!deal.seenAt) return "novo";
  if (deal.chat?.unread) return "responder";
  const next = nextStep(deal);
  if (next && next.dueOn < today) return "atrasado";
  if (next?.dueOn === today) return "hoje";
  if (stalledDays(deal, stage, today, now)) return "parado";
  return next ? null : "sem-passo";
}

export type Suggestion = { kind: ActivityKind; title: string; inDays: number };
const NEXT: Partial<Record<CrmStage["icon"], Suggestion[]>> = {
  entrada: [{ kind: "whatsapp", title: "Chamar no WhatsApp", inDays: 0 }, { kind: "ligacao", title: "Ligar para se apresentar", inDays: 0 }, { kind: "reuniao", title: "Marcar a reunião", inDays: 1 }],
  conversa: [{ kind: "reuniao", title: "Marcar a reunião", inDays: 1 }, { kind: "whatsapp", title: "Retomar a conversa", inDays: 1 }, { kind: "ligacao", title: "Ligar para entender melhor", inDays: 0 }],
  ligacao: [{ kind: "ligacao", title: "Fazer a ligação", inDays: 0 }, { kind: "reuniao", title: "Marcar a reunião", inDays: 1 }, { kind: "whatsapp", title: "Mandar o resumo da ligação", inDays: 0 }],
  reuniao: [{ kind: "whatsapp", title: "Confirmar a reunião", inDays: 0 }, { kind: "tarefa", title: "Montar a proposta", inDays: 1 }, { kind: "reuniao", title: "Remarcar a reunião", inDays: 1 }],
  diagnostico: [{ kind: "tarefa", title: "Fazer o diagnóstico", inDays: 1 }, { kind: "reuniao", title: "Apresentar o diagnóstico", inDays: 2 }],
  proposta: [{ kind: "whatsapp", title: "Perguntar o que achou da proposta", inDays: 2 }, { kind: "ligacao", title: "Tirar dúvidas da proposta", inDays: 1 }, { kind: "tarefa", title: "Enviar o contrato", inDays: 1 }],
  negociacao: [{ kind: "ligacao", title: "Fechar as condições", inDays: 1 }, { kind: "tarefa", title: "Enviar o contrato", inDays: 0 }],
  contrato: [{ kind: "whatsapp", title: "Lembrar da assinatura", inDays: 1 }, { kind: "tarefa", title: "Enviar o contrato", inDays: 0 }],
  pagamento: [{ kind: "whatsapp", title: "Confirmar o pagamento", inDays: 1 }],
  espera: [{ kind: "whatsapp", title: "Perguntar se é um bom momento", inDays: 7 }, { kind: "whatsapp", title: "Mandar uma novidade", inDays: 15 }],
};
/** Os próximos passos que fazem sentido na etapa, prontos para um clique. */
export const suggestions = (stage: CrmStage | undefined): Suggestion[] => {
  if (stage?.funnel === "recorrencia") {
    if (/p[oó]s/i.test(stage.name) || stage.icon === "foguete") {
      return [{ kind: "whatsapp", title: "Fazer check-in de pós-venda", inDays: 2 }, { kind: "ligacao", title: "Conferir satisfação com início", inDays: 3 }, { kind: "reuniao", title: "Alinhar primeiras entregas", inDays: 5 }];
    }
    if (/relaciona/i.test(stage.name) || stage.icon === "conversa") {
      return [{ kind: "reuniao", title: "Apresentar resultados do mês", inDays: 7 }, { kind: "whatsapp", title: "Mandar mensagem de relacionamento", inDays: 5 }, { kind: "ligacao", title: "Checar se está tudo bem", inDays: 7 }];
    }
    if (/oferta|novos|produto/i.test(stage.name) || stage.icon === "proposta") {
      return [{ kind: "reuniao", title: "Apresentar novo serviço/upgrade", inDays: 2 }, { kind: "tarefa", title: "Montar oferta de novo produto", inDays: 1 }, { kind: "whatsapp", title: "Perguntar interesse no novo produto", inDays: 2 }];
    }
    if (/recompra|renova/i.test(stage.name) || stage.icon === "negociacao") {
      return [{ kind: "ligacao", title: "Fechar condições da recompra", inDays: 1 }, { kind: "whatsapp", title: "Enviar proposta de recompra", inDays: 1 }, { kind: "tarefa", title: "Preparar novo contrato", inDays: 1 }];
    }
  }
  if (stage && isReactivation(stage)) {
    return [{ kind: "whatsapp", title: "Retomar contato para reativação", inDays: 1 }, { kind: "ligacao", title: "Ligar para saber como está o negócio", inDays: 2 }, { kind: "whatsapp", title: "Mandar novidade ou case recente", inDays: 5 }];
  }
  return (stage && NEXT[stage.icon]) ?? [{ kind: "whatsapp", title: "Falar no WhatsApp", inDays: 1 }, { kind: "ligacao", title: "Ligar", inDays: 1 }, { kind: "tarefa", title: "Preparar o próximo passo", inDays: 1 }];
};

type HeatRule = "formulario" | "faturamento" | "problema" | "conversa" | "silencio" | "reuniao" | "avanco" | "parado";
/** A etapa que já conta como lead adiantado, em cada funil. */
export const HEAT_STAGE: Record<CrmFunnel, number> = { aquisicao: 5, recorrencia: 4 };
/** As regras da temperatura, do jeito que a tela explica. Mudou aqui, mude em heat(). */
export const HEAT_RULES: { id: HeatRule; points: string; text: string }[] = [
  { id: "formulario", points: "+2", text: "Respondeu o formulário inteiro" },
  { id: "conversa", points: "+2", text: "Mandou mensagem nos últimos 3 dias (+1 se a última foi nossa)" },
  { id: "reuniao", points: "+2", text: "Tem reunião marcada" },
  { id: "faturamento", points: "+2", text: "Fatura mais de R$ 80 mil (+1 de R$ 50 mil a R$ 80 mil)" },
  { id: "problema", points: "+1", text: "Contou o que mais incomoda" },
  { id: "avanco", points: "+1", text: "Já avançou no funil" },
  { id: "silencio", points: "-1", text: "Não responde há 3 dias ou mais" },
  { id: "parado", points: "-2", text: "Nada acontece há 7 dias ou mais" },
];
export const HEAT_LEVELS = { morno: 2, quente: 5 };
export type Heat = { level: "quente" | "morno" | "frio"; points: number; reasons: { rule: HeatRule; points: number; good: boolean; text: string }[] };
/** Quanto vale correr atrás agora. São sinais simples, e a tela mostra quais
 * contaram: ninguém precisa confiar no escuro. */
export function heat(deal: CrmDeal, now = Date.now()): Heat {
  const reasons: Heat["reasons"] = [];
  const sign = (rule: HeatRule, points: number, text: string) => reasons.push({ rule, points, good: points > 0, text });
  if (deal.form) { if (deal.form.state === "completo") sign("formulario", 2, "Respondeu o formulário inteiro"); else sign("formulario", 0, `Parou na etapa ${deal.form.step} de ${deal.form.total} do formulário`); }
  const revenue = deal.contact.revenue ?? "";
  if (/80 mil a|150 mil a|Mais de/i.test(revenue)) sign("faturamento", 2, `Fatura ${revenue.replace(/^M/, "m")}`);
  else if (/50 mil a/i.test(revenue)) sign("faturamento", 1, `Fatura ${revenue}`);
  if (deal.contact.pains.length) sign("problema", 1, "Contou o que precisa resolver");
  const quiet = deal.chat?.lastAt ? daysSince(deal.chat.lastAt, now) : null;
  if (deal.chat?.lastAt && !deal.chat.lastMine && quiet! <= 3) sign("conversa", 2, "Falou com a gente há pouco");
  // Responder não pode esfriar o lead: a conversa de agora continua contando.
  else if (deal.chat?.lastAt && quiet! < 3) sign("conversa", 1, "Conversa em andamento");
  else if (deal.chat?.lastAt && deal.chat.lastMine && quiet! >= 3) sign("silencio", -1, `Sem responder há ${quiet} dias`);
  if (openActivities(deal).some((item) => item.kind === "reuniao")) sign("reuniao", 2, "Tem reunião marcada");
  if (deal.furthest >= HEAT_STAGE[deal.funnel]) sign("avanco", 1, "Já avançou no funil");
  const still = daysSince(deal.touchedAt, now);
  if (still >= 7) sign("parado", -2, `Nada aconteceu nos últimos ${still} dias`);
  const points = reasons.reduce((sum, item) => sum + item.points, 0);
  return { level: points >= HEAT_LEVELS.quente ? "quente" : points >= HEAT_LEVELS.morno ? "morno" : "frio", points, reasons };
}

/** Por onde a pessoa entrou, depois de sair do canal. */
export type Door = "site" | "whatsapp" | "manual";
export const doorOf = (deal: CrmDeal): Door => (deal.form ? "site" : deal.chat ? "whatsapp" : "manual");
export type Flow = { channel: string; door: Door; status: CrmDeal["status"]; count: number; /** Quanto as vendas somam, e quantas delas têm valor. */ cents: number; priced: number };
export function flows(deals: CrmDeal[]): Flow[] {
  const found = new Map<string, Flow>();
  for (const deal of deals) {
    const [channel, door, status] = [deal.channel, doorOf(deal), deal.status];
    const key = `${channel} ${door} ${status}`;
    const flow = found.get(key) ?? { channel, door, status, count: 0, cents: 0, priced: 0 };
    flow.count++;
    const cents = status === "ganho" ? deal.monthCents + deal.onceCents : 0;
    if (cents) { flow.cents += cents; flow.priced++; }
    found.set(key, flow);
  }
  return [...found.values()];
}

/** Quantos chegaram por dia, semana ou mês, conforme o tamanho do período. */
export function timeline(deals: CrmDeal[], { from, to }: Period, today: string): { step: "dia" | "semana" | "mes"; points: { from: string; to: string; paid: number; free: number }[] } {
  const days = deals.map((deal) => ({ day: isoDateInSaoPaulo(Date.parse(deal.createdAt)), paid: deal.paid }));
  const start = from ?? days.reduce((least, { day }) => (day < least ? day : least), today);
  const end = to && to < today ? to : today;
  const plus = (day: string, amount: number) => new Date(Date.parse(day) + amount * DAY).toISOString().slice(0, 10);
  const length = Math.round((Date.parse(end) - Date.parse(start)) / DAY) + 1;
  const step = length <= 31 ? "dia" : length <= 120 ? "semana" : "mes";
  const points: { from: string; to: string; paid: number; free: number }[] = [];
  for (let at = start; at <= end && points.length < 120;) {
    const next = step === "dia" ? plus(at, 1) : step === "semana" ? plus(at, 7) : plus(at.slice(0, 7) + "-28", 7).slice(0, 7) + "-01";
    points.push({ from: at, to: plus(next, -1) < end ? plus(next, -1) : end, paid: 0, free: 0 });
    at = next;
  }
  for (const { day, paid } of days) {
    const point = points.find((item) => day >= item.from && day <= item.to);
    if (point) point[paid ? "paid" : "free"]++;
  }
  return { step, points };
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

export function results(deals: CrmDeal[], stages: CrmStage[], period: Period, funnel?: CrmFunnel) {
  const scopedDeals = funnel ? deals.filter((deal) => deal.funnel === funnel) : deals;
  const scopedStages = funnel ? funnelStages(stages, funnel) : stages;
  // Funil e origem olham quem CHEGOU no período; venda e perda, quem FECHOU nele.
  const arrived = scopedDeals.filter((deal) => inPeriod(deal.createdAt, period));
  const won = scopedDeals.filter((deal) => deal.status === "ganho" && inPeriod(deal.closedAt, period));
  const lost = scopedDeals.filter((deal) => deal.status === "perdido" && inPeriod(deal.closedAt, period));
  const last = Math.max(0, ...scopedStages.map((stage) => stage.position));
  const reached = (deal: CrmDeal) => (deal.status === "ganho" ? last + 1 : Math.max(deal.furthest, scopedStages.find((stage) => stage.id === deal.stageId)?.position ?? 1));
  const first = scopedStages.length ? Math.min(...scopedStages.map((stage) => stage.position)) : 1;
  const funnelSteps = [
    ...scopedStages.filter((stage) => !isReactivation(stage)).map((stage) => ({ id: stage.id, label: stage.name, count: stage.position === first ? arrived.length : arrived.filter((deal) => reached(deal) >= stage.position).length })),
    { id: "ganho", label: funnel === "recorrencia" ? "Recomprou" : "Fechou", count: arrived.filter((deal) => deal.status === "ganho").length },
  ];
  const reasons = new Map<string, number>();
  for (const deal of lost) reasons.set(deal.lostReason || "Sem motivo", (reasons.get(deal.lostReason || "Sem motivo") ?? 0) + 1);
  const cycle = won.map((deal) => (Date.parse(deal.closedAt!) - Date.parse(deal.createdAt)) / DAY);
  return {
    arrived: arrived.length, won: sum(won), lost: lost.length,
    /** De cada 100 decididos no período, quantos fecharam. */
    winRate: won.length + lost.length ? Math.round((won.length / (won.length + lost.length)) * 100) : null,
    cycleDays: cycle.length ? Math.round(cycle.reduce((total, days) => total + days, 0) / cycle.length) : null,
    funnel: funnelSteps, channels: table(arrived, (deal) => deal.channel),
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
