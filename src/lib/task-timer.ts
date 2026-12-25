import type { StatusHistoryEntry, Task, TaskStatus } from "./types";

// O tempo de criação de uma demanda: conta desde o play até sair de "Em
// criação". As pausas ficam guardadas na própria etapa do histórico de status,
// então o total (com pausas) e o trabalhado (sem elas) saem do mesmo lugar.

export type TimerAction = "comecar" | "pausar" | "retomar";
export type TimerState = "pronta" | "rodando" | "pausada";

const ms = (iso: string) => new Date(iso).getTime();
const openEntry = (history: StatusHistoryEntry[]) =>
  history.findLast((entry) => entry.status === "em_criacao" && !entry.exitedAt);

/** Fecha a etapa atual (e a pausa que estiver aberta nela) e abre a próxima. */
export function transitionStatusHistory(
  history: StatusHistoryEntry[],
  next: TaskStatus,
  at: string,
  assigneeId: string | null,
): StatusHistoryEntry[] {
  const copy = [...history];
  const open = copy.findIndex((entry) => !entry.exitedAt);
  if (open !== -1) {
    const { pauses, ...entry } = copy[open];
    copy[open] = {
      ...entry,
      ...(pauses ? { pauses: pauses.map((pause) => ({ ...pause, to: pause.to ?? at })) } : {}),
      exitedAt: at,
    };
  }
  copy.push({ status: next, enteredAt: at, exitedAt: null, assigneeId });
  return copy;
}

export function timerState(task: Pick<Task, "status" | "statusHistory">): TimerState | null {
  if (task.status === "pronto_para_criacao") return "pronta";
  if (task.status !== "em_criacao") return null;
  return openEntry(task.statusHistory)?.pauses?.some((pause) => !pause.to) ? "pausada" : "rodando";
}

/** Pausa ou retoma. Devolve o mesmo histórico quando não há o que mudar. */
export function pauseCreation(history: StatusHistoryEntry[], pause: boolean, at: string): StatusHistoryEntry[] {
  const entry = openEntry(history);
  if (!entry || !!entry.pauses?.some((item) => !item.to) === pause) return history;
  const pauses = pause
    ? [...(entry.pauses ?? []), { from: at, to: null }]
    : entry.pauses!.map((item) => (item.to ? item : { ...item, to: at }));
  return history.map((item) => (item === entry ? { ...item, pauses } : item));
}

/** Soma todas as passagens por "Em criação": a que voltou para refazer também conta. */
export function creationTime(history: StatusHistoryEntry[], now: number) {
  let total = 0;
  let paused = 0;
  for (const entry of history) {
    if (entry.status !== "em_criacao") continue;
    const start = ms(entry.enteredAt);
    const end = entry.exitedAt ? ms(entry.exitedAt) : now;
    total += Math.max(0, end - start);
    for (const pause of entry.pauses ?? [])
      paused += Math.max(0, Math.min(pause.to ? ms(pause.to) : end, end) - Math.max(ms(pause.from), start));
  }
  return { total, paused, worked: Math.max(0, total - paused) };
}

/** 04:09, 1:04:09 e, passando de um dia, 2d 3h. */
export function clock(value: number): string {
  const seconds = Math.floor(value / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  const rest = `${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`;
  return hours ? `${hours}:${rest}` : rest;
}

/** Para a lista e os cartões, onde os segundos só cabem na primeira hora: 04:09, 8h 27, 2d 3h. */
export function shortClock(value: number): string {
  const hours = Math.floor(value / 3600000);
  if (!hours || hours >= 24) return clock(value);
  return `${hours}h ${String(Math.floor((value % 3600000) / 60000)).padStart(2, "0")}`;
}

/** A demanda depois do play, da pausa ou da volta, antes de o servidor responder. */
export function afterAction<T extends Pick<Task, "status" | "statusHistory" | "assigneeId">>(task: T, action: TimerAction, at: string): T {
  if (action === "comecar")
    return { ...task, status: "em_criacao", statusHistory: transitionStatusHistory(task.statusHistory, "em_criacao", at, task.assigneeId ?? null) };
  return { ...task, statusHistory: pauseCreation(task.statusHistory, action === "pausar", at) };
}

/** O que a rota da tarefa recebe em cada ação. */
export const actionPayload = (action: TimerAction) => (action === "comecar" ? { status: "em_criacao" as const } : { timer: action });
