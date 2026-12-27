// Busca no Tintim as conversas dos clientes e guarda só a medida do atendimento.
// Somente leitura: nada aqui muda etapa, contato ou mensagem lá.
// O texto das mensagens passa pela conta e é descartado; não vai para o banco.

import { getSupabase } from "../supabase-client";
import { readAttendances, type OpeningHours, type ServiceMessage, type ServiceReport, type ServiceSource } from "./analysis";
import { SERVICE_CLIENTS } from "./clients";
import { checkHours } from "./hours";
import type { DashboardPeriod } from "../dashboard-period";
import type { ServiceReview } from "./review";
import { todayIso } from "../dates";
import { applyReading, coversMonth, type MonthReading, type ReadingFile } from "./reading";
import { buildReport, type ServiceClient, type ServiceContact } from "./report";

const API = "https://s.tintim.app/api/v2";
const BUCKET = "atendimento";
/** Mudou a conta em analysis.ts? Aumente: as conversas são lidas de novo. */
const RULES = 3;
const EVERY = 30 * 60_000;
/** O Tintim aceita 600 pedidos por minuto, somando tudo que usa o mesmo usuário. */
const PACE = 140;
const READERS = 12;
/** De quantas em quantas conversas lidas o que já deu certo é guardado. */
const KEEP_EVERY = 200;

type Snapshot = { rules: number; updatedAt: string; contacts: ServiceContact[] };
type Lead = { id: number; source: ServiceSource; origin?: { campaign_name?: string | null; meta_ad_id?: string | null } | null; status_id: number | null; first_message_datetime: string | null; last_message_datetime: string | null; last_status_change_datetime: string | null; is_active: boolean };
type Page<T> = { results: T[]; has_next: boolean };

// A rotina e a página podem carregar cópias diferentes deste arquivo.
type Memory = { snapshots: Map<string, Snapshot>; hours?: Map<string, OpeningHours>; readings?: Map<string, unknown>; problem?: string; slot: number };
const memory = globalThis as { tintim?: Memory };
const state = (): Memory => (memory.tintim ??= { snapshots: new Map(), slot: 0 });
const token = () => process.env.TINTIM_TOKEN?.trim();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function read<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const now = Date.now();
    const turn = (state().slot = Math.max(now, state().slot + PACE));
    await sleep(turn - now);
    const answer = await fetch(API + path, { headers: { authorization: `Bearer ${token()}` }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
    if (answer.ok) return answer.json() as Promise<T>;
    if (answer.status === 401) throw new Error("O Tintim não aceitou a chave. Crie outra em Tokens de API e troque no Easypanel.");
    if ((answer.status !== 429 && answer.status < 500) || attempt >= 5) throw new Error(`O Tintim respondeu ${answer.status}.`);
    await sleep((Number(answer.headers.get("retry-after")) || 5 * (attempt + 1)) * 1000);
  }
}

async function readLeads(account: string): Promise<Lead[]> {
  const leads: Lead[] = [];
  for (let after = 0; ; after = leads.at(-1)!.id) {
    const { results } = await read<Page<Lead>>(`/accounts/${account}/leads?id_after=${after}&page_size=100`);
    if (!results.length) return leads;
    leads.push(...results.sort((a, b) => a.id - b.id));
  }
}

async function readMessages(account: string, lead: number): Promise<ServiceMessage[]> {
  const messages: ServiceMessage[] = [];
  for (let page = 1; ; page++) {
    const answer = await read<Page<{ message: string | null; from_me: boolean; message_datetime: string }>>(`/accounts/${account}/leads/${lead}/messages?page=${page}&page_size=100`);
    messages.push(...answer.results.map((item) => ({ text: item.message ?? "", fromMe: item.from_me, at: item.message_datetime })));
    if (!answer.has_next) return messages;
  }
}

/** Quem chegou pelo link da bio não clicou em anúncio que dê para apontar. */
export const sourceOf = ({ source, origin }: Pick<Lead, "source" | "origin">): ServiceSource =>
  source === "meta" && !origin?.meta_ad_id && /\bbio\b/i.test(origin?.campaign_name ?? "") ? "bio" : source;

/** Lê a conta. Conversa que não teve mensagem nova desde a última leitura não é baixada de novo. */
export async function readAccount(client: ServiceClient, before: ServiceContact[], keep?: (contacts: ServiceContact[]) => Promise<void>): Promise<ServiceContact[]> {
  const [leads, stages] = await Promise.all([readLeads(client.account), read<Page<{ id: number; is_sales: boolean }>>(`/accounts/${client.account}/pipeline-stages?page_size=100`)]);
  const sales = new Set(stages.results.filter((stage) => stage.is_sales).map((stage) => stage.id));
  const old = new Map(before.map((contact) => [contact.id, contact]));
  const contacts = leads.flatMap((lead) => {
    if (!lead.is_active || !lead.first_message_datetime || !lead.last_message_datetime) return [];
    const id = String(lead.id);
    const contact: ServiceContact = { id, source: sourceOf(lead), bought: sales.has(lead.status_id ?? 0), first: lead.first_message_datetime, last: lead.last_message_datetime, changed: lead.last_status_change_datetime, items: [] };
    const known = old.get(id);
    // Enquanto a leitura nova não chega, vale a medida que já existe.
    if (known) contact.items = known.items;
    if (known?.whole && known.last === contact.last) contact.whole = true;
    return [{ contact, lead: lead.id }];
  });
  const all = contacts.map((item) => item.contact);
  // As mais recentes primeiro: são as que a tela mostra ao abrir.
  const queue = contacts.filter(({ contact }) => !contact.whole && !client.ignore?.includes(contact.id)).sort((a, b) => Date.parse(b.contact.last) - Date.parse(a.contact.last));
  let done = 0;
  await Promise.all(Array.from({ length: READERS }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const messages = await readMessages(client.account, item.lead);
      item.contact.items = readAttendances([{ ...item.contact, messages }]);
      item.contact.whole = true;
      if (++done % KEEP_EVERY === 0) await keep?.(all);
    }
  }));
  return all;
}

const file = (projectId: string) => `${projectId}.json`;
async function load(projectId: string): Promise<Snapshot | undefined> {
  const kept = state().snapshots.get(projectId);
  if (kept) return kept;
  const { data } = await getSupabase().storage.from(BUCKET).download(file(projectId));
  if (!data) return undefined;
  const snapshot = JSON.parse(await data.text()) as Snapshot;
  if (snapshot.rules !== RULES) return undefined;
  state().snapshots.set(projectId, snapshot);
  return snapshot;
}
async function store(name: string, content: unknown) {
  const storage = getSupabase().storage;
  const put = () => storage.from(BUCKET).upload(name, JSON.stringify(content), { contentType: "application/json", upsert: true });
  let { error } = await put();
  if (error) {
    // Primeira vez: o lugar ainda não existe. Fechado, só o servidor abre.
    await storage.createBucket(BUCKET, { public: false });
    ({ error } = await put());
  }
  return error;
}
async function save(projectId: string, snapshot: Snapshot) {
  state().snapshots.set(projectId, snapshot);
  const error = await store(file(projectId), snapshot);
  if (error) console.error("[tintim] não guardou a leitura:", error.message);
}

const hoursFile = (projectId: string) => `${projectId}-horario.json`;
const keptHours = () => (state().hours ??= new Map());
/** O horário ajustado na tela, ou o de partida do cliente. */
async function readHours(projectId: string): Promise<OpeningHours> {
  const kept = keptHours().get(projectId);
  if (kept) return kept;
  const { data } = await getSupabase().storage.from(BUCKET).download(hoursFile(projectId));
  const hours = data && checkHours(JSON.parse(await data.text()));
  if (!hours) return SERVICE_CLIENTS[projectId].hours;
  keptHours().set(projectId, hours);
  return hours;
}
export async function saveHours(projectId: string, hours: OpeningHours) {
  const error = await store(hoursFile(projectId), hours);
  if (error) throw error;
  keptHours().set(projectId, hours);
}

// A leitura do mês e as conversas que a provam ficam em arquivos separados: a tela só abre o segundo quando alguém pede.
const readingFile = (projectId: string, month: string, part: "leitura" | "provas") => `${projectId}-${part}-${month}.json`;
const keptReadings = () => (state().readings ??= new Map());
async function loadReading<T>(name: string): Promise<T | undefined> {
  const kept = keptReadings().get(name);
  if (kept) return kept as T;
  const { data } = await getSupabase().storage.from(BUCKET).download(name);
  if (!data) return undefined;
  const content = JSON.parse(await data.text()) as T;
  keptReadings().set(name, content);
  return content;
}
const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
export const readReading = async (projectId: string, month: string) => (Object.hasOwn(SERVICE_CLIENTS, projectId) && MONTH.test(month) ? loadReading<MonthReading>(readingFile(projectId, month, "leitura")) : undefined);
export const readEvidence = async (projectId: string, month: string) => (Object.hasOwn(SERVICE_CLIENTS, projectId) && MONTH.test(month) ? loadReading<ReadingFile["evidence"]>(readingFile(projectId, month, "provas")) : undefined);
export async function saveReading({ evidence, ...reading }: ReadingFile) {
  const content: MonthReading = { ...reading, review: { ...reading.review, evidence: evidence.summary } };
  // As provas primeiro: se a segunda parte falhar, a tela continua com a leitura anterior.
  for (const [part, value] of [["provas", evidence], ["leitura", content]] as const) {
    const name = readingFile(reading.projectId, reading.month, part);
    const error = await store(name, value);
    if (error) throw error;
    keptReadings().set(name, value);
  }
}

/** Um cliente por vez: se um falhar, os outros seguem com o deles. */
export async function syncService() {
  if (!token()) return;
  let problem: string | undefined;
  for (const [projectId, client] of Object.entries(SERVICE_CLIENTS)) {
    try {
      const updatedAt = new Date().toISOString();
      const before = await load(projectId);
      const keep = (contacts: ServiceContact[]) => save(projectId, { rules: RULES, updatedAt, contacts });
      await keep(await readAccount(client, before?.contacts ?? [], keep));
    } catch (error) {
      problem = error instanceof Error ? error.message : "O Tintim não respondeu.";
      console.error("[tintim]", projectId, problem);
    }
  }
  state().problem = problem;
}

let running = false;
export function scheduleService(): void {
  const run = () => {
    if (running) return;
    running = true;
    syncService().catch((error) => console.error("[tintim]", error)).finally(() => { running = false; });
  };
  run();
  setInterval(run, EVERY).unref();
}

export type ServiceState = { report?: ServiceReport; /** O que a IA leu no mês. Só com o mês inteiro escolhido. */ review?: ServiceReview; /** Há leitura do mês, mas o período escolhido é só uma parte dele. */ reviewAway?: boolean; period?: DashboardPeriod; updatedAt?: string; problem?: string };
/** O que a aba mostra. Nada quando o projeto não tem conta no Tintim. */
export async function readService(projectId: string, period?: DashboardPeriod): Promise<ServiceState | undefined> {
  const client = SERVICE_CLIENTS[projectId];
  if (!client) return undefined;
  if (!token()) return { problem: "Falta colocar a chave do Tintim no Easypanel, em TINTIM_TOKEN." };
  const snapshot = await load(projectId).catch(() => undefined);
  if (!snapshot) return { problem: state().problem };
  const hours = await readHours(projectId).catch(() => client.hours);
  const today = todayIso();
  const reading = await readReading(projectId, (period?.range?.to ?? today).slice(0, 7)).catch(() => undefined);
  const contacts = reading ? applyReading(snapshot.contacts, reading, client.sale) : snapshot.contacts;
  const whole = !!reading && coversMonth(period, reading.month, today);
  return {
    period, report: buildReport(contacts, { ...client, hours, ignore: [...(client.ignore ?? []), ...(reading?.ignore ?? [])] }, Date.parse(snapshot.updatedAt), period), updatedAt: snapshot.updatedAt,
    ...(reading && (whole ? { review: reading.review } : { reviewAway: true })),
  };
}
