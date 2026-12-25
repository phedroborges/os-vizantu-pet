import { createHash } from "node:crypto";
import { decryptSecret, encryptSecret } from "../crypto-secrets";
import { calendarEvents, type CalendarEvent } from "../crm/calendar";
import { dayRange, type Busy } from "../crm/busy";
import { loadCrm } from "../crm/storage";
import { visibleCrm } from "../crm/visible";
import { rolesQueVeem } from "../permissions";
import { getSupabase } from "../supabase-client";
import type { UserRole } from "../types";
import { appUrl, GoogleError, googleReady, renewPass, revokeGoogle, type GoogleGrant } from "./oauth";

// Leva a agenda do CRM para o Google Agenda da pessoa, num sentido só: o que muda
// aqui muda lá. Fica numa agenda criada pelo sistema. Das outras ele só sabe as
// horas ocupadas, para avisar antes de marcar em cima.

type Sent = Record<string, string>;
type Row = { member_id: string; email: string; refresh_token: string; calendar_id: string; events: Sent; problem: string | null; connected_at: string; synced_at: string | null };
const table = () => getSupabase().from("google_calendars");
const memory = globalThis as { calendarPasses?: Map<string, { value: string; until: number }>; calendarTurns?: Map<string, Promise<unknown>> };
const passes = (memory.calendarPasses ??= new Map());
const turns = (memory.calendarTurns ??= new Map());
const LOST = "A conexão com o Google caiu. Conecte de novo.";
const GONE = "A agenda foi apagada no Google. Conecte de novo para criar outra.";

async function call(pass: string, path: string, method = "GET", body?: unknown) {
  return fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
    method, cache: "no-store", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${pass}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
}
const refused = (response: Response) => new GoogleError(`O Google Agenda recusou o pedido (${response.status}).`, 502);

async function readCalendar(memberId: string): Promise<Row | null> {
  const { data, error } = await table().select("*").eq("member_id", memberId).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Row | null;
}
export async function calendarState(memberId: string) {
  const row = await readCalendar(memberId);
  return { ready: googleReady(), ...(row ? { email: row.email, connectedAt: row.connected_at, syncedAt: row.synced_at ?? undefined, problem: row.problem ?? undefined, count: Object.keys(row.events).length } : {}) };
}

/** Um de cada vez por pessoa: conectar, desligar e mandar mudanças mexem na mesma linha. */
function inTurn<T>(memberId: string, work: () => Promise<T>): Promise<T> {
  const next = (turns.get(memberId) ?? Promise.resolve()).then(work);
  turns.set(memberId, next.catch(() => undefined));
  return next;
}
const gone = (response: Response) => response.status === 404 || response.status === 410;
const calendarOf = (row: Pick<Row, "calendar_id">) => `calendars/${encodeURIComponent(row.calendar_id)}`;
/** Tira a permissão no Google, se nenhuma outra ligação usa a mesma conta. */
async function release(row: Row) {
  const others = await Promise.all([getSupabase().from("google_connection").select("id", { count: "exact", head: true }).eq("email", row.email), table().select("member_id", { count: "exact", head: true }).eq("email", row.email)]);
  if (others.every(({ count, error }) => !error && !count)) await revokeGoogle(decryptSecret(row.refresh_token));
}

export async function saveCalendar(memberId: string, { email, refreshToken }: GoogleGrant) {
  await inTurn(memberId, async () => {
    const pass = await renewPass(refreshToken), before = await readCalendar(memberId);
    if (pass === "caiu") throw new GoogleError("O Google não aceitou a conexão.", 502);
    // Reconectou a mesma conta: continua na agenda que já existe.
    const known = before && (await call(pass.value, calendarOf(before)));
    if (known && !known.ok && !gone(known) && known.status !== 403) throw refused(known);
    let calendarId = known?.ok ? before!.calendar_id : "";
    if (!calendarId) {
      const made = await call(pass.value, "calendars", "POST", { summary: "CRM Vizantu", description: "Compromissos do CRM. Para mudar, use a Agenda do CRM no Vizantu OS.", timeZone: "America/Sao_Paulo" });
      if (!made.ok) throw refused(made);
      calendarId = ((await made.json()) as { id: string }).id;
    }
    const { error } = await table().upsert({ member_id: memberId, email, refresh_token: encryptSecret(refreshToken), calendar_id: calendarId, events: known?.ok ? before!.events : {}, problem: null, connected_at: new Date().toISOString(), synced_at: null });
    if (error) throw new Error(error.message);
    // Trocou de conta: a agenda antiga não pode ficar para trás na outra.
    if (before && before.email !== email) {
      const old = await passOf(before).catch(() => "caiu" as const);
      if (old !== "caiu") await call(old, calendarOf(before), "DELETE").catch(() => undefined);
      await release(before).catch(() => undefined);
    }
    passes.set(memberId, pass);
  });
  // Já começa a mandar os compromissos, sem segurar a tela da pessoa.
  void syncCalendars(memberId).catch((failure) => console.error("[google] primeira agenda:", failure instanceof Error ? failure.message : "erro"));
}

/** Desliga e apaga do Google a agenda que o sistema criou. */
export const removeCalendar = (memberId: string) => inTurn(memberId, async () => {
  const row = await readCalendar(memberId);
  if (!row) return;
  const pass = await passOf(row);
  if (pass !== "caiu") {
    const answer = await call(pass, calendarOf(row), "DELETE");
    // Google fora do ar: não esquece a agenda, senão ela fica lá para sempre.
    if (answer.status === 429 || answer.status >= 500) throw refused(answer);
  }
  const { error } = await table().delete().eq("member_id", memberId);
  if (error) throw new Error(error.message);
  passes.delete(memberId);
  await release(row);
});

async function passOf(row: Row, keep = true): Promise<string | "caiu"> {
  const known = passes.get(row.member_id);
  if (known && known.until > Date.now()) return known.value;
  const pass = await renewPass(decryptSecret(row.refresh_token));
  if (pass === "caiu") return "caiu";
  if (keep) passes.set(row.member_id, pass);
  return pass.value;
}

/** As horas ocupadas da pessoa num dia. Só lê, então não espera a vez dela: por isso
 * também não guarda o passe, que poderia ser de uma conta que ela acabou de trocar. */
export async function busyTimes(memberId: string, day: string): Promise<Busy> {
  const row = await readCalendar(memberId);
  if (!row) return { connected: false, busy: [] };
  try {
    const pass = await passOf(row, false);
    if (pass === "caiu") return { connected: true, busy: [], reconnect: true };
    const { from, to } = dayRange(day);
    const answer = await call(pass, "freeBusy", "POST", { timeMin: from, timeMax: to, timeZone: "America/Sao_Paulo", items: [{ id: "primary" }] });
    // Quem conectou antes desta permissão existir precisa conectar de novo.
    if (answer.status === 403 && /insufficient/i.test(await answer.text())) return { connected: true, busy: [], reconnect: true };
    if (!answer.ok) throw refused(answer);
    const { calendars } = await answer.json() as { calendars?: Record<string, { busy?: { start: string; end: string }[]; errors?: { reason?: string }[] }> };
    const mine = Object.values(calendars ?? {})[0];
    if (!mine || mine.errors?.length) throw new GoogleError(`O Google não leu a agenda (${mine?.errors?.[0]?.reason ?? "vazio"}).`, 502);
    return { connected: true, busy: (mine.busy ?? []).map(({ start, end }) => ({ from: new Date(start).toISOString(), to: new Date(end).toISOString() })) };
  } catch (failure) {
    // O Google falhou: quem está marcando segue, sabendo que não deu para conferir.
    console.error("[google] horas ocupadas:", failure instanceof Error ? failure.message : "erro");
    return { connected: true, busy: [], failed: true };
  }
}

const versionOf = (event: CalendarEvent) => createHash("sha1").update(JSON.stringify(event)).digest("base64url");
type Result = { sent: Sent; problem: string | null; /** Foi tudo; senão, o que faltou vai na próxima. */ done: boolean };
/** Manda só a diferença. O que já foi fica anotado, mesmo se parar no meio. */
export async function sendChanges(pass: string, calendarId: string, sent: Sent, events: CalendarEvent[], keep: (sent: Sent) => Promise<void> = async () => {}): Promise<Result> {
  const home = calendarOf({ calendar_id: calendarId }), base = `${home}/events`, now = { ...sent };
  const wanted = new Map(events.map((event) => [event.id, event]));
  let count = 0, done = true;
  const note = async () => { if (++count % 25 === 0) await keep(now); };
  try {
    for (const [id, event] of wanted) {
      const version = versionOf(event);
      if (now[id] === version) continue;
      const add = () => call(pass, base, "POST", event), change = () => call(pass, `${base}/${id}`, "PUT", event);
      // O código é nosso: se já existiu lá, mesmo apagado, o certo é atualizar.
      let answer = await (now[id] ? change() : add());
      if (now[id] ? gone(answer) : answer.status === 409) answer = await (now[id] ? add() : change());
      if (answer.ok) { now[id] = version; await note(); continue; }
      console.error("[google] compromisso não entrou:", answer.status);
      done = false;
      // Um compromisso que o Google não entende não pode travar os outros.
      if (answer.status === 400) continue;
      if ((gone(answer) || answer.status === 403) && gone(await call(pass, home))) return { sent: now, problem: GONE, done };
      return { sent: now, problem: null, done };
    }
    for (const id of Object.keys(now)) {
      if (wanted.has(id)) continue;
      const answer = await call(pass, `${base}/${id}`, "DELETE");
      if (!answer.ok && !gone(answer)) { console.error("[google] compromisso não saiu:", answer.status); return { sent: now, problem: null, done: false }; }
      delete now[id];
      await note();
    }
  } catch (failure) {
    console.error("[google] agenda parou no meio:", failure instanceof Error ? failure.message : "erro");
    done = false;
  }
  return { sent: now, problem: null, done };
}

export async function syncCalendars(only?: string): Promise<void> {
  if (!googleReady()) return;
  const query = table().select("member_id, problem, member:members(role, active)");
  const { data, error } = await (only ? query.eq("member_id", only) : query);
  if (error) throw new Error(error.message);
  for (const { member_id: id, problem, member } of data as unknown as { member_id: string; problem: string | null; member: { role: UserRole; active: boolean } | null }[]) {
    try {
      // Saiu da equipe ou perdeu o CRM: nome e telefone de lead não ficam no Google dela.
      if (!member?.active || !rolesQueVeem("crm").includes(member.role)) await removeCalendar(id);
      else if (!problem) await inTurn(id, () => syncOne(id, member.role));
    } catch (failure) {
      console.error("[google] agenda:", failure instanceof Error ? failure.message : "erro");
    }
  }
}
async function syncOne(memberId: string, role: UserRole) {
  const row = await readCalendar(memberId);
  if (!row || row.problem) return;
  const save = async (patch: Partial<Row>) => {
    const { error } = await table().update(patch).eq("member_id", memberId);
    if (error) throw new Error(error.message);
  };
  const pass = await passOf(row);
  if (pass === "caiu") return save({ problem: LOST });
  const [crm, members] = await Promise.all([loadCrm(), getSupabase().from("members").select("id, name")]);
  if (members.error) throw new Error(members.error.message);
  const names = new Map((members.data as { id: string; name: string }[]).map((member) => [member.id, member.name]));
  const events = calendarEvents(visibleCrm(crm, { id: memberId, role }), memberId, names, appUrl());
  const { sent, problem, done } = await sendChanges(pass, row.calendar_id, row.events, events, (now) => save({ events: now }));
  await save({ events: sent, problem, ...(done ? { synced_at: new Date().toISOString() } : {}) });
}

let ticking = false;
export function scheduleCalendars(): void {
  setInterval(() => {
    if (ticking) return;
    ticking = true;
    syncCalendars().catch((error) => console.error("[google] agendas:", error instanceof Error ? error.message : "erro")).finally(() => { ticking = false; });
  }, 60_000).unref();
}
