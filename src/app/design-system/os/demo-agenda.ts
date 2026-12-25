// O Google Agenda da prévia, inteiro no navegador. Eventos, convidados e links são
// inventados: nada fala com o Google e nenhum convite é enviado.
import type { AgendaState } from "@/components/google-agenda";
import { daysOf, forTeam, type AgendaAnswer, type AgendaEvent, type Guest } from "@/lib/crm/agenda";
import type { Busy } from "@/lib/crm/busy";
import { todayIso } from "@/lib/dates";
import { addDays } from "@/lib/plan-schedule";
import { readDemo, writeDemo } from "./demo-store";

type Made = { id: string; title: string; day: string; time: string; minutes: number; guests: string[]; weekly: boolean; meet: string };
type Saved = { made: Made[]; /** Quem mudou na chave "Toda a equipe vê". */ team: Record<string, boolean>; /** O que foi mudado no evento, ou na série inteira. */ edits: Record<string, Edit> };
type Edit = { title?: string; day?: string; time?: string; minutes?: number; guests?: string[]; gone?: boolean };
/** A reunião de um lead, que também está no Google. */
export type DemoMeeting = { id: string; title: string; day: string; time: string; minutes: number; guests: string[] };
type Rule = { id: string; title: string; time?: string; minutes?: number; /** Dias de duração do evento de dia inteiro. */ days?: number; on: (day: string) => boolean; repeats?: boolean; team?: boolean; meet?: string; guests?: Guest[] };

const KEY = "demo-crm-google-2-" + todayIso();
export const demoMeet = (id: string) => `https://meet.exemplo.test/${id}`;
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const at = (day: string, time: string, minutes = 0) => new Date(Date.parse(`${day}T${time}:00-03:00`) + minutes * 60_000).toISOString();
const inDays = (count: number) => (day: string) => day === addDays(todayIso(), count);

const RULES: Rule[] = [
  { id: "cafe-da-manha", title: "Café da manhã", time: "07:00", minutes: 30, on: () => true, repeats: true },
  { id: "almoco", title: "Almoço", time: "12:00", minutes: 60, on: () => true, repeats: true },
  { id: "jantar", title: "Jantar", time: "19:30", minutes: 60, on: () => true, repeats: true },
  { id: "cafe-com-visao", title: "Café com visão", time: "08:30", minutes: 45, on: (day) => weekday(day) === 1, repeats: true, team: true, meet: demoMeet("cafe-com-visao") },
  { id: "alinhamento-organico", title: "Alinhamento orgânico", time: "10:00", minutes: 60, on: (day) => weekday(day) === 2, repeats: true, team: true, meet: demoMeet("organico"), guests: [{ email: "bruna@exemplo.test", answer: "sim" }, { email: "leo@exemplo.test", answer: "espera" }] },
  { id: "alinhamento-trafego", title: "Alinhamento de tráfego", time: "15:00", minutes: 60, on: (day) => weekday(day) === 4, repeats: true, team: true, meet: demoMeet("trafego"), guests: [{ email: "bruna@exemplo.test", answer: "talvez" }] },
  { id: "parceiro", title: "Conversa com parceiro de exemplo", time: "16:30", minutes: 45, on: inDays(1), meet: demoMeet("parceiro"), guests: [{ email: "parceiro@exemplo.test", answer: "sim" }, { email: "contador@exemplo.test", answer: "nao" }] },
  { id: "folga", title: "Dia de planejamento (exemplo)", days: 1, on: inDays(3) },
  { id: "viagem", title: "Viagem fictícia", days: 3, on: inDays(8) },
];
const read = () => readDemo<Saved>(KEY, { made: [], team: {}, edits: {} });

function eventsBetween(first: string, last: string, meetings: DemoMeeting[]): AgendaEvent[] {
  const { made, team, edits } = read();
  const rules: Rule[] = [...RULES, ...[...made, ...meetings.map((item) => ({ ...item, weekly: false, meet: demoMeet(item.id) }))].map((item): Rule => ({ ...item, guests: item.guests.map((email) => ({ email, answer: "espera" })), repeats: item.weekly, on: (day) => (item.weekly ? day >= item.day && weekday(day) === weekday(item.day) : day === item.day) }))];
  const list: AgendaEvent[] = [];
  // Começa antes, para pegar o de vários dias que entra no período.
  for (let day = addDays(first, -7); day <= last; day = addDays(day, 1)) for (const rule of rules) if (rule.on(day)) {
    const id = rule.repeats ? `${rule.id}_${day}` : rule.id;
    const edit = { ...edits[rule.id], ...edits[id] };
    if (edit.gone) continue;
    const on = edit.day ?? day, time = edit.time ?? rule.time, invited = rule.guests ?? [];
    const event: AgendaEvent = { id, series: rule.repeats ? rule.id : undefined, uid: rule.id, title: edit.title ?? rule.title, from: at(on, time || "00:00"), to: time ? at(on, time, edit.minutes ?? rule.minutes) : at(addDays(on, rule.days!), "00:00"), allDay: !time, meet: rule.meet, link: `https://agenda.exemplo.test/${rule.id}`, guests: edit.guests?.map((email) => invited.find((guest) => guest.email === email) ?? { email, answer: "espera" }) ?? invited, team: team[rule.id] ?? rule.team ?? false, mine: true, editable: rule.id !== "parceiro" };
    if (daysOf(event).some((one) => one >= first && one <= last)) list.push(event);
  }
  return list;
}

/** Responde pelos endereços da agenda. Vazio quando o pedido não é dela. */
export function demoAgenda(pathname: string, params: URLSearchParams, post: boolean, body: Record<string, unknown>, meetings: DemoMeeting[]): Response | null {
  if (pathname === "/api/google/agenda" && !post) return Response.json({ ready: true, email: "voce@exemplo.test", connectedAt: at(todayIso(), "08:00"), syncedAt: new Date().toISOString(), count: 7, meetings: true } satisfies AgendaState);
  // Horas ocupadas de mentira. O Leo não conectou a agenda, para ver sem o aviso.
  if (pathname === "/api/google/agenda/ocupado") {
    const day = params.get("dia")!, connected = params.get("pessoa") !== "m3";
    const busy = connected ? eventsBetween(day, day, meetings).filter((event) => event.id !== params.get("exceto")).map(({ from, to }) => ({ from, to })) : [];
    return Response.json({ connected, busy } satisfies Busy);
  }
  if (pathname !== "/api/google/agenda/eventos") return null;
  if (!post) {
    const month = params.get("mes")!;
    return Response.json({ connected: true, events: eventsBetween(`${month}-01`, `${month}-31`, meetings) } satisfies AgendaAnswer);
  }
  const saved = read();
  if (body.action === "mudar" || body.action === "apagar") {
    const target = String(body.eventId), when = body.when as Pick<Edit, "day" | "time" | "minutes"> | undefined;
    const edit: Edit = body.action === "apagar" ? { gone: true } : { ...(body.title ? { title: String(body.title) } : {}), ...(when?.time ? when : when?.day ? { day: when.day } : {}), ...(body.guests ? { guests: body.guests as string[] } : {}) };
    writeDemo(KEY, { ...saved, edits: { ...saved.edits, [target]: { ...saved.edits[target], ...edit } }, team: typeof body.team === "boolean" ? { ...saved.team, [String(body.series ?? target)]: body.team } : saved.team });
    return Response.json({});
  }
  const id = `reuniao-${Date.now().toString(36)}`, meet = demoMeet(id);
  const made: Made = { id, title: String(body.title), day: String(body.day), time: String(body.time), minutes: Number(body.minutes), guests: body.guests as string[], weekly: body.weekly === true, meet };
  writeDemo(KEY, { ...saved, made: [...saved.made, made], team: { ...saved.team, [id]: body.team === true } });
  return Response.json({ meet });
}
/** A chave "Toda a equipe vê" da reunião de um lead. */
export function demoShare(id: string, on: boolean) { const saved = read(); writeDemo(KEY, { ...saved, team: { ...saved.team, [id]: on } }); }
/** O que outra pessoa da equipe vê: só os eventos de todos. */
export const demoTeamEvents = (answer: AgendaAnswer): AgendaAnswer => ({ ...answer, events: answer.events.filter((event) => event.team).map(forTeam) });
