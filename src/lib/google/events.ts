import { randomUUID } from "node:crypto";
import { addTag, busyOf, dropTag, forTeam, hasTag, readEvent, type AgendaAnswer, type AgendaEvent, type RawEvent } from "../crm/agenda";
import { dayRange, type Busy } from "../crm/busy";
import { mutateCrm } from "../crm/storage";
import { addDays } from "../plan-schedule";
import { getSupabase } from "../supabase-client";
import type { UserRole } from "../types";
import { call, gone, passOf, readCalendar, refused, type CalendarRow } from "./calendar";
import { GoogleError } from "./oauth";

// Os eventos da agenda principal da pessoa: ler para mostrar na Agenda do CRM e
// criar as reuniões com link do Meet e convite. O sistema só muda um
// evento quando a pessoa pede, na janela dele.

const HOME = "calendars/primary/events";
const ZONE = "America/Sao_Paulo";
const at = (id: string) => `${HOME}/${encodeURIComponent(id)}`;
const isEvent = (id: unknown): id is string => typeof id === "string" && /^[\w@.-]{1,1024}$/.test(id);
const reason = (failure: unknown) => (failure instanceof Error ? failure.message : "erro");

async function listEvents(pass: string, from: string, to: string): Promise<RawEvent[]> {
  const list: RawEvent[] = [];
  for (let page = "", turn = 0; turn < 10; turn++) {
    const answer = await call(pass, `${HOME}?${new URLSearchParams({ timeMin: from, timeMax: to, singleEvents: "true", orderBy: "startTime", maxResults: "250", ...(page ? { pageToken: page } : {}) })}`);
    if (!answer.ok) throw refused(answer);
    const { items = [], nextPageToken } = await answer.json() as { items?: RawEvent[]; nextPageToken?: string };
    list.push(...items);
    if (!nextPageToken) break;
    page = nextPageToken;
  }
  return list;
}
type Read = { connected: false } | { connected: true; reconnect: true } | { connected: true; failed: true } | { connected: true; list: RawEvent[] };
/** Só lê, então não espera a vez da pessoa: por isso também não guarda o passe, que
 * poderia ser de uma conta que ela acabou de trocar. */
async function readRow(row: CalendarRow | null, from: string, to: string): Promise<Read> {
  if (!row) return { connected: false };
  if (!row.reads_events) return { connected: true, reconnect: true };
  try {
    const pass = await passOf(row, false);
    return pass === "caiu" ? { connected: true, reconnect: true } : { connected: true, list: await listEvents(pass, from, to) };
  } catch (failure) {
    console.error("[google] eventos:", reason(failure));
    return { connected: true, failed: true };
  }
}

/** As horas ocupadas da pessoa num dia. Google fora do ar não impede de marcar. */
export async function busyTimes(memberId: string, day: string, /** A reunião que está sendo mudada não bate com ela mesma. */ except = ""): Promise<Busy> {
  const { from, to } = dayRange(day), read = await readRow(await readCalendar(memberId), from, to);
  return "list" in read ? { connected: true, busy: busyOf(read.list.filter((event) => event.id !== except)) } : { ...read, busy: [] };
}

const memory = globalThis as { teamEvents?: Map<string, { until: number; events: AgendaEvent[] }> };
const kept = (memory.teamEvents ??= new Map());
/** Os eventos que o dono marcou para a equipe. Vale por um minuto, para a tela de
 * cada pessoa não ir até o Google toda vez. */
async function teamEvents(viewerId: string, from: string, to: string): Promise<AgendaEvent[]> {
  const { data, error } = await getSupabase().from("google_calendars").select("*, member:members(role, active)");
  if (error) throw new Error(error.message);
  const owners = (data as (CalendarRow & { member: { role: UserRole; active: boolean } | null })[]).filter((row) => row.member?.active && row.member.role === "dono" && row.member_id !== viewerId);
  return (await Promise.all(owners.map(async (row) => {
    const key = `${row.member_id} ${from}`, known = kept.get(key);
    if (known && known.until > Date.now()) return known.events;
    const read = await readRow(row, from, to);
    // Falhou agora: melhor o que se sabia do que nada.
    if (!("list" in read)) return known?.events ?? [];
    const events = read.list.flatMap((raw) => { const event = readEvent(raw); return event?.team ? [forTeam(event)] : []; });
    for (const [old, { until }] of kept) if (until < Date.now()) kept.delete(old);
    kept.set(key, { until: Date.now() + 60_000, events });
    return events;
  }))).flat();
}

/** O mês na Agenda do CRM: os eventos da pessoa e os da equipe, sem repetir. */
export async function agendaOf(memberId: string, month: string): Promise<AgendaAnswer> {
  const from = dayRange(`${month}-01`).from, to = dayRange(addDays(`${month}-01`, 31).slice(0, 7) + "-01").from;
  const [read, team] = await Promise.all([
    readCalendar(memberId).then((row) => readRow(row, from, to)),
    teamEvents(memberId, from, to).catch((failure) => { console.error("[google] eventos da equipe:", reason(failure)); return []; }),
  ]);
  const mine = "list" in read ? read.list.flatMap((raw) => readEvent(raw) ?? []) : [];
  // Quem foi convidado já tem o mesmo evento na agenda dele: fica o dele, marcado.
  const same = (event: AgendaEvent) => `${event.uid} ${event.from}`, shared = new Set(team.map(same)), own = new Set(mine.map(same));
  const events = [...mine.map((event) => (shared.has(same(event)) ? { ...event, team: true } : event)), ...team.filter((event) => !own.has(same(event)))];
  const moved = "list" in read ? await followMoves(memberId, month, mine).catch((failure) => { console.error("[google] reuniões que mudaram:", reason(failure)); return false; }) : false;
  return { connected: read.connected, events, ...("reconnect" in read ? { reconnect: true } : {}), ...("failed" in read ? { failed: true } : {}), ...(moved ? { moved: true } : {}) };
}

/** "28/12 às 14:00" */
export const whenOf = (day: string, time?: string | null) => `${day.slice(8)}/${day.slice(5, 7)}${time ? ` às ${time.slice(0, 5)}` : ""}`;
/** Um evento só. Apagado lá volta como cancelado; "não achei" pode ser outra conta, então não conclui nada. */
async function lookUp(pass: string, id: string): Promise<AgendaEvent | "apagado" | null> {
  const answer = await call(pass, at(id));
  if (!answer.ok) return null;
  const raw = await answer.json() as RawEvent;
  return raw.status === "cancelled" ? "apagado" : readEvent(raw);
}
const clockOf = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: ZONE });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: ZONE });
/** Mudou a hora da reunião lá no Google? O próximo passo do lead acompanha. */
async function followMoves(memberId: string, month: string, events: AgendaEvent[]): Promise<boolean> {
  const { data, error } = await getSupabase().from("crm_activities").select("id, deal_id, title, due_on, due_time, minutes, meet_url, google_event_id").eq("google_member_id", memberId).is("done_at", null).not("google_event_id", "is", null);
  if (error) throw new Error(error.message);
  const steps = data as { id: string; deal_id: string; title: string; due_on: string; due_time: string | null; minutes: number | null; meet_url: string | null; google_event_id: string }[];
  let moved = false;
  // Estava neste mês e não veio na lista: foi para outro mês ou foi apagada lá.
  const missing = steps.filter((step) => step.due_on.startsWith(month) && !events.some((item) => item.id === step.google_event_id)).sort((a, b) => b.due_on.localeCompare(a.due_on)).slice(0, 10);
  const pass = missing.length ? await passFor(memberId) : "";
  const elsewhere = new Map(await Promise.all(missing.map(async (step) => [step.id, await lookUp(pass, step.google_event_id)] as const)));
  for (const step of steps) {
    const found = elsewhere.get(step.id);
    if (found === "apagado") {
      // O que já passou fica: apagar lá depois da reunião é só arrumação.
      if (step.due_on < dayOf(new Date().toISOString())) continue;
      await mutateCrm({ action: "apagarAtividade", activityId: step.id }, memberId);
      await mutateCrm({ action: "nota", dealId: step.deal_id, text: `${step.title}, de ${whenOf(step.due_on, step.due_time)}, foi apagada no Google Agenda.` }, memberId);
      moved = true;
      continue;
    }
    const event = found ?? events.find((item) => item.id === step.google_event_id);
    if (!event || event.allDay) continue;
    const minutes = Math.round((Date.parse(event.to) - Date.parse(event.from)) / 60_000);
    const next = { due_on: dayOf(event.from), due_time: clockOf(event.from), minutes: minutes >= 15 && minutes <= 600 ? minutes : step.minutes, meet_url: event.meet ?? step.meet_url };
    if (next.due_on === step.due_on && next.due_time === step.due_time && next.minutes === (step.minutes ?? 60) && next.meet_url === step.meet_url) continue;
    const { error: failed } = await getSupabase().from("crm_activities").update(next).eq("id", step.id);
    if (failed) throw new Error(failed.message);
    moved = true;
  }
  return moved;
}

// ---------- Criar e mudar ----------

export type Meeting = { title: string; day: string; time: string; minutes: number; guests: string[]; weekly?: boolean; team?: boolean };
export type Made = { id: string; meet: string | null };

async function passFor(memberId: string): Promise<string> {
  const row = await readCalendar(memberId);
  if (!row) throw new GoogleError("Conecte o Google Agenda em Configurações, na aba Integrações.", 409);
  const pass = row.reads_events ? await passOf(row, false) : "caiu";
  if (pass === "caiu") throw new GoogleError("Conecte o Google Agenda de novo em Configurações, na aba Integrações.", 409);
  return pass;
}
/** Quem criou desligou o Google daqui: não há como mexer no evento dele. */
export const unplugged = (failure: unknown) => failure instanceof GoogleError && failure.status === 409;
const times = ({ day, time, minutes }: Pick<Meeting, "day" | "time" | "minutes">) => {
  const from = Date.parse(`${day}T${time}:00-03:00`);
  const moment = (value: number) => ({ dateTime: new Date(value).toISOString(), timeZone: ZONE });
  return { start: moment(from), end: moment(from + minutes * 60_000) };
};
const WEEKDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Cria a reunião com link do Meet na agenda da pessoa. O Google manda o convite. */
export async function createMeeting(memberId: string, meeting: Meeting): Promise<Made> {
  const pass = await passFor(memberId);
  const answer = await call(pass, `${HOME}?conferenceDataVersion=1&sendUpdates=all`, "POST", {
    summary: meeting.title, ...times(meeting), attendees: meeting.guests.map((email) => ({ email })),
    ...(meeting.team ? { description: addTag() } : {}),
    ...(meeting.weekly ? { recurrence: [`RRULE:FREQ=WEEKLY;BYDAY=${WEEKDAY[new Date(`${meeting.day}T12:00:00Z`).getUTCDay()]}`] } : {}),
    conferenceData: { createRequest: { requestId: randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } },
  });
  if (!answer.ok) throw refused(answer);
  const event = await answer.json() as RawEvent;
  if (meeting.team) kept.clear();
  if (event.hangoutLink) return { id: event.id, meet: event.hangoutLink };
  // Às vezes o link sai um instante depois do evento.
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const later = await call(pass, at(event.id)).catch(() => null);
  return { id: event.id, meet: (later?.ok && (await later.json() as RawEvent).hangoutLink) || null };
}
const LOCKED = "Só quem criou o evento no Google pode mudar isso.";
/** O que mudar em um evento. O que não veio fica como está lá. */
export type Edit = {
  title?: string;
  /** Sem o dia, só troca a hora: é o que vale para todas as vezes de um evento que se repete. Sem a hora, só troca o dia. */
  when?: { day?: string; time: string; minutes: number };
  guests?: { now: string[]; /** Os que a pessoa viu na tela. Quem entrou direto no Google continua. */ before: string[] };
};
function newTimes({ start, end }: RawEvent, { day, time, minutes }: NonNullable<Edit["when"]>) {
  if (start?.date && !time) {
    const days = Math.round((Date.parse(end!.date!) - Date.parse(start.date)) / 86_400_000), first = day ?? start.date;
    return first === start.date ? {} : { start: { date: first }, end: { date: addDays(first, days) } };
  }
  if (!time) throw new GoogleError("Escolha o horário.", 400);
  const next = times({ day: day ?? start?.date ?? dayOf(start!.dateTime!), time, minutes });
  if (start?.date) return { start: { ...next.start, date: null }, end: { ...next.end, date: null } };
  const same = Date.parse(start!.dateTime!) === Date.parse(next.start.dateTime) && Date.parse(end!.dateTime!) === Date.parse(next.end.dateTime);
  return same ? {} : next;
}
/** Muda um evento que já existe. Vazio quando ele foi apagado lá no Google. */
export async function changeEvent(memberId: string, id: unknown, edit: Edit): Promise<Made | null> {
  if (!isEvent(id)) throw new GoogleError("Este evento não existe mais.", 400);
  const pass = await passFor(memberId), found = await call(pass, at(id));
  if (gone(found)) return null;
  if (!found.ok) throw refused(found);
  const event = await found.json() as RawEvent;
  if (event.status === "cancelled") return null;
  const patch: Record<string, unknown> = edit.when ? newTimes(event, edit.when) : {};
  if (edit.title && edit.title !== dropTag(event.summary)) {
    patch.summary = edit.title;
    // A etiqueta estava no nome antigo: passa para a descrição, e a equipe continua vendo.
    if (hasTag(event) && !hasTag({ description: event.description })) patch.description = addTag(event.description);
  }
  if (edit.guests) {
    const { now, before } = edit.guests, invited = event.attendees ?? [], mail = (guest: { email?: string }) => guest.email?.toLowerCase() ?? "";
    // As respostas de quem fica continuam.
    const staying = invited.filter((guest) => now.includes(mail(guest)) || !before.includes(mail(guest))), added = now.filter((email) => !invited.some((guest) => mail(guest) === email));
    if (added.length || staying.length < invited.length) patch.attendees = [...staying, ...added.map((email) => ({ email }))];
  }
  if (!Object.keys(patch).length) return { id, meet: event.hangoutLink ?? null };
  const answer = await call(pass, `${at(id)}?sendUpdates=all`, "PATCH", patch);
  if (gone(answer)) return null;
  if (!answer.ok) throw answer.status === 403 ? new GoogleError(LOCKED, 403) : refused(answer);
  kept.clear();
  return { id, meet: (await answer.json() as RawEvent).hangoutLink ?? event.hangoutLink ?? null };
}
/** Muda hora, nome e convidados da reunião de um lead. */
export const changeMeeting = (memberId: string, id: string, { title, day, time, minutes, guests }: Meeting, invitedBefore: string[]) => changeEvent(memberId, id, { title, when: { day, time, minutes }, guests: { now: guests, before: invitedBefore } });
export async function cancelMeeting(memberId: string, id: unknown): Promise<void> {
  if (!isEvent(id)) throw new GoogleError("Este evento não existe mais.", 400);
  const answer = await call(await passFor(memberId), `${at(id)}?sendUpdates=all`, "DELETE");
  if (!answer.ok && !gone(answer)) throw answer.status === 403 ? new GoogleError(LOCKED, 403) : refused(answer);
  kept.clear();
}

/** Põe ou tira a etiqueta #vizantu. No que se repete, vale para todas as vezes. */
export async function shareWithTeam(memberId: string, id: unknown, on: boolean): Promise<void> {
  if (!isEvent(id)) throw new GoogleError("Este evento não existe mais.", 400);
  const pass = await passFor(memberId), found = await call(pass, at(id));
  if (gone(found)) throw new GoogleError("Este evento não existe mais.", 404);
  if (!found.ok) throw refused(found);
  const mark = async (event: RawEvent) => {
    if (hasTag(event) === on) return;
    const answer = await call(pass, `${at(event.id)}?sendUpdates=none`, "PATCH", on ? { description: addTag(event.description) } : { summary: dropTag(event.summary), description: dropTag(event.description) });
    if (!answer.ok) throw answer.status === 403 ? new GoogleError(LOCKED, 403) : refused(answer);
  };
  await mark(await found.json() as RawEvent);
  // A vez que mudou de hora guarda a descrição dela à parte.
  const today = dayOf(new Date().toISOString());
  const others = (await listEvents(pass, dayRange(addDays(today, -31)).from, dayRange(addDays(today, 120)).from)).filter((event) => event.recurringEventId === id);
  for (const event of others) await mark(event);
  kept.clear();
}
