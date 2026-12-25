import { cancelMeeting, changeMeeting, createMeeting, shareWithTeam, type Edit, type Made, type Meeting } from "../google/events";
import { validDate } from "../finance/calculations";
import { unwrap } from "../storage";
import { getSupabase } from "../supabase-client";
import { readGuests } from "./agenda";
import { contactTitle } from "./figures";
import { CrmInputError, mutateCrm } from "./storage";
import type { CrmContact } from "./types";

// A reunião com um lead: o próximo passo no CRM e o evento no Google andam juntos.
// O Google vem primeiro. Se ele recusar, nada muda aqui e a pessoa fica sabendo.

type Row = Record<string, unknown>;
type Step = { id: string; deal_id: string; minutes: number | null; guests: string[]; google_event_id: string | null; google_member_id: string | null };
const db = () => getSupabase();
const fail = (message: string): never => { throw new CrmInputError(message); };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function readMeeting(raw: Row): { minutes: number; guests: string[] } {
  const minutes = Number(raw.minutes ?? 60);
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 600) fail("Confira a duração.");
  const { guests, wrong } = readGuests(Array.isArray(raw.guests) ? raw.guests.join(",") : "");
  if (wrong) fail(`Confira o e-mail ${wrong}.`);
  if (guests.length > 30) fail("São muitos convidados. O limite é 30.");
  return { minutes, guests };
}
/** A reunião sem lead, criada na Agenda do CRM. */
export function readOpenMeeting(body: Row): Meeting {
  const title = String(body.title ?? "").trim().slice(0, 160) || fail("Dê um nome para a reunião.");
  const day = String(body.day ?? ""), time = String(body.time ?? "");
  if (!validDate(day)) fail("Confira o dia.");
  if (!TIME.test(time)) fail("Escolha o horário.");
  return { title, day, time, ...readMeeting(body), weekly: body.weekly === true, team: body.team === true };
}
/** O que a pessoa mudou em um evento do Google. Só vem o que ela mexeu. */
export function readEdit(body: Row): Edit {
  const edit: Edit = {};
  if (body.title !== undefined) edit.title = String(body.title).trim().slice(0, 160) || fail("Dê um nome para o evento.");
  if (body.when && typeof body.when === "object") {
    const { day, time, minutes } = body.when as Row;
    if (day !== undefined && !validDate(String(day))) fail("Confira o dia.");
    if (time && !TIME.test(String(time))) fail("Escolha o horário.");
    // Um evento criado no Google pode durar mais de um dia.
    if (time && (!Number.isInteger(minutes) || Number(minutes) < 5 || Number(minutes) > 20_160)) fail("Confira a duração.");
    edit.when = { ...(day === undefined ? {} : { day: String(day) }), time: String(time ?? ""), minutes: Number(minutes) };
  }
  if (Array.isArray(body.guests)) edit.guests = { now: readMeeting({ guests: body.guests }).guests, before: readGuests(Array.isArray(body.before) ? body.before.join(",") : "").guests };
  return edit;
}

const readStep = async (activityId: unknown) => (typeof activityId === "string" ? unwrap(await db().from("crm_activities").select("id, deal_id, minutes, guests, google_event_id, google_member_id").eq("id", activityId).maybeSingle()) as Step | null : null);

/** Salva um próximo passo. Só chame depois de conferir de quem ele é (access.ts). */
export async function saveStep(body: Row, memberId: string): Promise<Row> {
  const old = body.activityId ? (await readStep(body.activityId)) ?? fail("Esta atividade não existe mais.") : null;
  const asked = body.meeting && typeof body.meeting === "object" ? body.meeting as Row : null;
  const timed = body.kind === "reuniao" && validDate(String(body.dueOn ?? "")) && TIME.test(String(body.dueTime ?? ""));
  const { minutes, guests } = body.kind === "reuniao" ? asked ? readMeeting(asked) : { minutes: old?.minutes ?? 60, guests: old?.guests ?? [] } : { minutes: null, guests: [] as string[] };
  // Arrastar no calendário não fala do convite: continua como estava.
  const invite = timed && (asked ? asked.invite === true : Boolean(old?.google_event_id));
  const before = old?.google_event_id && old.google_member_id ? { id: old.google_event_id, memberId: old.google_member_id } : null;

  let made: Made | null = null, home = memberId, fresh = false;
  if (invite) {
    const title = String(body.title ?? "").trim().slice(0, 160) || fail("Escreva o que precisa ser feito.");
    const deal = unwrap(await db().from("crm_deals").select("owner_id, contact_id, contact:crm_contacts(name, business, email)").eq("id", old?.deal_id ?? body.dealId).maybeSingle()) as unknown as { owner_id: string | null; contact_id: string; contact: Pick<CrmContact, "name" | "business" | "email"> } | null;
    if (!deal) return fail("Este lead não existe mais.");
    // Quem atende não é quem está marcando: entra como convidado.
    const attends = deal.owner_id && deal.owner_id !== (before?.memberId ?? memberId) ? (unwrap(await db().from("members").select("email").eq("id", deal.owner_id).maybeSingle()) as { email: string | null } | null)?.email?.toLowerCase() : undefined;
    const meeting: Meeting = { title: `${title} · ${contactTitle(deal.contact as CrmContact)}`, day: String(body.dueOn), time: String(body.dueTime), minutes: minutes!, guests: [...new Set([...guests, ...(attends ? [attends] : [])])], team: asked?.team === true };
    if (before) { made = await changeMeeting(before.memberId, before.id, meeting, old!.guests); home = before.memberId; }
    if (!made) { home = memberId; made = await createMeeting(memberId, meeting); fresh = true; }
    if (!deal.contact.email && guests.length === 1) unwrap(await db().from("crm_contacts").update({ email: guests[0] }).eq("id", deal.contact_id));
  } else if (before) await cancelMeeting(before.memberId, before.id);

  try {
    await mutateCrm(body, memberId, { minutes, guests, meet_url: made?.meet ?? null, google_event_id: made?.id ?? null, google_member_id: made ? home : null });
  } catch (error) {
    // Não salvou aqui: o convite não pode ficar solto lá.
    if (made && fresh) await cancelMeeting(home, made.id).catch(() => undefined);
    throw error;
  }
  // A reunião nova já nasce com a etiqueta. Só o dono compartilha, e só o que está na agenda dele.
  if (made && !fresh && home === memberId && typeof asked?.team === "boolean") await shareWithTeam(home, made.id, asked.team);
  return { meetUrl: made?.meet ?? null };
}
export async function removeStep(body: Row, memberId: string): Promise<Row> {
  const old = await readStep(body.activityId);
  if (old?.google_event_id && old.google_member_id) await cancelMeeting(old.google_member_id, old.google_event_id);
  return mutateCrm(body, memberId);
}
