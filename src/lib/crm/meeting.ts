import { todayIso } from "../dates";
import { cancelMeeting, changeMeeting, createMeeting, shareWithTeam, unplugged, whenOf, type Edit, type Made, type Meeting } from "../google/events";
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
type Step = { id: string; deal_id: string; minutes: number | null; guests: string[]; meet_url: string | null; google_event_id: string | null; google_member_id: string | null };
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

const readStep = async (activityId: unknown) => (typeof activityId === "string" ? unwrap(await db().from("crm_activities").select("id, deal_id, minutes, guests, meet_url, google_event_id, google_member_id").eq("id", activityId).maybeSingle()) as Step | null : null);

const STAYS = "Quem criou esta reunião desligou o Google Agenda daqui, então o convite antigo continua valendo. Avise os convidados.";
/** Cancela o convite. Se quem criou desligou o Google, a pessoa segue e fica sabendo. */
async function cancelInvite(step: { id: string; memberId: string }): Promise<string | undefined> {
  try { await cancelMeeting(step.memberId, step.id); }
  catch (failure) { if (unplugged(failure)) return STAYS; throw failure; }
}

/** Salva um próximo passo. Só chame depois de conferir de quem ele é (access.ts). */
export async function saveStep(body: Row, memberId: string): Promise<Row> {
  const old = body.activityId ? (await readStep(body.activityId)) ?? fail("Esta atividade não existe mais.") : null;
  const asked = body.meeting && typeof body.meeting === "object" ? body.meeting as Row : null;
  const timed = body.kind === "reuniao" && validDate(String(body.dueOn ?? "")) && TIME.test(String(body.dueTime ?? ""));
  const { minutes, guests } = body.kind === "reuniao" ? asked ? readMeeting(asked) : { minutes: old?.minutes ?? 60, guests: old?.guests ?? [] } : { minutes: null, guests: [] as string[] };
  // Arrastar no calendário não fala do convite: continua como estava.
  const invite = timed && (asked ? asked.invite === true : Boolean(old?.google_event_id));
  const before = old?.google_event_id && old.google_member_id ? { id: old.google_event_id, memberId: old.google_member_id } : null;

  let made: Made | null = null, home = memberId, fresh = false, warning: string | undefined, link: string | null = null;
  if (invite) {
    const title = String(body.title ?? "").trim().slice(0, 160) || fail("Escreva o que precisa ser feito.");
    const deal = unwrap(await db().from("crm_deals").select("owner_id, contact_id, contact:crm_contacts(name, business, email)").eq("id", old?.deal_id ?? body.dealId).maybeSingle()) as unknown as { owner_id: string | null; contact_id: string; contact: Pick<CrmContact, "name" | "business" | "email"> } | null;
    if (!deal) return fail("Este lead não existe mais.");
    // Quem atende não é quem está marcando: entra como convidado.
    const attends = deal.owner_id && deal.owner_id !== (before?.memberId ?? memberId) ? (unwrap(await db().from("members").select("email").eq("id", deal.owner_id).maybeSingle()) as { email: string | null } | null)?.email?.toLowerCase() : undefined;
    const meeting: Meeting = { title: `${title} · ${contactTitle(deal.contact as CrmContact)}`, day: String(body.dueOn), time: String(body.dueTime), minutes: minutes!, guests: [...new Set([...guests, ...(attends ? [attends] : [])])], team: asked?.team === true };
    if (before) {
      home = before.memberId;
      try {
        made = await changeMeeting(before.memberId, before.id, meeting, old!.guests);
        // Alguém apagou lá: criar outra aqui chamaria o cliente de novo sem ninguém pedir.
        if (!made) warning = "Esta reunião não está mais no Google. Mudou só aqui, sem avisar ninguém. Para convidar de novo, abra e ligue o convite.";
      } catch (failure) {
        if (!unplugged(failure)) throw failure;
        warning = STAYS;
        link = old!.meet_url;
      }
    } else { made = await createMeeting(memberId, meeting); fresh = true; }
    if (!deal.contact.email && guests.length === 1) unwrap(await db().from("crm_contacts").update({ email: guests[0] }).eq("id", deal.contact_id));
  } else if (before) warning = await cancelInvite(before);

  try {
    await mutateCrm(body, memberId, { minutes, guests, meet_url: made ? made.meet : link, google_event_id: made?.id ?? null, google_member_id: made ? home : null });
  } catch (error) {
    // Não salvou aqui: o convite não pode ficar solto lá.
    if (made && fresh) await cancelMeeting(home, made.id).catch(() => undefined);
    throw error;
  }
  // A reunião nova já nasce com a etiqueta. Só o dono compartilha, e só o que está na agenda dele.
  if (made && !fresh && home === memberId && typeof asked?.team === "boolean") await shareWithTeam(home, made.id, asked.team);
  return { meetUrl: made ? made.meet : link, ...(warning ? { warning } : {}) };
}
export async function removeStep(body: Row, memberId: string): Promise<Row> {
  const old = await readStep(body.activityId);
  const warning = old?.google_event_id && old.google_member_id ? await cancelInvite({ id: old.google_event_id, memberId: old.google_member_id }) : undefined;
  return { ...(await mutateCrm(body, memberId)), ...(warning ? { warning } : {}) };
}

const clock = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
/** O pedido tira leads de cena: não fechou ou foi apagado, um só ou vários. */
export const closesDeals = (body: Row) => ["perder", "apagar"].includes(String(body.action === "lote" ? (body.each as Row | undefined)?.action : body.action));
/** Quem saiu de cena não fica com reunião marcada: o convite é cancelado e os
 * convidados são avisados. O CRM vem primeiro, para o Google fora do ar não impedir. */
export async function closeDeals(body: Row, memberId: string): Promise<Row> {
  const erased = (body.action === "lote" ? (body.each as Row).action : body.action) === "apagar";
  const ids = (body.action === "lote" ? (Array.isArray(body.dealIds) ? body.dealIds : []) : [body.dealId]).filter((id): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id));
  const today = todayIso();
  type Booked = { id: string; deal_id: string; title: string; due_on: string; due_time: string | null; google_event_id: string; google_member_id: string };
  const booked = (ids.length ? unwrap(await db().from("crm_activities").select("id, deal_id, title, due_on, due_time, google_event_id, google_member_id").in("deal_id", ids).is("done_at", null).not("google_event_id", "is", null).gte("due_on", today)) as Booked[] : [])
    .filter((step) => step.google_member_id && (step.due_on > today || (step.due_time ?? "99") > clock()));
  const result = await mutateCrm(body, memberId);
  if (!booked.length) return result;
  // Só o que saiu mesmo: numa seleção, a venda feita fica como estava.
  const left = new Map((unwrap(await db().from("crm_deals").select("id, status").in("id", ids)) as { id: string; status: string }[]).map((row) => [row.id, row.status]));
  const stuck: string[] = [];
  for (const step of booked.filter(({ deal_id }) => (erased ? !left.has(deal_id) : left.get(deal_id) === "perdido"))) {
    try {
      await cancelMeeting(step.google_member_id, step.google_event_id);
      if (erased) continue;
      await mutateCrm({ action: "apagarAtividade", activityId: step.id }, memberId);
      await mutateCrm({ action: "nota", dealId: step.deal_id, text: `${step.title}, de ${whenOf(step.due_on, step.due_time)}, foi cancelada e os convidados foram avisados.` }, memberId);
    } catch (failure) {
      console.error("[google] reunião não cancelada:", failure instanceof Error ? failure.message : "erro");
      stuck.push(`${step.title}, de ${whenOf(step.due_on, step.due_time)}`);
    }
  }
  return stuck.length ? { ...result, warning: `Não deu para cancelar no Google: ${stuck.slice(0, 3).join("; ")}${stuck.length > 3 ? ` e mais ${stuck.length - 3}` : ""}. Cancele por lá.` } : result;
}
