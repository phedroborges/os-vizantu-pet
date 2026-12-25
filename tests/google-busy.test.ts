import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { clashText, dayRange, takenOn, takenText } from "@/lib/crm/busy";
import type { ActivityKind, CrmDeal } from "@/lib/crm/types";

// As horas ocupadas: o que vem do Google, quem pode ver e quando bate.
const DAY = "2026-12-28";
const at = (time: string, day = DAY) => new Date(`${day}T${time}:00-03:00`).toISOString();
const span = (from: string, to: string) => ({ from: at(from), to: at(to) });
const ME = "11111111-1111-4111-8111-111111111111", OTHER = "21111111-1111-4111-8111-111111111111", NOBODY = "31111111-1111-4111-8111-111111111111";

let role = "dono", inCrm = true, allowed = true;
vi.mock("@/lib/authz", () => ({ requireUser: async () => (inCrm ? { id: ME, role } : NextResponse.json({}, { status: 403 })), isResponse: (value: unknown) => value instanceof NextResponse }));
vi.mock("@/lib/crypto-secrets", () => ({ decryptSecret: (value: string) => value, encryptSecret: (value: string) => value }));
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({ from: () => ({ select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: async () => ({ data: id === NOBODY ? null : { member_id: id, refresh_token: "permissao", events: {}, reads_events: allowed }, error: null }) }) }) }) }) }));

const meeting = (from: string, to: string, more = {}) => ({ id: `e${from}`, start: { dateTime: `${DAY}T${from}:00-03:00` }, end: { dateTime: `${DAY}T${to}:00-03:00` }, ...more });
let google: () => Response = () => new Response(null, { status: 500 });
let token: () => Response = () => Response.json({ access_token: "passe", expires_in: 3600 });
const asked = vi.fn();
beforeEach(() => {
  role = "dono"; inCrm = true; allowed = true; asked.mockClear();
  token = () => Response.json({ access_token: "passe", expires_in: 3600 });
  google = () => Response.json({ items: [meeting("14:00", "15:00")] });
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "id"); vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "segredo");
  vi.stubGlobal("fetch", async (url: string) => { if (url.includes("oauth2")) return token(); asked(url); return google(); });
});
const busyTimes = async (id = ME, except = "") => (await import("@/lib/google/events")).busyTimes(id, DAY, except);

it("pede só as horas ocupadas do dia de Brasília", async () => {
  expect(await busyTimes()).toEqual({ connected: true, busy: [span("14:00", "15:00")] });
  const url = new URL(asked.mock.calls[0][0]);
  expect([url.pathname, url.searchParams.get("timeMin"), url.searchParams.get("timeMax")]).toEqual(["/calendar/v3/calendars/primary/events", "2026-12-28T03:00:00.000Z", "2026-12-29T03:00:00.000Z"]);
  // A reunião que está sendo mudada não bate com ela mesma.
  expect((await busyTimes(ME, "e14:00")).busy).toEqual([]);
});
it("livre, cancelado e recusado não ocupam; o dia inteiro ocupa", async () => {
  google = () => Response.json({ items: [meeting("08:00", "09:00", { transparency: "transparent" }), meeting("09:00", "10:00", { status: "cancelled" }), meeting("10:00", "11:00", { attendees: [{ self: true, responseStatus: "declined" }] }), { id: "dia", start: { date: DAY }, end: { date: "2026-12-29" } }] });
  expect((await busyTimes()).busy).toEqual([dayRange(DAY)]);
});
it("sem conexão não chama o Google", async () => {
  expect(await busyTimes(NOBODY)).toEqual({ connected: false, busy: [] });
  expect(asked).not.toHaveBeenCalled();
});
it("sem a permissão nova, ou com a conexão caída, pede para conectar de novo", async () => {
  allowed = false;
  expect(await busyTimes()).toEqual({ connected: true, busy: [], reconnect: true });
  expect(asked).not.toHaveBeenCalled();
  allowed = true;
  token = () => Response.json({ error: "invalid_grant" }, { status: 400 });
  expect(await busyTimes()).toEqual({ connected: true, busy: [], reconnect: true });
});
it("falha do Google não vira erro nem pedido de conexão", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const failed = { connected: true, busy: [], failed: true };
  for (const answer of [
    () => new Response(null, { status: 503 }),
    () => Response.json({ error: { errors: [{ reason: "rateLimitExceeded" }] } }, { status: 403 }),
    () => { throw new Error("tempo"); },
  ]) { google = answer; expect(await busyTimes()).toEqual(failed); }
  token = () => new Response(null, { status: 500 });
  expect(await busyTimes()).toEqual(failed);
});

const get = async (query: string) => (await import("@/app/api/google/agenda/ocupado/route")).GET(new NextRequest(`https://sistema.exemplo/api/google/agenda/ocupado?${query}`));
it("o dono vê as horas de todos; os outros, só as suas", async () => {
  expect(await (await get(`dia=${DAY}&pessoa=${OTHER}`)).json()).toMatchObject({ connected: true, busy: [span("14:00", "15:00")] });
  role = "gestor";
  expect((await get(`dia=${DAY}&pessoa=${ME}`)).status).toBe(200);
  asked.mockClear();
  expect((await get(`dia=${DAY}&pessoa=${OTHER}`)).status).toBe(403);
  // Quem não vê o CRM não entra nem para ver a própria.
  inCrm = false;
  expect((await get(`dia=${DAY}&pessoa=${ME}`)).status).toBe(403);
  expect(asked).not.toHaveBeenCalled();
});
it("confere o dia e a pessoa", async () => {
  for (const query of ["", `dia=${DAY}`, `pessoa=${ME}`, `dia=2026-02-31&pessoa=${ME}`, `dia=28/12/2026&pessoa=${ME}`, `dia=${DAY}&pessoa=eu`]) expect((await get(query)).status, query).toBe(400);
  expect(asked).not.toHaveBeenCalled();
});

const clash = (time: string, kind: ActivityKind, taken = [span("14:00", "15:00")], name = "") => clashText(DAY, time, kind, taken, name);
it("avisa quando bate; encostar não é bater", () => {
  expect(clash("14:30", "ligacao")).toBe("Você já tem compromisso das 14:00 às 15:00.");
  expect(clash("14:30", "ligacao", undefined, "Ana")).toBe("Ana já tem compromisso das 14:00 às 15:00.");
  // A reunião dura uma hora; o resto, meia.
  expect(clash("13:30", "reuniao")).toContain("14:00");
  expect(clash("13:30", "ligacao")).toBe("");
  expect(clash("13:00", "reuniao")).toBe("");
  expect(clash("15:00", "reuniao")).toBe("");
  expect(clash("", "reuniao")).toBe("");
  expect(clash("14:00", "reuniao", [span("14:00", "14:15"), span("14:30", "15:00")])).toBe("Você já tem compromisso das 14:00 às 14:15 e das 14:30 às 15:00.");
});
it("dia inteiro ocupado, mesmo vindo de um compromisso de vários dias", () => {
  const taken = takenOn(DAY, [{ from: at("00:00", "2026-12-27"), to: at("00:00", "2026-12-30") }], [], { id: ME, me: ME });
  expect(taken).toEqual([dayRange(DAY)]);
  expect(takenText(DAY, taken)).toBe("o dia todo");
  expect(clash("09:00", "ligacao", taken)).toBe("Você já tem compromisso o dia todo.");
});
it("soma os outros passos da mesma pessoa, menos o que está sendo mudado", () => {
  const step = (id: string, dueTime: string | null, more = {}) => ({ id, dealId: "d", kind: "reuniao", title: "Reunião", dueOn: DAY, dueTime, doneAt: null, ...more });
  const deals = [
    { ownerId: ME, activities: [step("a", "09:00"), step("b", "11:00"), step("feito", "16:00", { doneAt: DAY }), step("sem-hora", null), step("outro-dia", "17:00", { dueOn: "2026-12-29" })] },
    { ownerId: null, activities: [step("c", "10:00", { kind: "ligacao" })] },
    { ownerId: OTHER, activities: [step("d", "18:00")] },
  ] as unknown as CrmDeal[];
  // 09:00 às 10:00 e 10:00 às 10:30 viram uma faixa só; o do Google que repete também.
  expect(takenText(DAY, takenOn(DAY, [span("11:00", "12:00")], deals, { id: ME, me: ME }))).toBe("09:00 às 10:30, 11:00 às 12:00");
  expect(takenText(DAY, takenOn(DAY, [], deals, { id: ME, me: ME }, "b"))).toBe("09:00 às 10:30");
  expect(takenText(DAY, takenOn(DAY, [], deals, { id: OTHER, me: ME }))).toBe("18:00 às 19:00");
});
