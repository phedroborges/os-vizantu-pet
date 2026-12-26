// O horário de atendimento de um cliente: conferir o que chega da tela e escrever por extenso.
import type { OpeningHours } from "./analysis";

type Span = [open: number, close: number];
/** Na ordem em que a semana é lida, com a segunda primeiro. */
export const WEEK_DAYS = [
  { day: 1, name: "segunda" }, { day: 2, name: "terça" }, { day: 3, name: "quarta" }, { day: 4, name: "quinta" },
  { day: 5, name: "sexta" }, { day: 6, name: "sábado" }, { day: 0, name: "domingo" },
];
const MOST_DATES = 100;
const isDate = (key: string) => /^\d{4}-\d{2}-\d{2}$/.test(key) && new Date(`${key}T00:00:00Z`).toJSON()?.startsWith(key);
const isSpan = (value: unknown): value is Span => Array.isArray(value) && value.length === 2 && value.every(Number.isInteger) && value[0] >= 0 && value[0] < value[1] && value[1] <= 24 * 60;

/** O horário, se estiver inteiro e certo. Precisa abrir em pelo menos um dia da semana. */
export function checkHours(raw: unknown): OpeningHours | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const entries = Object.entries(raw);
  if (entries.length > MOST_DATES + 7 || !entries.every(([key, value]) => (/^[0-6]$/.test(key) || isDate(key)) && (value === null || isSpan(value)))) return null;
  const hours = Object.fromEntries(entries) as OpeningHours;
  return WEEK_DAYS.some(({ day }) => hours[day]) ? hours : null;
}

/** 450 → "7h30". */
const spoken = (minutes: number) => `${Math.floor(minutes / 60)}h${minutes % 60 ? String(minutes % 60).padStart(2, "0") : ""}`;
/** "segunda a sexta das 7h30 às 18h, sábado das 7h30 às 14h". */
export function describeHours(hours: OpeningHours): string {
  const groups: { names: string[]; text: string }[] = [];
  let before = "";
  for (const { day, name } of WEEK_DAYS) {
    const span = hours[day];
    const text = span ? `das ${spoken(span[0])} às ${spoken(span[1])}` : "";
    if (text && text === before) groups.at(-1)!.names.push(name);
    else if (text) groups.push({ names: [name], text });
    before = text;
  }
  return groups.map(({ names, text }) => `${names.length === 7 ? "todos os dias" : names.length > 2 ? `${names[0]} a ${names.at(-1)}` : names.join(" e ")} ${text}`).join(", ");
}

/** 450 ↔ "07:30", o formato do campo de hora. */
export const toClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const fromClock = (clock: string) => { const [hour, minute] = clock.split(":").map(Number); return hour * 60 + minute; };
