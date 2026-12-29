import { keepsGoing } from "../contract-client";
import { derivedFields, parseFaixas } from "../contract-render";
import type { Contract, Member, Tag, Task } from "../types";
import { CARGOS_QUE_PRODUZEM, type Closing, type Entry, type EntryInput, type RateKey, type Settings } from "./types";

const localDateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
function localDate(timestamp: string): string {
  return localDateFormatter.format(new Date(timestamp));
}
export const monthName = (month: string) => new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`));
export const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function money(value: string): number {
  const raw = value.trim().replace(/R\$|\s/g, "");
  if (!/^-?[\d.,]+$/.test(raw)) return NaN;
  // "1.500" é mil e quinhentos: aqui o ponto com três casas separa milhar.
  const thousands = raw.includes(",") || /^-?\d{1,3}(\.\d{3})+$/.test(raw);
  const normalized = thousands ? raw.replaceAll(".", "").replace(",", ".") : raw;
  const amount = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(amount) ? amount : NaN;
}
export function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
export function monthAdd(date: string, count: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + count, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + count, Math.min(d, last))).toISOString().slice(0, 10);
}
export function daysAdd(date: string, count: number, business = false): string {
  const value = new Date(`${date}T12:00:00Z`);
  for (let i = 0; i < count;) { value.setUTCDate(value.getUTCDate() + 1); if (!business || ![0, 6].includes(value.getUTCDay())) i++; }
  return value.toISOString().slice(0, 10);
}
const sum = (items: Entry[]) => items.reduce((total, entry) => total + entry.amount, 0);

export function contractEntries(contract: Contract, settings?: Pick<Settings, "annualAdjustment">): { entries: EntryInput[]; warning?: string } {
  if (contract.status !== "assinado") return { entries: [] };
  const f = contract.fields;
  const start = f.vigencia_inicio;
  const amount = money(f.valor_mensal || "");
  const tiers = parseFaixas(f.faixas_pagamento || f.escalonamento || "");
  // Campos de escalonamento seguem os mesmos nomes do gerador do contrato.
  if (tiers.reduce((total, tier) => total + tier.meses, 0) > 120) return { entries: [], warning: `${contract.title}: o prazo máximo de importação é de 120 meses.` };
  const tierValues = tiers.flatMap((tier) => Array.from({ length: Math.min(tier.meses, 120) }, () => Math.round(tier.valor * 100)));
  const months = contract.paymentStructure === "escalonado" ? tierValues.length : Number(contract.paymentStructure === "projeto" ? f.parcelas || "1" : f.vigencia_meses);
  if (!contract.projectId || !validDate(start || "") || !Number.isInteger(months) || months < 1 || months > 120 || (contract.paymentStructure !== "escalonado" && (!Number.isSafeInteger(amount) || amount <= 0))) {
    return { entries: [], warning: `${contract.title}: complete projeto, valor, início e prazo no contrato.` };
  }
  const projectTotal = contract.paymentStructure === "projeto" ? money(derivedFields(f, contract.paymentMode, contract.paymentStructure).valor_total_formatado || "") : amount;
  // O reajuste anual só toca a recorrência de valor fixo. Escalonado já traz os
  // valores escritos no contrato, e projeto é parcela de um total fechado —
  // reajustar qualquer um dos dois seria cobrar diferente do que foi assinado.
  const adjust = (value: number, index: number) => Math.round(value * (1 + (settings?.annualAdjustment || 0) / 100) ** Math.floor(index / 12));
  const values = contract.paymentStructure === "escalonado" ? tierValues : contract.paymentStructure === "projeto"
    ? Array.from({ length: months }, (_, i) => Math.floor(projectTotal / months) + (i < projectTotal % months ? 1 : 0))
    : Array.from({ length: months }, (_, i) => adjust(amount, i));
  return { entries: values.map((value, index) => ({
    direction: "income", category: contract.paymentStructure === "projeto" ? "campanha" : "servicos",
    description: `${contract.title} · ${index + 1}/${months}`, amount: value,
    competence: monthAdd(start, index).slice(0, 7), projectId: contract.projectId!, memberId: null,
    recurring: contract.paymentStructure !== "projeto", seriesId: contract.id, sourceKey: `contract:${contract.id}:${index}`,
    notes: "Gerado do contrato assinado.",
  })) };
}

/** Quem recebe por produção. O estratégico tem salário fechado e fica fora do Financeiro. */
export const produz = (member: Pick<Member, "role">) => (CARGOS_QUE_PRODUZEM as readonly string[]).includes(member.role);

// Uma tarefa só entra no financeiro quando o estado ATUAL é Aprovado ou
// Finalizado. O favorecido também é sempre o responsável ATUAL. Isso mantém o
// painel explicável olhando a própria tarefa, sem reconstruir uma autoria
// histórica que pode divergir do responsável visível hoje.
const PAYABLE_STATUSES = new Set<Task["status"]>(["aprovado", "finalizado"]);

// A competência começa quando a tarefa entrou na sequência final em que está
// hoje. Aprovado -> Finalizado é a mesma sequência; Aprovado -> Problema ->
// Aprovado começa outra e usa a segunda aprovação.
function payableEnteredAt(task: Task): string | undefined {
  if (!PAYABLE_STATUSES.has(task.status)) return undefined;
  const history = task.statusHistory
    .filter((event) => Number.isFinite(Date.parse(event.enteredAt)))
    .sort((a, b) => Date.parse(a.enteredAt) - Date.parse(b.enteredAt));
  let index = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].status === task.status) { index = i; break; }
  }
  if (index < 0) {
    for (let i = history.length - 1; i >= 0; i--) {
      if (PAYABLE_STATUSES.has(history[i].status)) { index = i; break; }
    }
  }
  if (index >= 0) {
    while (index > 0 && PAYABLE_STATUSES.has(history[index - 1].status)) index--;
    return history[index].enteredAt;
  }

  // Atividades antigas são o fallback quando o status_history está incompleto.
  const activities = task.comments
    .filter((comment) => comment.kind === "activity" && comment.fieldKey === "status" && Number.isFinite(Date.parse(comment.createdAt)))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  index = -1;
  for (let i = activities.length - 1; i >= 0; i--) {
    if (activities[i].newValue === task.status) { index = i; break; }
  }
  if (index < 0) {
    for (let i = activities.length - 1; i >= 0; i--) {
      if (PAYABLE_STATUSES.has(activities[i].newValue as Task["status"])) { index = i; break; }
    }
  }
  if (index < 0) return undefined;
  while (index > 0 && PAYABLE_STATUSES.has(activities[index - 1].newValue as Task["status"])) index--;
  return activities[index].createdAt;
}

// `rule` guarda por que a peça custa o que custa, para o extrato explicar o
// valor sem depender de cálculo manual.
export type PriceRule = { pack: boolean; packSize: number; unit: number; extraCards: number; extraCardValue: number };
export type ProductionLine = { taskStatus?: Task["status"]; taskId: string; name: string; projectId: string; memberId?: string; producerId: string | null; rateKey: RateKey | null; package: boolean; cards: number; dueDate: string; deliveredDate: string | null; competence?: string | null; late: boolean; deliveredLate: boolean; base: number; total: number; counted: boolean; ready: boolean; pendencia: string | null; rule: PriceRule | null };

// O mês em que a peça é paga. Normalmente é o da aprovação; muda só quando a
// peça foi aprovada depois de o mês da pessoa ser fechado.
export const competenceOf = (line: Pick<ProductionLine, "competence" | "deliveredDate">) => line.competence ?? line.deliveredDate?.slice(0, 7) ?? null;

export function productionLines(tasks: Task[], tags: Tag[], settings: Settings, members: Member[], closings: Pick<Closing, "memberId" | "competence" | "taskIds" | "paidOn">[] = [], entries: Pick<Entry, "sourceKey" | "competence" | "cancelled">[] = []): ProductionLine[] {
  const labels = new Map(tags.map((tag) => [tag.id, tag.label]));
  // Enquanto o mês não foi pago, ele continua recebendo as peças dele (uma peça
  // corrigida depois do fechamento, por exemplo). Depois de pago, peça nova
  // daquele mês entra no próximo mês aberto: o pago não muda e nada se perde.
  const closed = new Map(closings.filter((closing) => closing.paidOn).map((closing) => [`${closing.memberId}:${closing.competence}`, new Set(closing.taskIds)]));
  // Peça já lançada fica no mês em que foi paga, mesmo que volte para ajuste
  // e seja aprovada de novo depois: não é paga duas vezes nem muda de mês.
  const paidIn = new Map(entries.filter((entry) => !entry.cancelled && entry.sourceKey?.startsWith("production:")).map((entry) => [entry.sourceKey!.slice("production:".length), entry.competence]));
  const competenceFor = (month: string, producerId: string | null, taskId: string) => {
    const paid = paidIn.get(taskId);
    if (paid) return paid;
    let current = month;
    for (let paid = producerId ? closed.get(`${producerId}:${current}`) : undefined; paid && !paid.has(taskId); paid = closed.get(`${producerId}:${current}`)) current = monthAdd(`${current}-01`, 1).slice(0, 7);
    return current;
  };
  const produzem = new Map(members.filter(produz).map((member) => [member.id, member]));
  const rows = tasks.map((task) => {
    const format = [...task.formatTagIds.map((id) => labels.get(id) || ""), task.name].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const rateKey: RateKey | null = task.paidAs ? (task.paidAs === "nenhum" ? null : task.paidAs) : /manual.*marca/.test(format) ? "manual" : /canva|apresentacao/.test(format) ? "canva" : /carross/.test(format) ? "carrossel" : /reels?|video/.test(format) ? "reels" : /estatico|feed|stor(y|ies)/.test(format) ? "estatico" : null;
    const payable = PAYABLE_STATUSES.has(task.status);
    const deliveredAt = payableEnteredAt(task);
    const delivered = payable && deliveredAt ? localDate(deliveredAt) : null;
    const person = task.assigneeId ? produzem.get(task.assigneeId) : undefined;
    const pay = person ? compensationFor(settings, person, delivered?.slice(0, 7) || localDate(new Date().toISOString()).slice(0, 7)) : null;
    const producerId = person && pay?.mode !== "none" ? person.id : null;
    const dueDate = daysAdd(localDate(task.createdAt), task.captacaoId ? settings.packageDays : settings.soloDays, settings.deadlineMode === "business");
    const deliveredLate = Boolean(delivered && delivered > dueDate);
    const late = !delivered && task.status === "em_criacao" && dueDate < localDate(new Date().toISOString());
    const counted = payable && Boolean(delivered);
    const pendencia = !payable ? "Só tarefas aprovadas ou finalizadas entram no financeiro."
      : !delivered ? "A tarefa não tem data registrada de aprovação ou finalização."
      : !producerId ? "O responsável atual não tem remuneração por demanda configurada."
      : pay?.mode === "salary" ? "Incluído no salário fixo mensal."
      : !rateKey ? "A tarefa não tem um tipo de peça com valor na tabela."
      : null;
    return { taskStatus: task.status, taskId: task.id, name: task.name, projectId: task.projectId, memberId: task.assigneeId, producerId, rateKey, package: Boolean(task.captacaoId), cards: 8, dueDate, deliveredDate: delivered, competence: delivered ? competenceFor(delivered.slice(0, 7), producerId, task.id) : null,
      late, deliveredLate, base: 0, total: 0, counted, ready: counted && !pendencia, pendencia, rule: null as PriceRule | null,
      group: `${task.projectId}:${task.captacaoId || task.id}:${producerId}:${rateKey}` };
  });
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!row.ready) continue;
    const group = groups.get(row.group) || [];
    group.push(row);
    groups.set(row.group, group);
  }
  for (const group of groups.values()) group.sort((a, b) => a.taskId.localeCompare(b.taskId));
  for (const row of rows) {
    if (!row.ready || !row.rateKey) continue;
    const rate = settings.rates[row.rateKey];
    const group = groups.get(row.group)!;
    const rank = group.indexOf(row);
    const discountedCount = Math.floor(group.length / 5) * 5;
    const noPacote = row.package && rate.pack !== null && rank < discountedCount;
    row.base = noPacote ? Math.floor(rate.pack! / 5) + (rank % 5 < rate.pack! % 5 ? 1 : 0) : rate.unit;
    const extraCards = row.rateKey === "carrossel" ? Math.max(0, row.cards - 8) : 0;
    row.base += extraCards * settings.extraCard;
    row.total = row.base;
    row.rule = { pack: noPacote, packSize: 5, unit: noPacote ? rate.pack! : rate.unit, extraCards, extraCardValue: settings.extraCard };
  }
  return rows;
}

// ---------- Contrato chegando ao fim ----------
// Mensalidade não termina no prazo: passa a valer mês a mês (`continues`). O
// aviso é a hora de rever o valor, não um risco de perder o cliente.
export type ContractAlert = { continues: boolean; contractId: string; title: string; projectId: string | null; endsOn: string; days: number };
export function contractAlerts(contracts: Contract[], today: string, within = 30): ContractAlert[] {
  return contracts.flatMap((contract) => {
    if (contract.status !== "assinado") return [];
    const start = contract.fields.vigencia_inicio;
    const months = Number(contract.fields.vigencia_meses);
    if (!start || !validDate(start) || !Number.isInteger(months) || months < 1) return [];
    const endsOn = monthAdd(start, months);
    const days = Math.round((Date.parse(`${endsOn}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);
    if (days < 0 || days > within) return [];
    return [{ continues: keepsGoing(contract), contractId: contract.id, title: contract.title, projectId: contract.projectId ?? null, endsOn, days }];
  });
}

// ---------- Fechamento por diretor criativo ----------
//
// O fechamento é calculado peça a peça, mas ninguém paga peça a peça: paga-se
// uma pessoa, uma vez no mês. Sem esta soma, fechar o mês de três pessoas com
// dezenas de entregas vira contagem manual, que é exatamente onde o erro entra.
//
// "Já lançado" vem do lançamento gravado, não da tabela de preços: mudar a
// tabela depois não pode reescrever o que já foi combinado e registrado. "A
// lançar" vem da estimativa atual, porque essa ainda é negociável.
// O fechamento de um diretor criativo no mês: quantas peças, de que tipo,
// quanto já virou despesa, quanto falta lançar e o extrato item a item.
export type ProducerClosing = {
  producerId: string; pieces: number; unpriced: number; lines: ProductionLine[];
  byFormat: { rateKey: RateKey; count: number; total: number }[];
  launched: number; pending: number; total: number; pendingTaskIds: string[];
  paymentMode?: "demand" | "salary"; salary?: number; cancelledTaskIds?: string[];
};
export function producerClosing(lines: ProductionLine[], entries: Entry[]): ProducerClosing[] {
  const lancado = new Map<string, Entry>();
  for (const entry of entries) {
    if (entry.sourceKey?.startsWith("production:")) lancado.set(entry.sourceKey.slice("production:".length), entry);
  }
  const porPessoa = new Map<string, ProductionLine[]>();
  for (const line of lines) {
    if (!line.producerId || !line.counted) continue;
    porPessoa.set(line.producerId, [...(porPessoa.get(line.producerId) ?? []), line]);
  }
  return [...porPessoa.entries()].map(([producerId, doDiretor]) => {
    const formatos = new Map<RateKey, { count: number; total: number }>();
    let launched = 0, pending = 0;
    const pendingTaskIds: string[] = [];
    for (const line of doDiretor) {
      if (!line.ready || !line.rateKey) continue;
      const registro = lancado.get(line.taskId);
      if (registro?.cancelled) continue;
      const valor = registro ? registro.amount : line.total;
      if (registro) launched += valor; else { pending += valor; pendingTaskIds.push(line.taskId); }
      const atual = formatos.get(line.rateKey!) ?? { count: 0, total: 0 };
      formatos.set(line.rateKey!, { count: atual.count + 1, total: atual.total + valor });
    }
    return {
      producerId, pieces: doDiretor.length, unpriced: doDiretor.filter((line) => !line.ready).length,
      lines: [...doDiretor].sort((a, b) => (a.deliveredDate ?? "").localeCompare(b.deliveredDate ?? "") || a.name.localeCompare(b.name)),
      byFormat: [...formatos.entries()].map(([rateKey, dados]) => ({ rateKey, ...dados })).sort((a, b) => b.total - a.total),
      launched, pending, total: launched + pending, pendingTaskIds, cancelledTaskIds: doDiretor.filter((line) => lancado.get(line.taskId)?.cancelled).map((line) => line.taskId),
    };
  }).sort((a, b) => b.total - a.total);
}


export function compensationFor(settings: Settings, member: Pick<Member, "id" | "role">, month: string) {
  return [...(settings.compensationRules ?? [])].filter((rule) => rule.memberId === member.id && rule.fromMonth <= month).sort((a, b) => b.fromMonth.localeCompare(a.fromMonth))[0]
    ?? { memberId: member.id, fromMonth: "", mode: member.role === "diretor_criativo" ? "demand" as const : "none" as const, salary: 0 };
}

export function teamClosingsFromLines(lines: ProductionLine[], entries: Entry[], members: Member[], settings: Settings, month: string): ProducerClosing[] {
  const delivered = lines.filter((line) => line.counted && competenceOf(line) === month);
  const closings = producerClosing(delivered, entries);
  for (const person of members.filter(produz)) {
    const pay = compensationFor(settings, person, month);
    if (pay.mode !== "salary") continue;
    const own = delivered.filter((line) => line.producerId === person.id);
    const booked = entries.filter((entry) => !entry.cancelled && entry.direction === "expense" && entry.category === "producao" && entry.memberId === person.id && entry.competence === month);
    const salaryEntry = entries.find((entry) => entry.sourceKey === `salary:${person.id}:${month}`);
    const launched = sum(booked);
    const pending = salaryEntry ? 0 : Math.max(0, pay.salary - launched);
    const closing: ProducerClosing = { producerId: person.id, pieces: own.length, unpriced: 0, lines: [...own].sort((a, b) => a.name.localeCompare(b.name)), byFormat: [], launched, pending, total: launched + pending, pendingTaskIds: [], paymentMode: "salary", salary: pay.salary };
    const index = closings.findIndex((item) => item.producerId === person.id);
    if (index < 0) closings.push(closing); else closings[index] = closing;
  }
  return closings.sort((a, b) => b.total - a.total);
}
