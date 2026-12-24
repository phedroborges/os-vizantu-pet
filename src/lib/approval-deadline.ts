// O prazo de aprovação como o cliente entende: um dia no calendário, não uma
// quantidade de dias. A conta é a mesma dos avisos do WhatsApp, para o portal
// nunca mostrar uma data diferente da que a mensagem falou.

import { isoDateInSaoPaulo } from "./dates";
import { startDeadlineClockByStage, type SentNotice } from "./whatsapp/messages";

const DAY = 86_400_000;

/** Desde quando o conteúdo está esperando resposta na etapa em que está. */
export function waitingSince(row: { status: string; statusHistory?: { status: string; enteredAt: string }[] | null; updatedAt: string }): number {
  const entered = (row.statusHistory ?? []).filter((entry) => entry.status === row.status).map((entry) => new Date(entry.enteredAt).getTime()).filter(Number.isFinite);
  return entered.length ? Math.max(...entered) : new Date(row.updatedAt).getTime();
}

/** Fim do prazo de cada conteúdo. Quem ainda não foi avisado fica de fora:
 * para ele o prazo não começou. */
export function approvalDeadlines(waiting: { id: string; since: number; stage: "text" | "creative" }[], notices: SentNotice[], deadlineDays: number): Map<string, string> {
  return new Map(startDeadlineClockByStage(waiting, notices).notified.map((item) => [item.id, new Date(item.since + deadlineDays * DAY).toISOString()]));
}

export type DeadlineNotice = { title: string; count: string; detail: string; tone: "calm" | "soon" | "late" };

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** O recado do topo do portal. Vale o prazo que vence primeiro. */
export function deadlineNotice(input: { deadlines: (string | null | undefined)[]; deadlineDays: number; autoRelease: boolean; now?: number }): DeadlineNotice | null {
  if (!input.deadlines.length) return null;
  const dates = input.deadlines.filter((value): value is string => Boolean(value)).map((value) => isoDateInSaoPaulo(new Date(value))).sort();
  if (!dates.length) return { title: `Você tem ${plural(input.deadlineDays, "dia", "dias")} para responder`, count: "", detail: "A data certa aparece aqui assim que o aviso sair no seu WhatsApp.", tone: "calm" };
  const noon = (iso: string) => new Date(`${iso}T12:00:00Z`);
  const left = Math.round((noon(dates[0]).getTime() - noon(isoDateInSaoPaulo(input.now ?? Date.now())).getTime()) / DAY);
  const day = noon(dates[0]).toLocaleDateString("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" });
  const weekday = noon(dates[0]).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" }).replace("-feira", "");
  const first = dates.filter((date) => date === dates[0]).length;
  const scope = first < input.deadlines.length ? `${first} de ${input.deadlines.length} conteúdos ${first === 1 ? "vence" : "vencem"} nesse dia. ` : "";
  if (left < 0) return { title: `O prazo terminou ${weekday}, ${day}`, count: `Há ${plural(-left, "dia", "dias")}`, detail: input.autoRelease ? "O que está sem resposta pode ser liberado a qualquer momento. Ainda dá tempo de responder." : "Ainda dá tempo de responder.", tone: "late" };
  return {
    title: `Você tem até ${left === 0 ? "hoje" : left === 1 ? "amanhã" : weekday}, ${day}`,
    count: left === 0 ? "Último dia" : left === 1 ? "Falta 1 dia" : `Faltam ${left} dias`,
    detail: scope + (input.autoRelease ? "Depois disso, o que estiver sem resposta é liberado automaticamente." : "Responda até lá para a equipe seguir com a produção."),
    tone: left <= 2 ? "soon" : "calm",
  };
}
