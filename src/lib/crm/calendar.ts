import { brl } from "@/lib/finance/calculations";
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

/** O que é desta pessoa: os leads dela e, para o dono, também os sem responsável. */
export function calendarEvents(data: Pick<CrmData, "deals" | "scheduled">, member: { id: string; owner: boolean }, site: string): CalendarEvent[] {
  const deals = data.deals.filter((deal) => deal.ownerId === member.id || (!deal.ownerId && member.owner));
  const link = (dealId: string) => `Abrir no CRM: ${site}/crm?lead=${dealId}`;
  const events = deals.flatMap((deal): CalendarEvent[] => {
    const who = contactTitle(deal.contact);
    const steps = openActivities(deal).map((step): CalendarEvent => ({
      id: plainId(step.id), status: "confirmed", summary: `${step.title} · ${who}`, transparency: step.dueTime ? "opaque" : "transparent",
      description: [ACTIVITIES.find((item) => item.id === step.kind)?.label, deal.contact.phone, link(deal.id)].filter(Boolean).join("\n"),
      ...(step.dueTime ? timed(Date.parse(`${step.dueOn}T${step.dueTime.slice(0, 5)}:00-03:00`), step.kind === "reuniao" ? 60 : 30) : allDay(step.dueOn)),
      reminders: step.dueTime ? { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] } : quiet,
    }));
    const worth = deal.monthCents || deal.onceCents;
    if (deal.status === "aberto" && deal.expectedOn) steps.push({
      id: `v${plainId(deal.id)}`, status: "confirmed", summary: `Venda prevista · ${who}`, transparency: "transparent",
      description: [worth ? `${brl(worth)}${deal.monthCents ? " por mês" : ""}` : "", link(deal.id)].filter(Boolean).join("\n"), ...allDay(deal.expectedOn), reminders: quiet,
    });
    return steps;
  });
  for (const message of data.scheduled) {
    const deal = data.deals.find((item) => item.chat?.id === message.chatId);
    if (message.state !== "agendada" || (deal ? !deals.includes(deal) : message.memberId !== member.id)) continue;
    events.push({
      id: plainId(message.id), status: "confirmed", summary: `Mensagem agendada${deal ? ` · ${contactTitle(deal.contact)}` : ""}`, transparency: "transparent",
      description: ["O sistema envia sozinho na hora marcada.", message.text, deal ? link(deal.id) : ""].filter(Boolean).join("\n\n"), ...timed(Date.parse(message.sendAt), 15), reminders: quiet,
    });
  }
  return events;
}
