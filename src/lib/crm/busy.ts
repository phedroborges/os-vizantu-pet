import { formatTime } from "@/lib/dates";
import { addDays } from "@/lib/plan-schedule";
import { openActivities } from "./figures";
import type { ActivityKind, CrmDeal } from "./types";

// As horas ocupadas de quem vai atender, para não marcar um passo em cima de outro
// compromisso. Do Google só chegam começo e fim.

export type Span = { from: string; to: string };
export type Busy = { connected: boolean; busy: Span[]; /** Falta a permissão de ver as horas ocupadas. */ reconnect?: boolean; /** O Google não respondeu. */ failed?: boolean };

const at = (day: string, time: string) => Date.parse(`${day}T${time.slice(0, 5)}:00-03:00`);
const span = (from: number, to: number): Span => ({ from: new Date(from).toISOString(), to: new Date(to).toISOString() });
export const dayRange = (day: string) => span(at(day, "00:00"), at(addDays(day, 1), "00:00"));
/** Quanto o passo dura, aqui e na agenda do Google. */
export const stepMinutes = (kind: ActivityKind, minutes?: number | null) => (kind === "reuniao" ? minutes || 60 : 30);
const stepSpan = (day: string, time: string, kind: ActivityKind, minutes?: number | null) => span(at(day, time), at(day, time) + stepMinutes(kind, minutes) * 60_000);

export type Person = { id: string; /** Quem está usando: fica com os leads sem responsável. */ me: string };
/** O que já está tomado no dia: o Google e os outros passos da mesma pessoa, sem repetir hora. */
export function takenOn(day: string, busy: Span[], deals: CrmDeal[], { id, me }: Person, exceptStep?: string): Span[] {
  const steps = deals.filter((deal) => (deal.ownerId ?? me) === id).flatMap(openActivities)
    .flatMap((step) => (step.dueOn === day && step.dueTime && step.id !== exceptStep ? [stepSpan(day, step.dueTime, step.kind, step.minutes)] : []));
  const { from, to } = dayRange(day);
  const joined: Span[] = [];
  for (const item of [...busy, ...steps].sort((a, b) => a.from.localeCompare(b.from))) {
    const next = { from: item.from < from ? from : item.from, to: item.to > to ? to : item.to };
    const last = joined.at(-1);
    if (next.from >= next.to) continue;
    if (last && next.from <= last.to) last.to = last.to > next.to ? last.to : next.to;
    else joined.push(next);
  }
  return joined;
}

const wholeDay = (day: string, item: Span) => { const { from, to } = dayRange(day); return item.from === from && item.to === to; };
const hours = (item: Span) => `${formatTime(item.from)} às ${formatTime(item.to)}`;
export const takenText = (day: string, taken: Span[]) => taken.map((item) => (wholeDay(day, item) ? "o dia todo" : hours(item))).join(", ");
/** O aviso de quando a hora escolhida cai em cima. Encostar não é bater. */
export function clashText(day: string, time: string, kind: ActivityKind, taken: Span[], /** Vazio quando é a própria pessoa. */ name = "", minutes?: number | null): string {
  if (!time) return "";
  const step = stepSpan(day, time, kind, minutes);
  const hits = taken.filter((item) => step.from < item.to && step.to > item.from);
  if (!hits.length) return "";
  return `${name || "Você"} já tem compromisso ${hits.map((item) => (wholeDay(day, item) ? "o dia todo" : `das ${hours(item)}`)).join(" e ")}.`;
}
