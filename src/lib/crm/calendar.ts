import { brl } from "@/lib/finance/calculations";
import { stepMinutes } from "./busy";
import { ACTIVITIES, contactTitle, openActivities } from "./figures";
import type { CrmData } from "./types";

// Os compromissos do CRM no formato do Google Agenda: os mesmos três da Agenda
// (próximo passo, mensagem agendada e venda prevista). Tarefa não entra.

export type CalendarEvent = {
  id: string; summary: string; description: string; transparency: "opaque" | "transparent"; status: "confirmed";
  start: { date: string } | { dateTime: string; timeZone: string }; end: CalendarEvent["start"];
  reminders: { useDefault: false; overrides: { method: "popup"; minutes: number }[] };
};
const ZONE = "America/Sao_Paulo";
const nextDay = (day: string) => new Date(Date.parse(day + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10);
const allDay = (day: string) => ({ start: { date: day }, end: { date: nextDay(day) } });
const timed = (from: number, minutes: number) => ({ start: { dateTime: new Date(from).toISOString(), timeZone: ZONE }, end: { dateTime: new Date(from + minutes * 60_000).toISOString(), timeZone: ZONE } });
const quiet = { useDefault: false as const, overrides: [] };
const plainId = (id: string) => id.replaceAll("-", "").toLowerCase();

/** Os compromissos do que a pessoa vê no CRM (`data` já vem filtrado por visible.ts):
 * cada um os seus, o dono os de todos. O que é de outra pessoa leva o nome dela e
 * não ocupa a agenda de quem só acompanha. */
export function calendarEvents(data: Pick<CrmData, "deals" | "scheduled">, memberId: string, names: Map<string, string>, site: string): CalendarEvent[] {
  const other = (ownerId: string | null | undefined) => (ownerId && ownerId !== memberId ? names.get(ownerId) ?? "outra pessoa" : "");
  const by = (ownerId: string | null | undefined) => (other(ownerId) ? ` (${other(ownerId)})` : "");
  const link = (dealId: string) => `Abrir no CRM: ${site}/crm?lead=${dealId}`;
  const events = data.deals.flatMap((deal): CalendarEvent[] => {
    const who = contactTitle(deal.contact);
    // A reunião com convite já está na agenda principal de quem marcou e de quem atende.
    const steps = openActivities(deal).filter((step) => !step.googleEventId || (step.googleMemberId !== memberId && other(deal.ownerId))).map((step): CalendarEvent => ({
      id: plainId(step.id), status: "confirmed", summary: `${step.title} · ${who}${by(deal.ownerId)}`, transparency: step.dueTime && !other(deal.ownerId) ? "opaque" : "transparent",
      description: [ACTIVITIES.find((item) => item.id === step.kind)?.label, deal.contact.phone, link(deal.id)].filter(Boolean).join("\n"),
      ...(step.dueTime ? timed(Date.parse(`${step.dueOn}T${step.dueTime.slice(0, 5)}:00-03:00`), stepMinutes(step.kind, step.minutes)) : allDay(step.dueOn)),
      reminders: step.dueTime && !other(deal.ownerId) ? { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] } : quiet,
    }));
    const worth = deal.monthCents || deal.onceCents;
    if (deal.status === "aberto" && deal.expectedOn) steps.push({
      id: `v${plainId(deal.id)}`, status: "confirmed", summary: `Venda prevista · ${who}${by(deal.ownerId)}`, transparency: "transparent",
      description: [worth ? `${brl(worth)}${deal.monthCents ? " por mês" : ""}` : "", link(deal.id)].filter(Boolean).join("\n"), ...allDay(deal.expectedOn), reminders: quiet,
    });
    return steps;
  });
  for (const message of data.scheduled) {
    const deal = data.deals.find((item) => item.chat?.id === message.chatId);
    if (message.state !== "agendada" || (!deal && message.memberId !== memberId)) continue;
    events.push({
      id: plainId(message.id), status: "confirmed", summary: `Mensagem agendada${deal ? ` · ${contactTitle(deal.contact)}${by(deal.ownerId)}` : ""}`, transparency: "transparent",
      description: ["O sistema envia sozinho na hora marcada.", message.text, deal ? link(deal.id) : ""].filter(Boolean).join("\n\n"), ...timed(Date.parse(message.sendAt), 15), reminders: quiet,
    });
  }
  return events;
}
