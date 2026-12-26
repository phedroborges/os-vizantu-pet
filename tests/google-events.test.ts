import { beforeEach, expect, it, vi } from "vitest";
import { addTag, daysOf, dropTag, hasTag, readEvent, readGuests } from "@/lib/crm/agenda";

// Os eventos do Google na Agenda: o que cada um vê, a etiqueta da equipe e a reunião
// com link e convite.
const OWNER = "11111111-1111-4111-8111-111111111111", BIA = "21111111-1111-4111-8111-111111111111";
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
const saved = vi.fn();
vi.mock("@/lib/crypto-secrets", () => ({ decryptSecret: (value: string) => value, encryptSecret: (value: string) => value }));
vi.mock("@/lib/crm/storage", () => ({ CrmInputError: class extends Error {}, loadCrm: async () => ({}), mutateCrm: saved }));
// Um banco de mentira que entende só os filtros usados aqui.
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({ from: (name: string) => {
  let rows = tables[name] ?? [], patch: Row | null = null;
  const query = {
    select: () => query, update: (value: Row) => { patch = value; return query; },
    eq: (key: string, value: unknown) => { rows = rows.filter((row) => row[key] === value); return query; },
    in: (key: string, list: unknown[]) => { rows = rows.filter((row) => list.includes(row[key])); return query; }, gte: (key: string, value: string) => { rows = rows.filter((row) => String(row[key]) >= value); return query; },
    is: () => query, not: () => query, maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (done: (value: unknown) => void) => { if (patch) rows.forEach((row) => Object.assign(row, patch)); done({ data: rows, error: null }); },
  };
  return query;
} }) }));

let store: Record<string, Row> = {};
const sent: { method: string; url: URL; body: Row }[] = [];
const event = (id: string, time: string, more: Row = {}) => ({ id, iCalUID: `${id}@google.com`, summary: id, start: { dateTime: `2026-12-29T${time}:00-03:00` }, end: { dateTime: `2026-12-29T${time.slice(0, 2)}:45:00-03:00` }, ...more });
beforeEach(() => {
  vi.resetModules(); (globalThis as { teamEvents?: unknown }).teamEvents = undefined; (globalThis as { calendarPasses?: unknown }).calendarPasses = undefined;
  sent.length = 0; saved.mockReset().mockResolvedValue({}); store = {};
  tables = { google_calendars: [{ member_id: OWNER, refresh_token: OWNER, reads_events: true, member: { role: "dono", active: true } }], crm_activities: [], members: [{ id: BIA, email: "Bia@exemplo.test" }], crm_deals: [{ id: "d1", owner_id: OWNER, contact_id: "c1", contact: { name: "Sofia", business: "Creche Feliz", email: null } }], crm_contacts: [{ id: "c1", email: null }] };
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "id"); vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "segredo");
  vi.stubGlobal("fetch", async (address: string, init: RequestInit = {}) => {
    const url = new URL(address);
    if (url.host.startsWith("oauth2")) return Response.json({ access_token: "passe", expires_in: 3600 });
    const id = decodeURIComponent(url.pathname.split("/events/")[1] ?? ""), method = init.method ?? "GET", body = JSON.parse(String(init.body ?? "{}"));
    if (method !== "GET") sent.push({ method, url, body });
    if (method === "GET" && !id) return Response.json({ items: Object.values(store) });
    if (method === "POST") { store.novo = { id: "novo", hangoutLink: "https://meet.google.com/abc", ...body }; return Response.json(store.novo); }
    if (!store[id]) return new Response(null, { status: 404 });
    if (method === "PATCH") Object.assign(store[id], body);
    if (method === "DELETE") { delete store[id]; return new Response(null, { status: 204 }); }
    return Response.json(store[id]);
  });
});
const events = () => import("@/lib/google/events");
const meeting = () => import("@/lib/crm/meeting");

it("a etiqueta vale no título ou na descrição, e some do nome", () => {
  expect([hasTag({ summary: "Café #Vizantu" }), hasTag({ description: "<b>#vizantu</b>" }), hasTag({ summary: "Vizantu | Alinhamento" }), hasTag({ summary: "#vizantupet" })]).toEqual([true, true, false, false]);
  expect([dropTag("Café #vizantu com visão"), dropTag(addTag("Pauta")), dropTag(addTag())]).toEqual(["Café com visão", "Pauta", ""]);
});
it("o de vários dias aparece em cada dia; recusado e aniversário não aparecem", () => {
  const trip = readEvent({ id: "v", start: { date: "2026-12-30" }, end: { date: "2027-01-02" } })!;
  expect([trip.title, daysOf(trip)]).toEqual(["Sem título", ["2026-12-30", "2026-12-31", "2027-01-01"]]);
  // 23h de Brasília já é outro dia em Londres.
  expect(daysOf(readEvent({ id: "n", start: { dateTime: "2026-12-30T02:00:00Z" }, end: { dateTime: "2026-12-30T03:30:00Z" } })!)).toEqual(["2026-12-29"]);
  expect(readEvent({ ...event("a", "09:00"), attendees: [{ self: true, responseStatus: "declined" }] })).toBeNull();
  expect(readEvent({ ...event("a", "09:00"), eventType: "birthday" })).toBeNull();
});
it("lê os e-mails escritos de qualquer jeito", () => {
  expect(readGuests("Ana@x.com, bia@x.com;\nana@x.com")).toEqual({ guests: ["ana@x.com", "bia@x.com"], wrong: undefined });
  expect(readGuests("ana@").wrong).toBe("ana@");
});
it("a equipe só vê o marcado, sem convidados nem link do Google; o dono vê tudo", async () => {
  store = { barbeiro: event("barbeiro", "09:00"), cafe: event("cafe", "10:00", { description: "#vizantu", htmlLink: "https://google", hangoutLink: "https://meet", attendees: [{ email: "cliente@x.com" }] }) };
  const { agendaOf } = await events();
  expect(await agendaOf(OWNER, "2026-12")).toMatchObject({ connected: true, events: [{ id: "barbeiro", mine: true, team: false }, { id: "cafe", team: true, guests: [{ email: "cliente@x.com" }] }] });
  const team = await agendaOf(BIA, "2026-12");
  expect(team.connected).toBe(false);
  expect(team.events).toEqual([expect.objectContaining({ id: "cafe", meet: "https://meet", guests: [], mine: false })]);
  expect(JSON.stringify(team)).not.toMatch(/barbeiro|cliente@x|https:\/\/google/);
});
it("marcar para a equipe vale também para a vez que mudou de hora, e desmarcar limpa", async () => {
  store = { serie: event("serie", "10:00"), serie_2: event("serie_2", "11:00", { recurringEventId: "serie", description: "Pauta" }), outro: event("outro", "12:00") };
  const { shareWithTeam } = await events();
  await shareWithTeam(OWNER, "serie", true);
  expect([store.serie, store.serie_2, store.outro].map(hasTag)).toEqual([true, true, false]);
  await shareWithTeam(OWNER, "serie", false);
  expect([store.serie_2.description, hasTag(store.serie)]).toEqual(["Pauta", false]);
  expect(sent.every(({ url }) => url.searchParams.get("sendUpdates") === "none")).toBe(true);
});
it("mudar um evento só manda o que mudou, e a etiqueta no nome não se perde", async () => {
  const guests = [{ email: "ana@x.com", responseStatus: "accepted" }, { email: "socio@x.com" }];
  store = { cafe: event("cafe", "09:00", { summary: "Café #vizantu", attendees: guests }) };
  const { changeEvent } = await events();
  await changeEvent(OWNER, "cafe", { title: "Café", when: { day: "2026-12-29", time: "09:00", minutes: 45 }, guests: { now: ["ana@x.com"], before: ["ana@x.com"] } });
  expect(sent).toEqual([]);
  await changeEvent(OWNER, "cafe", { title: "Café com visão", guests: { now: ["bia@x.com"], before: ["ana@x.com"] } });
  expect(sent[0].body).toEqual({ summary: "Café com visão", description: "#vizantu", attendees: [{ email: "socio@x.com" }, { email: "bia@x.com" }] });
  expect(await changeEvent(OWNER, "sumiu", { title: "x" })).toBeNull();
});
it("todas as vezes: troca a hora e guarda o dia em que a série começou; o de dia inteiro guarda a duração", async () => {
  store = { serie: event("serie", "10:00"), viagem: { id: "viagem", start: { date: "2026-12-30" }, end: { date: "2027-01-02" } } };
  const { changeEvent } = await events();
  await changeEvent(OWNER, "serie", { when: { time: "14:00", minutes: 30 } });
  expect(sent[0].body).toMatchObject({ start: { dateTime: "2026-12-29T17:00:00.000Z" }, end: { dateTime: "2026-12-29T17:30:00.000Z" } });
  await changeEvent(OWNER, "viagem", { when: { day: "2027-01-05", time: "", minutes: 0 } });
  expect(sent[1].body).toEqual({ start: { date: "2027-01-05" }, end: { date: "2027-01-08" } });
});
it("só quem criou muda pela janela", () => {
  expect([{}, { organizer: { self: true } }, { organizer: { self: false } }, { eventType: "focusTime" }].map((more) => readEvent({ ...event("a", "09:00"), ...more })!.editable)).toEqual([true, true, false, false]);
});
it("lê o que veio da janela e recusa o que está errado", async () => {
  const { readEdit } = await meeting();
  expect(readEdit({ title: " Café ", when: { time: "09:00", minutes: 45 }, guests: ["Ana@x.com"], before: [] })).toEqual({ title: "Café", when: { time: "09:00", minutes: 45 }, guests: { now: ["ana@x.com"], before: [] } });
  expect(readEdit({ team: true })).toEqual({});
  for (const wrong of [{ title: " " }, { when: { day: "2026-13-01", time: "09:00", minutes: 45 } }, { when: { time: "25:00", minutes: 45 } }, { when: { time: "09:00", minutes: 1 } }, { guests: ["ana@"] }]) expect(() => readEdit(wrong)).toThrow();
});
it("a reunião do lead também pode ser da equipe, criando ou depois", async () => {
  const { saveStep } = await meeting(), invite = { minutes: 60, guests: [], invite: true };
  await saveStep({ ...step, meeting: { ...invite, team: true } }, OWNER);
  expect(sent[0].body.description).toBe("#vizantu");
  tables.crm_activities = [{ id: "a1", deal_id: "d1", minutes: 45, guests: [], google_event_id: "reuniao", google_member_id: OWNER }];
  store = { reuniao: event("reuniao", "09:00") };
  await saveStep({ ...step, activityId: "a1", meeting: { ...invite, team: true } }, OWNER);
  expect(hasTag(store.reuniao)).toBe(true);
  await saveStep({ ...step, activityId: "a1", meeting: invite }, OWNER);
  expect(hasTag(store.reuniao)).toBe(true);
});
it("reunião da semana sai com link, convite e etiqueta", async () => {
  const { createMeeting } = await events();
  expect(await createMeeting(OWNER, { title: "Café com visão", day: "2026-12-30", time: "09:00", minutes: 45, guests: ["ana@x.com"], weekly: true, team: true })).toEqual({ id: "novo", meet: "https://meet.google.com/abc" });
  expect([sent[0].url.searchParams.get("conferenceDataVersion"), sent[0].url.searchParams.get("sendUpdates")]).toEqual(["1", "all"]);
  expect(sent[0].body).toMatchObject({ summary: "Café com visão", description: "#vizantu", recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=WE"], start: { dateTime: "2026-12-30T12:00:00.000Z" }, end: { dateTime: "2026-12-30T12:45:00.000Z" }, attendees: [{ email: "ana@x.com" }] });
});

const step = { action: "atividade", dealId: "d1", kind: "reuniao", title: "Apresentação", dueOn: "2026-12-30", dueTime: "14:00" };
it("reunião com o lead cria o evento, guarda o link e completa o e-mail que faltava", async () => {
  tables.crm_deals[0].owner_id = BIA;
  const { saveStep } = await meeting();
  expect(await saveStep({ ...step, meeting: { minutes: 30, guests: ["Sofia@x.com"], invite: true } }, OWNER)).toEqual({ meetUrl: "https://meet.google.com/abc" });
  // Quem atende entra como convidado, e o cliente não recebe nada interno.
  expect(sent[0].body).toMatchObject({ summary: "Apresentação · Creche Feliz", attendees: [{ email: "sofia@x.com" }, { email: "bia@exemplo.test" }] });
  expect(sent[0].body.description).toBeUndefined();
  expect(saved).toHaveBeenCalledWith(expect.anything(), OWNER, { minutes: 30, guests: ["sofia@x.com"], meet_url: "https://meet.google.com/abc", google_event_id: "novo", google_member_id: OWNER });
  expect(tables.crm_contacts[0].email).toBe("sofia@x.com");
});
it("arrastar muda o evento e guarda as respostas; tirar o convite cancela", async () => {
  tables.crm_activities = [{ id: "a1", deal_id: "d1", minutes: 45, guests: ["sofia@x.com"], google_event_id: "reuniao", google_member_id: OWNER }];
  store = { reuniao: event("reuniao", "09:00", { attendees: [{ email: "sofia@x.com", responseStatus: "accepted" }, { email: "socio@x.com" }] }) };
  const { saveStep } = await meeting();
  await saveStep({ ...step, activityId: "a1" }, OWNER);
  expect(sent[0]).toMatchObject({ method: "PATCH", body: { start: { dateTime: "2026-12-30T17:00:00.000Z" }, end: { dateTime: "2026-12-30T17:45:00.000Z" }, }  });
  // Só vai o que mudou: os convidados e as respostas ficam como estão lá.
  expect(Object.keys(sent[0].body)).toEqual(["start", "end", "summary"]);
  expect(store.reuniao.attendees).toHaveLength(2);
  await saveStep({ ...step, activityId: "a1", kind: "ligacao" }, OWNER);
  expect(sent.at(-1)!.method).toBe("DELETE");
  expect(saved.mock.calls.at(-1)![2]).toMatchObject({ google_event_id: null, guests: [] });
});
it("se o CRM não salva, o convite recém-criado é cancelado; sem Google nada é salvo", async () => {
  saved.mockRejectedValue(new Error("banco"));
  const { saveStep } = await meeting(), invite = { ...step, meeting: { minutes: 60, guests: [], invite: true } };
  await expect(saveStep(invite, OWNER)).rejects.toThrow("banco");
  expect(sent.map(({ method }) => method)).toEqual(["POST", "DELETE"]);
  saved.mockClear();
  await expect(saveStep(invite, BIA)).rejects.toThrow("Conecte o Google Agenda");
  await expect(saveStep({ ...invite, meeting: { ...invite.meeting, guests: ["ana@"] } }, OWNER)).rejects.toThrow("Confira o e-mail");
  expect(saved).not.toHaveBeenCalled();
});
it("mudou a hora lá no Google, o próximo passo acompanha", async () => {
  tables.crm_activities = [{ id: "a1", due_on: "2026-12-28", due_time: "14:00", minutes: 45, meet_url: null, google_event_id: "reuniao", google_member_id: OWNER }];
  store = { reuniao: event("reuniao", "09:00") };
  const { agendaOf } = await events();
  expect((await agendaOf(OWNER, "2026-12")).moved).toBe(true);
  expect(tables.crm_activities[0]).toMatchObject({ due_on: "2026-12-29", due_time: "09:00" });
  expect((await agendaOf(OWNER, "2026-12")).moved).toBeUndefined();
});

// ---------- Quando o CRM e o Google se desencontram ----------
const D1 = "aaaaaaaa-1111-4111-8111-111111111111", D2 = "bbbbbbbb-1111-4111-8111-111111111111";
const booked = (id: string, deal: string, day: string, more: Row = {}) => ({ id, deal_id: deal, title: "Apresentação", due_on: day, due_time: "09:00", minutes: 45, guests: ["sofia@x.com"], meet_url: "https://meet.google.com/abc", google_event_id: `g-${id}`, google_member_id: OWNER, ...more });
const texts = () => saved.mock.calls.flatMap(([body]) => ((body as Row).action === "nota" ? [(body as Row).text] : []));
it("não fechou ou foi apagado: o convite é cancelado, e a venda feita não perde a reunião dela", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-26T12:00:00Z"), toFake: ["Date"] });
  try {
    tables.crm_activities = [booked("a1", D1, "2026-12-29"), booked("a2", D2, "2026-12-30"), booked("velha", D1, "2026-12-20")];
    tables.crm_deals = [{ id: D1, status: "aberto" }, { id: D2, status: "ganho" }];
    store = { "g-a1": event("g-a1", "09:00"), "g-a2": event("g-a2", "09:00"), "g-velha": event("g-velha", "09:00") };
    const { closeDeals, closesDeals } = await meeting();
    expect([{ action: "perder" }, { action: "lote", each: { action: "apagar" } }, { action: "lote", each: { action: "mover" } }, { action: "nota" }].map(closesDeals)).toEqual([true, true, false, false]);
    saved.mockImplementationOnce(async () => { tables.crm_deals[0].status = "perdido"; return { skipped: 1 }; });
    expect(await closeDeals({ action: "lote", dealIds: [D1, D2], each: { action: "perder", reason: "Preço" } }, OWNER)).toEqual({ skipped: 1 });
    expect(Object.keys(store)).toEqual(["g-a2", "g-velha"]);
    expect(sent.map(({ method, url }) => [method, url.searchParams.get("sendUpdates")])).toEqual([["DELETE", "all"]]);
    expect(saved).toHaveBeenCalledWith({ action: "apagarAtividade", activityId: "a1" }, OWNER);
    expect(texts()).toEqual(["Apresentação, de 29/12 às 09:00, foi cancelada e os convidados foram avisados."]);
    saved.mockReset().mockImplementationOnce(async () => { tables.crm_deals = []; return {}; });
    expect(await closeDeals({ action: "apagar", dealId: D2 }, OWNER)).toEqual({});
    expect(Object.keys(store)).toEqual(["g-velha"]);
    expect(saved).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});
it("Google fora do ar não impede de marcar a perda, mas a pessoa fica sabendo", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-26T12:00:00Z"), toFake: ["Date"] });
  try {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    tables.crm_activities = [booked("a1", D1, "2026-12-29", { google_member_id: BIA })]; tables.crm_deals = [{ id: D1, status: "perdido" }];
    const { closeDeals } = await meeting();
    expect(await closeDeals({ action: "perder", dealId: D1, reason: "Preço" }, OWNER)).toEqual({ warning: "Não deu para cancelar no Google: Apresentação, de 29/12 às 09:00. Cancele por lá." });
    expect(saved).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});
it("apagada no Google sai do CRM; levada para outro mês acompanha; outra conta não apaga nada", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-26T12:00:00Z"), toFake: ["Date"] });
  try {
    tables.crm_activities = [booked("sumiu", "d1", "2026-12-29"), booked("mudou", "d1", "2026-12-30"), booked("outra", "d1", "2026-12-28"), booked("passada", "d1", "2026-12-10"), booked("janeiro", "d1", "2027-01-20")];
    const away = { ...event("g-mudou", "10:00"), start: { dateTime: "2027-01-05T10:00:00-03:00" }, end: { dateTime: "2027-01-05T10:45:00-03:00" } };
    const alone: Record<string, Row> = { "g-sumiu": { id: "g-sumiu", status: "cancelled" }, "g-mudou": away, "g-passada": { id: "g-passada", status: "cancelled" } };
    const asked: string[] = [], before = fetch;
    vi.stubGlobal("fetch", async (address: string, init?: RequestInit) => { const id = new URL(address).pathname.split("/events/")[1]; if (!id) return before(address, init); asked.push(id); return alone[id] ? Response.json(alone[id]) : new Response(null, { status: 404 }); });
    const { agendaOf } = await events();
    expect((await agendaOf(OWNER, "2026-12")).moved).toBe(true);
    // Só pergunta pelos deste mês.
    expect(asked.sort()).toEqual(["g-mudou", "g-outra", "g-passada", "g-sumiu"]);
    expect(saved.mock.calls.map(([body]) => body)).toEqual([{ action: "apagarAtividade", activityId: "sumiu" }, { action: "nota", dealId: "d1", text: "Apresentação, de 29/12 às 09:00, foi apagada no Google Agenda." }]);
    expect(tables.crm_activities[1]).toMatchObject({ due_on: "2027-01-05", due_time: "10:00" });
    expect(tables.crm_activities[2]).toMatchObject({ due_on: "2026-12-28", google_event_id: "g-outra" });
  } finally { vi.useRealTimers(); }
});
it("mexer numa reunião apagada no Google não convida o cliente de novo", async () => {
  tables.crm_activities = [booked("a1", "d1", "2026-12-29")];
  const { saveStep } = await meeting();
  for (const meeting of [undefined, { minutes: 45, guests: ["sofia@x.com"], invite: true }]) {
    expect(await saveStep({ ...step, activityId: "a1", ...(meeting ? { meeting } : {}) }, OWNER)).toEqual({ meetUrl: null, warning: expect.stringContaining("não está mais no Google") });
  }
  expect(sent).toEqual([]);
  expect(saved.mock.calls.at(-1)![2]).toMatchObject({ google_event_id: null, google_member_id: null, meet_url: null });
});
it("quem criou desligou o Google: dá para mudar e apagar, com o aviso", async () => {
  tables.crm_activities = [booked("a1", "d1", "2026-12-29", { google_member_id: BIA })];
  const { saveStep, removeStep } = await meeting();
  expect(await saveStep({ ...step, activityId: "a1" }, OWNER)).toEqual({ meetUrl: "https://meet.google.com/abc", warning: expect.stringContaining("Avise os convidados") });
  expect(saved.mock.calls.at(-1)![2]).toMatchObject({ google_event_id: null, meet_url: "https://meet.google.com/abc" });
  expect(await removeStep({ action: "apagarAtividade", activityId: "a1" }, OWNER)).toEqual({ warning: expect.stringContaining("Avise os convidados") });
  expect(sent).toEqual([]);
});
