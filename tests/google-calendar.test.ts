import { beforeEach, expect, it, vi } from "vitest";
import { calendarEvents } from "@/lib/crm/calendar";
import { visibleCrm } from "@/lib/crm/visible";
import type { CrmData, CrmDeal } from "@/lib/crm/types";
import { sendChanges } from "@/lib/google/calendar";

const id = (n: number) => `${n}1111111-1111-4111-8111-111111111111`;
const deal = (n: number, ownerId: string | null, more: Partial<CrmDeal> = {}) => ({ id: id(n), contactId: `c${n}`, ownerId, status: "aberto", contact: { name: `Lead ${n}`, business: null, phone: null }, monthCents: 0, onceCents: 0, expectedOn: null, chat: null, activities: [], ...more }) as unknown as CrmDeal;
const step = (n: number, more = {}) => ({ id: id(n), dealId: id(1), kind: "reuniao" as const, title: "Reunião", dueOn: "2026-12-28", dueTime: "14:30", doneAt: null, ...more });
const build = (data: Partial<CrmData>, role: "dono" | "gestor" = "gestor") => calendarEvents(visibleCrm({ stages: [], tags: [], unread: 0, settings: { lostReasons: [], goalCents: 0, defaultOwnerId: null }, deals: [], scheduled: [], ...data }, { id: "eu", role }), "eu", new Map([["outra", "Bia"]]), "https://sistema.exemplo");

it("leva o horário de Brasília, o dia inteiro e o link do lead", () => {
  const [meeting, day] = build({ deals: [deal(1, "eu", { activities: [step(2), step(3, { dueTime: null, kind: "ligacao", dueOn: "2026-12-31" }), step(4, { doneAt: "2026-12-20" })] })] });
  expect(meeting).toMatchObject({ summary: "Reunião · Lead 1", start: { dateTime: "2026-12-28T17:30:00.000Z" }, end: { dateTime: "2026-12-28T18:30:00.000Z" } });
  expect(meeting.description).toContain(`https://sistema.exemplo/crm?lead=${id(1)}`);
  expect(day).toMatchObject({ start: { date: "2026-12-31" }, end: { date: "2027-01-01" }, reminders: { overrides: [] } });
  // O Google só aceita estas letras no código.
  expect(meeting.id).toMatch(/^[a-v0-9]{5,}$/);
});
it("cada um recebe o que é dele; o dono recebe tudo, com o nome de quem atende", () => {
  const data = { deals: [deal(1, "eu", { expectedOn: "2026-12-30", monthCents: 199000 }), deal(2, "outra", { expectedOn: "2026-12-30" }), deal(3, null, { expectedOn: "2026-12-30" })] };
  expect(build(data).map((event) => event.summary)).toEqual(["Venda prevista · Lead 1"]);
  expect(build(data, "dono").map((event) => event.summary)).toEqual(["Venda prevista · Lead 1", "Venda prevista · Lead 2 (Bia)", "Venda prevista · Lead 3"]);
  expect(build(data)[0].description).toMatch(/1\.990,00 por mês/);
  expect(build(data)[0].id).toMatch(/^[a-v0-9]{5,}$/);
});
it("o que é de outra pessoa não ocupa nem apita na agenda do dono", () => {
  const steps = { activities: [step(2)] };
  const [mine, hers] = build({ deals: [deal(1, "eu", steps), deal(2, "outra", steps)] }, "dono");
  expect([mine.transparency, mine.reminders.overrides.length]).toEqual(["opaque", 1]);
  expect([hers.transparency, hers.reminders.overrides.length]).toEqual(["transparent", 0]);
});
it("mensagem agendada entra; a que falhou e a de outra pessoa, não", () => {
  const message = (n: number, chatId: string, state = "agendada") => ({ id: id(n), chatId, text: "Oi", sendAt: "2026-12-28T12:00:00Z", state, memberId: "outra" }) as unknown as CrmData["scheduled"][number];
  const data = { deals: [deal(1, "eu", { chat: { id: "c1" } as CrmDeal["chat"] }), deal(2, "outra", { chat: { id: "c2" } as CrmDeal["chat"] })], scheduled: [message(5, "c1"), message(6, "c1", "falhou"), message(7, "c2"), message(8, "c9")] };
  expect(build(data).map((event) => event.id)).toEqual([id(5).replaceAll("-", "")]);
});

let calls: string[] = [];
let answers: Record<string, number> = {};
beforeEach(() => {
  calls = []; answers = {};
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const key = `${init.method} ${new URL(url).pathname.split("/events")[1]}`;
    calls.push(key);
    return new Response(null, { status: answers[key] ?? 200 });
  });
});
const events = build({ deals: [deal(1, "eu", { activities: [step(2)] })] });
const code = events[0].id;
it("manda uma vez, muda só o que mudou e tira o que saiu", async () => {
  const first = await sendChanges("passe", "agenda", {}, events);
  expect(calls).toEqual(["POST "]);
  calls = [];
  expect(await sendChanges("passe", "agenda", first.sent, events)).toEqual({ sent: first.sent, problem: null, done: true });
  expect(calls).toEqual([]);
  await sendChanges("passe", "agenda", first.sent, [{ ...events[0], summary: "Outro" }]);
  expect(calls).toEqual([`PUT /${code}`]);
  calls = [];
  expect((await sendChanges("passe", "agenda", first.sent, [])).sent).toEqual({});
  expect(calls).toEqual([`DELETE /${code}`]);
});
it("compromisso que voltou reaproveita o código, e o apagado lá é refeito", async () => {
  answers = { "POST ": 409 };
  expect((await sendChanges("passe", "agenda", {}, events)).sent[code]).toBeTruthy();
  expect(calls).toEqual(["POST ", `PUT /${code}`]);
  calls = []; answers = { [`PUT /${code}`]: 404 };
  expect((await sendChanges("passe", "agenda", { [code]: "velha" }, events)).problem).toBeNull();
  expect(calls).toEqual([`PUT /${code}`, "POST "]);
});
it("agenda apagada no Google vira aviso; falha passageira tenta depois", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  answers = { "POST ": 404, "GET undefined": 404 };
  expect((await sendChanges("passe", "agenda", {}, events)).problem).toContain("apagada no Google");
  answers = { "POST ": 503 };
  expect(await sendChanges("passe", "agenda", {}, events)).toEqual({ sent: {}, problem: null, done: false });
});
it("para no meio sem esquecer o que já foi, e um recusado não trava os outros", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const three = [2, 3, 4].map((n) => ({ ...events[0], id: `a${n}000` }));
  let turn = 0;
  vi.stubGlobal("fetch", async () => { if (++turn === 2) throw new Error("tempo"); return new Response(null, { status: 200 }); });
  const cut = await sendChanges("passe", "agenda", {}, three);
  expect([Object.keys(cut.sent), cut.done]).toEqual([["a2000"], false]);
  turn = 0;
  vi.stubGlobal("fetch", async () => new Response(null, { status: ++turn === 1 ? 400 : 200 }));
  const skipped = await sendChanges("passe", "agenda", { velho: "x" }, three);
  expect([Object.keys(skipped.sent), skipped.done]).toEqual([["a3000", "a4000"], false]);
});
it("recusa com a agenda de pé não vira agenda apagada", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  answers = { "POST ": 403 };
  expect((await sendChanges("passe", "agenda", {}, events)).problem).toBeNull();
});
