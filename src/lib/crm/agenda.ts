import { addDays } from "@/lib/plan-schedule";
import { isoDateInSaoPaulo } from "@/lib/dates";
import type { Span } from "./busy";

// Os eventos do Google Agenda na Agenda do CRM. Cada pessoa vê os seus. O evento do
// dono com a etiqueta #vizantu, no título ou na descrição, aparece para a equipe toda.

export type Guest = { email: string; answer: "sim" | "nao" | "talvez" | "espera" };
export type AgendaEvent = {
  id: string; /** O evento que se repete, de onde este veio. */ series?: string; uid: string; title: string; from: string; to: string; allDay: boolean;
  meet?: string; link?: string; guests: Guest[]; /** Aparece para todos. */ team: boolean; /** Está na agenda de quem está vendo. */ mine: boolean; /** Foi criado por ela: dá para mudar daqui. */ editable: boolean;
};
export type AgendaAnswer = { connected: boolean; events: AgendaEvent[]; /** Falta a permissão de ver os eventos. */ reconnect?: boolean; failed?: boolean; /** Uma reunião do CRM mudou de hora lá no Google. */ moved?: boolean };

type Moment = { date?: string; dateTime?: string };
export type RawEvent = {
  id: string; iCalUID?: string; recurringEventId?: string; status?: string; eventType?: string; transparency?: string; summary?: string; description?: string; htmlLink?: string; hangoutLink?: string; organizer?: { self?: boolean };
  start?: Moment; end?: Moment; attendees?: { email?: string; responseStatus?: string; self?: boolean; resource?: boolean }[];
};
const TAG = /(^|[^\p{L}\p{N}_#])#vizantu(?![\p{L}\p{N}_-])/iu;
export const hasTag = (event: Pick<RawEvent, "summary" | "description">) => TAG.test(event.summary ?? "") || TAG.test(event.description ?? "");
export const dropTag = (text = "") => text.replace(new RegExp(TAG, "giu"), "$1").replace(/[ \t]{2,}/g, " ").trim();
export const addTag = (text = "") => (text.trim() ? `${text.trim()}\n\n#vizantu` : "#vizantu");

/** Vale como compromisso: não foi cancelado nem recusado, e não é aniversário nem local de trabalho. */
const counts = (event: RawEvent) => event.status !== "cancelled" && Boolean(event.start && event.end) && !["birthday", "workingLocation"].includes(event.eventType ?? "") && !event.attendees?.some((guest) => guest.self && guest.responseStatus === "declined");
const instant = (at: Moment) => new Date(at.dateTime ?? `${at.date}T00:00:00-03:00`).toISOString();
const ANSWER: Record<string, Guest["answer"]> = { accepted: "sim", declined: "nao", tentative: "talvez" };

export function readEvent(raw: RawEvent): AgendaEvent | null {
  if (!counts(raw)) return null;
  return {
    id: raw.id, series: raw.recurringEventId, uid: raw.iCalUID ?? raw.id, title: dropTag(raw.summary) || "Sem título", from: instant(raw.start!), to: instant(raw.end!), allDay: Boolean(raw.start!.date), meet: raw.hangoutLink, link: raw.htmlLink,
    guests: (raw.attendees ?? []).flatMap((guest) => (guest.self || guest.resource || !guest.email ? [] : [{ email: guest.email, answer: ANSWER[guest.responseStatus ?? ""] ?? "espera" }])), team: hasTag(raw), mine: true,
    editable: raw.organizer?.self !== false && (raw.eventType ?? "default") === "default",
  };
}
/** O que o resto da equipe vê de um evento do dono: sem convidados e sem o link do Google. */
export const forTeam = ({ id, series, uid, title, from, to, allDay, meet }: AgendaEvent): AgendaEvent => ({ id, series, uid, title, from, to, allDay, meet, guests: [], team: true, mine: false, editable: false });
/** As horas que o evento ocupa. O marcado como "livre" no Google não ocupa. */
export const busyOf = (list: RawEvent[]): Span[] => list.flatMap((raw) => (counts(raw) && raw.transparency !== "transparent" ? [{ from: instant(raw.start!), to: instant(raw.end!) }] : []));

/** Os dias em que ele aparece. O de vários dias aparece em cada um. */
export function daysOf({ from, to, allDay }: AgendaEvent): string[] {
  const first = isoDateInSaoPaulo(Date.parse(from));
  if (!allDay) return [first];
  const days = [first], last = isoDateInSaoPaulo(Date.parse(to) - 1);
  while (days.at(-1)! < last && days.length < 62) days.push(addDays(days.at(-1)!, 1));
  return days;
}
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
/** Os e-mails escritos no campo, separados por vírgula, espaço ou linha. */
export function readGuests(text: string): { guests: string[]; wrong?: string } {
  const list = [...new Set(text.split(/[\s,;]+/).filter(Boolean).map((item) => item.toLowerCase()))];
  return { guests: list, wrong: list.find((item) => !EMAIL.test(item)) };
}
