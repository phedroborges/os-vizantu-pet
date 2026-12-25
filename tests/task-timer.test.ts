import { expect, test } from "vitest";
import { afterAction, clock, creationTime, pauseCreation, shortClock, timerState, transitionStatusHistory } from "@/lib/task-timer";
import type { StatusHistoryEntry, Task } from "@/lib/types";

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 25, 12, minutes)).toISOString();
const ms = (minutes: number) => new Date(at(minutes)).getTime();
const min = 60_000;
const ready = {
  status: "pronto_para_criacao",
  assigneeId: "m1",
  statusHistory: [{ status: "pronto_para_criacao", enteredAt: at(0), exitedAt: null }],
} as unknown as Task;

test("o play começa a contar; a pausa para o trabalhado, mas não o total", () => {
  expect(timerState(ready)).toBe("pronta");
  let task = afterAction(ready, "comecar", at(10));
  expect(timerState(task)).toBe("rodando");
  expect(task.statusHistory[0].exitedAt).toBe(at(10));
  task = afterAction(task, "pausar", at(30));
  expect(timerState(task)).toBe("pausada");
  expect(creationTime(task.statusHistory, ms(45))).toEqual({ total: 35 * min, paused: 15 * min, worked: 20 * min });
  task = afterAction(task, "retomar", at(50));
  expect(timerState(task)).toBe("rodando");
  expect(creationTime(task.statusHistory, ms(60))).toEqual({ total: 50 * min, paused: 20 * min, worked: 30 * min });
});

test("sair pausada fecha a pausa junto e congela os dois tempos", () => {
  const paused = afterAction(afterAction(ready, "comecar", at(0)), "pausar", at(20));
  const history = transitionStatusHistory(paused.statusHistory, "revisao", at(30), "m1");
  expect(history[1]).toMatchObject({ exitedAt: at(30), pauses: [{ from: at(20), to: at(30) }] });
  expect(creationTime(history, ms(500))).toEqual({ total: 30 * min, paused: 10 * min, worked: 20 * min });
  expect(timerState({ status: "revisao", statusHistory: history })).toBeNull();
});

test("voltar para criação soma com o que já tinha sido trabalhado", () => {
  let history = afterAction(ready, "comecar", at(0)).statusHistory;
  history = transitionStatusHistory(history, "revisao", at(10), null);
  history = transitionStatusHistory(history, "em_criacao", at(40), null);
  expect(creationTime(history, ms(45)).worked).toBe(15 * min);
});

test("pausa aberta quando o sistema antigo mudou o status para de contar na saída", () => {
  // O sistema antigo fecha a etapa sem conhecer as pausas.
  const history: StatusHistoryEntry[] = [
    { status: "em_criacao", enteredAt: at(0), exitedAt: at(30), pauses: [{ from: at(20), to: null }] },
    { status: "revisao", enteredAt: at(30), exitedAt: null },
  ];
  expect(creationTime(history, ms(500))).toEqual({ total: 30 * min, paused: 10 * min, worked: 20 * min });
});

test("clique repetido não duplica pausa, e fora de criação não há o que pausar", () => {
  const paused = afterAction(afterAction(ready, "comecar", at(0)), "pausar", at(5)).statusHistory;
  expect(pauseCreation(paused, true, at(6))).toBe(paused);
  expect(pauseCreation(ready.statusHistory, true, at(6))).toBe(ready.statusHistory);
});

test("relógio", () => {
  expect(clock(4 * min + 9000)).toBe("04:09");
  expect(clock(64 * min + 9000)).toBe("1:04:09");
  expect(clock(51 * 60 * min)).toBe("2d 3h");
  expect(shortClock(4 * min + 9000)).toBe("04:09");
  expect(shortClock(507 * min)).toBe("8h 27");
  expect(shortClock(51 * 60 * min)).toBe("2d 3h");
});
