import { createHash } from "node:crypto";
import { decryptSecret, encryptSecret } from "../crypto-secrets";
import { calendarEvents, type CalendarEvent } from "../crm/calendar";
import { loadCrm } from "../crm/storage";
import { rolesQueVeem } from "../permissions";
import { getSupabase } from "../supabase-client";
import type { UserRole } from "../types";
import { appUrl, GoogleError, googleReady, renewPass, revokeGoogle, type GoogleGrant } from "./oauth";

// Leva a agenda do CRM para o Google Agenda da pessoa, num sentido só: o que muda
// aqui muda lá. Fica numa agenda criada pelo sistema, a única que ele enxerga.

type Sent = Record<string, string>;
type Row = { member_id: string; email: string; refresh_token: string; calendar_id: string; events: Sent; problem: string | null; connected_at: string; synced_at: string | null };
const table = () => getSupabase().from("google_calendars");
const memory = globalThis as { calendarPasses?: Map<string, { value: string; until: number }> };
const passes = (memory.calendarPasses ??= new Map());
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

export async function saveCalendar(memberId: string, { email, refreshToken }: GoogleGrant) {
  const pass = await renewPass(refreshToken), before = await readCalendar(memberId);
  if (pass === "caiu") throw new GoogleError("O Google não aceitou a conexão.", 502);
  // Reconectou a mesma conta: continua na agenda que já existe.
  const same = before && (await call(pass.value, `calendars/${encodeURIComponent(before.calendar_id)}`)).ok;
  let calendarId = same ? before.calendar_id : "";
  if (!same) {
    const made = await call(pass.value, "calendars", "POST", { summary: "CRM Vizantu", description: "Compromissos do CRM. Para mudar, use a Agenda do CRM no Vizantu OS.", timeZone: "America/Sao_Paulo" });
    if (!made.ok) throw refused(made);
    calendarId = ((await made.json()) as { id: string }).id;
  }
  passes.set(memberId, pass);
  const { error } = await table().upsert({ member_id: memberId, email, refresh_token: encryptSecret(refreshToken), calendar_id: calendarId, events: same ? before.events : {}, problem: null, connected_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  // Já chega com os compromissos. Se falhar, a rotina manda no minuto seguinte.
  await syncCalendars(memberId).catch((failure) => console.error("[google] primeira agenda:", failure instanceof Error ? failure.message : "erro"));
}

/** Desliga e apaga do Google a agenda que o sistema criou. */
export async function removeCalendar(memberId: string) {
  const row = await readCalendar(memberId);
  if (!row) return;
  const pass = await passOf(row).catch(() => "caiu" as const);
  if (pass !== "caiu") await call(pass, `calendars/${encodeURIComponent(row.calendar_id)}`, "DELETE").catch(() => undefined);
  const { error } = await table().delete().eq("member_id", memberId);
  if (error) throw new Error(error.message);
  passes.delete(memberId);
  const others = await Promise.all([getSupabase().from("google_connection").select("id", { count: "exact", head: true }).eq("email", row.email), table().select("member_id", { count: "exact", head: true }).eq("email", row.email)]);
  if (others.every(({ count, error: unread }) => !unread && !count)) await revokeGoogle(decryptSecret(row.refresh_token));
}

async function passOf(row: Row): Promise<string | "caiu"> {
  const known = passes.get(row.member_id);
  if (known && known.until > Date.now()) return known.value;
  const pass = await renewPass(decryptSecret(row.refresh_token));
  if (pass === "caiu") return "caiu";
  passes.set(row.member_id, pass);
  return pass.value;
}

const versionOf = (event: CalendarEvent) => createHash("sha1").update(JSON.stringify(event)).digest("base64url");
/** Manda só a diferença. Devolve o que ficou no Google e, se parou, o motivo. */
export async function sendChanges(pass: string, calendarId: string, sent: Sent, events: CalendarEvent[]): Promise<{ sent: Sent; problem: string | null }> {
  const base = `calendars/${encodeURIComponent(calendarId)}/events`, now = { ...sent };
  const wanted = new Map(events.map((event) => [event.id, event]));
  for (const [id, event] of wanted) {
    const version = versionOf(event);
    if (now[id] === version) continue;
    const add = () => call(pass, base, "POST", event), change = () => call(pass, `${base}/${id}`, "PUT", event);
    // O código é nosso: se já existiu lá, mesmo apagado, o certo é atualizar.
    let answer = await (now[id] ? change() : add());
    if (now[id] ? answer.status === 404 || answer.status === 410 : answer.status === 409) answer = await (now[id] ? add() : change());
    if (answer.status === 404) return { sent: now, problem: GONE };
    if (!answer.ok) { console.error("[google] compromisso não entrou:", answer.status); return { sent: now, problem: null }; }
    now[id] = version;
  }
  for (const id of Object.keys(now)) {
    if (wanted.has(id)) continue;
    const answer = await call(pass, `${base}/${id}`, "DELETE");
    if (!answer.ok && answer.status !== 404 && answer.status !== 410) { console.error("[google] compromisso não saiu:", answer.status); return { sent: now, problem: null }; }
    delete now[id];
  }
  return { sent: now, problem: null };
}

export async function syncCalendars(only?: string): Promise<void> {
  if (!googleReady()) return;
  const query = table().select("*, member:members(role, active)").is("problem", null);
  const { data, error } = await (only ? query.eq("member_id", only) : query);
  if (error) throw new Error(error.message);
  const rows = (data as (Row & { member: { role: UserRole; active: boolean } | null })[]).filter((row) => row.member?.active && rolesQueVeem("crm").includes(row.member.role));
  if (!rows.length) return;
  const crm = await loadCrm();
  for (const row of rows) {
    try {
      const pass = await passOf(row);
      const result = pass === "caiu" ? { sent: row.events, problem: LOST } : await sendChanges(pass, row.calendar_id, row.events, calendarEvents(crm, { id: row.member_id, owner: row.member!.role === "dono" }, appUrl()));
      const { error: unsaved } = await table().update({ events: result.sent, problem: result.problem, synced_at: new Date().toISOString() }).eq("member_id", row.member_id).eq("calendar_id", row.calendar_id);
      if (unsaved) throw new Error(unsaved.message);
    } catch (failure) {
      console.error("[google] agenda:", failure instanceof Error ? failure.message : "erro");
    }
  }
}

let ticking = false;
export function scheduleCalendars(): void {
  setInterval(() => {
    if (ticking) return;
    ticking = true;
    syncCalendars().catch((error) => console.error("[google] agendas:", error instanceof Error ? error.message : "erro")).finally(() => { ticking = false; });
  }, 60_000).unref();
}
