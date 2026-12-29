import { beforeEach, expect, it, vi } from "vitest";
import { phoneKey } from "@/lib/crm/phone";
import { ROLE_PROFILES } from "@/lib/permissions";
import type { UserRole } from "@/lib/types";

// Um banco de mentira que obedece aos filtros: é ele que prova quem vê o quê.
const uuid = (n: number) => `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
const [MINE, HERS, FREE, MOVED] = [1, 2, 3, 4].map(uuid);
const contact = (deal: string) => deal.replace("-1111-", "-2222-");
const chat = (deal: string) => deal.replace("-1111-", "-3333-");
const GROUP = uuid(90);
type Row = Record<string, unknown>;
const deal = (id: string, owner_id: string | null, more: Row = {}) => ({ id, owner_id, status: "aberto", contact_id: contact(id), ...more });
const tables: Record<string, Row[]> = {
  crm_deals: [deal(MINE, "eu"), deal(HERS, "outra"), deal(FREE, null), deal(MOVED, "eu", { status: "ganho" }), deal(uuid(5), "outra", { contact_id: contact(MOVED) })],
  crm_chats: [...[MINE, HERS, FREE, MOVED].map((id) => ({ id: chat(id), contact_id: contact(id), is_group: false })), { id: GROUP, contact_id: null, is_group: true }],
  crm_messages: [{ id: uuid(70), chat_id: chat(MINE) }, { id: uuid(71), chat_id: chat(HERS) }],
  crm_activities: [{ id: uuid(60), deal_id: MINE }, { id: uuid(61), deal_id: HERS }],
  crm_events: [{ id: uuid(50), deal_id: MINE }, { id: uuid(51), deal_id: HERS }],
  crm_contacts: [{ id: contact(HERS), phone_key: phoneKey("5564999990002") }, { id: contact(MINE), phone_key: phoneKey("5564999990001") }],
};
function table(name: string) {
  let rows = tables[name];
  let one = false;
  const chain: Record<string, unknown> = {
    select: () => chain, order: () => chain, limit: () => chain,
    eq: (key: string, value: unknown) => { rows = rows.filter((row) => row[key] === value); return chain; },
    in: (key: string, values: unknown[]) => { rows = rows.filter((row) => values.includes(row[key])); return chain; },
    maybeSingle: () => { one = true; return chain; },
    then: (done: (value: unknown) => unknown) => Promise.resolve({ data: one ? rows[0] ?? null : rows, error: null }).then(done),
  };
  return chain;
}
let role: UserRole = "gestor";
const done = vi.fn(async () => ({}));
const deals = tables.crm_deals.map((row) => ({ id: row.id, ownerId: row.owner_id, status: row.status, contactId: row.contact_id, chat: tables.crm_chats.filter((item) => item.contact_id === row.contact_id).map((item) => ({ id: item.id, unread: 2 }))[0] ?? null }));
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({ from: table }) }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "eu", role, active: true }) }));
vi.mock("@/lib/crm/storage", () => ({
  CrmInputError: class extends Error {},
  loadCrm: async () => ({ stages: [], tags: [], deals, settings: { lostReasons: [], goalCents: 500, defaultOwnerId: "outra" }, unread: 9, scheduled: [{ id: "a", chatId: chat(MINE) }, { id: "b", chatId: chat(HERS) }, { id: "c", chatId: chat(MOVED) }] }),
  loadDeal: async (id: string) => { const found = deals.find((item) => item.id === id)!; return { deal: found, chatId: found.chat?.id ?? null, others: deals.filter((item) => item !== found && item.contactId === found.contactId), forms: [], consents: [], events: [] }; },
  listChats: async () => ({ chats: tables.crm_chats.map((row) => ({ id: row.id, contactId: row.contact_id, isGroup: row.is_group })), replies: [] }),
  mutateCrm: done, mutateChat: done, loadMessages: done, sendFile: done, syncGroups: done, linkWhatsapp: done, unlinkWhatsapp: done, chatFor: done,
  chatPhoto: async () => null, loadMedia: async () => null, whatsappLink: async () => ({ configured: true, online: true, other: "outro.exemplo" }),
}));
// Hoje só o dono entra no CRM. A trava por lead continua valendo se outro cargo
// voltar a entrar, por isso ela é testada com a porta do gestor aberta.
const closed = ROLE_PROFILES.gestor.areas;
beforeEach(() => { role = "gestor"; ROLE_PROFILES.gestor.areas = [...closed, "crm"]; done.mockClear(); });

const ask = (body?: unknown) => new Request("https://sistema.exemplo/api/crm", body ? { method: "POST", body: JSON.stringify(body) } : undefined);
const at = (id: string) => ({ params: Promise.resolve({ id }) });
const crm = () => import("@/app/api/crm/route");
const send = async (body: unknown) => (await (await crm()).POST(ask(body))).status;

it("quem atende abre só os seus; o dono, tudo", async () => {
  const seen = await (await (await crm()).GET()).json();
  expect(seen.deals.map((item: { id: string }) => item.id)).toEqual([MINE, MOVED]);
  // O cliente passou para outra pessoa: a venda antiga fica, a conversa foi junto.
  expect(seen.deals.map((item: { chat: unknown }) => Boolean(item.chat))).toEqual([true, false]);
  expect([seen.unread, seen.scheduled.map((item: { id: string }) => item.id), seen.settings.goalCents]).toEqual([1, ["a"], 0]);
  role = "dono";
  const all = await (await (await crm()).GET()).json();
  expect([all.deals.length, all.unread, all.scheduled.length]).toEqual([5, 9, 3]);
});
it("só o dono entra no CRM", async () => {
  ROLE_PROFILES.gestor.areas = closed;
  const { GET: talks } = await import("@/app/api/crm/conversas/route");
  for (const other of ["gestor", "social_media", "diretor_criativo", "agente"] as UserRole[]) {
    role = other;
    expect([other, (await (await crm()).GET()).status, await send({ action: "mover", dealId: MINE }), (await talks()).status]).toEqual([other, 403, 403, 403]);
  }
  role = "dono";
  expect((await (await crm()).GET()).status).toBe(200);
});
it("a ficha de outra pessoa responde como se não existisse", async () => {
  const { GET } = await import("@/app/api/crm/[id]/route");
  expect((await GET(ask(), at(MINE))).status).toBe(200);
  for (const id of [HERS, FREE]) expect((await GET(ask(), at(id))).status).toBe(404);
  expect(await (await GET(ask(), at(MOVED))).json()).toMatchObject({ chatId: null, others: [], deal: { chat: null } });
});
it("só mexe no próprio lead, por qualquer caminho", async () => {
  for (const body of [{ action: "mover", dealId: MINE }, { action: "nota", dealId: MINE }, { action: "concluir", activityId: uuid(60) }, { action: "editarNota", eventId: uuid(50) }, { action: "editarContato", contactId: contact(MINE), patch: { phone: "64 99999-0001" } }, { action: "lote", dealIds: [MINE, MOVED], each: { action: "etiquetar" } }, { action: "salvarEtiqueta", name: "Nova" }]) expect([body, await send(body)]).toEqual([body, 200]);
  done.mockClear();
  for (const body of [
    { action: "mover", dealId: HERS }, { action: "nota", dealId: FREE }, { action: "nota" }, { action: "atividade", dealId: MINE, activityId: uuid(61) }, { action: "concluir", activityId: uuid(61), dealId: MINE },
    { action: "apagarNota", eventId: uuid(51) }, { action: "editarContato", contactId: contact(HERS), patch: {} }, { action: "editarContato", contactId: contact(MINE), patch: { phone: "64 99999-0002" } }, { action: "lote", dealIds: [MINE, HERS], each: { action: "mover" } },
    { action: "lote", dealIds: [MINE], each: { action: "apagar" } }, { action: "lote", dealIds: [MINE], each: { action: "responsavel" } }, { action: "responsavel", dealId: MINE }, { action: "apagar", dealId: MINE },
    { action: "projeto", dealId: MINE }, { action: "importar" }, { action: "funil" }, { action: "salvarEtiqueta", tagId: uuid(9) }, { action: "constructor" }, { action: "criar", contact: { name: "X", phone: "64 99999-0002" } }, { action: "criar", chatId: GROUP },
  ]) expect([body, await send(body)]).toEqual([body, 400]);
  expect(done).not.toHaveBeenCalled();
});
it("lead novo de quem atende fica com ela, mesmo que o pedido diga outra coisa", async () => {
  expect(await send({ action: "criar", ownerId: "outra", contact: { name: "Ana", phone: "64 99999-0009" } })).toBe(200);
  expect(done).toHaveBeenCalledWith(expect.objectContaining({ ownerId: "eu" }), "eu");
});
it("conversa, foto, arquivo e envio: só dos seus; grupo é do dono", async () => {
  const { GET: list } = await import("@/app/api/crm/conversas/route");
  const { GET: read, POST: write } = await import("@/app/api/crm/conversas/[id]/route");
  const { POST: file } = await import("@/app/api/crm/conversas/[id]/arquivo/route");
  const { GET: photo } = await import("@/app/api/crm/foto/[id]/route");
  const { GET: media } = await import("@/app/api/crm/midia/[id]/route");
  const { POST: open } = await import("@/app/api/crm/conversas/route");
  expect((await (await list()).json()).chats.map((item: { id: string }) => item.id)).toEqual([chat(MINE)]);
  const statuses = async (id: string) => [(await read(ask(), at(id))).status, (await write(ask({ action: "enviar" }), at(id))).status, (await file(ask({}), at(id))).status, (await photo(ask(), at(id))).status];
  // 400 no arquivo e 404 na foto do próprio: passou da porta e parou no pedido vazio.
  expect(await statuses(chat(MINE))).toEqual([200, 200, 400, 404]);
  done.mockClear();
  for (const id of [chat(HERS), chat(FREE), chat(MOVED), GROUP, uuid(99)]) expect(await statuses(id)).toEqual([400, 400, 400, 400]);
  expect([(await media(ask(), at(uuid(70)))).status, (await media(ask(), at(uuid(71)))).status]).toEqual([404, 400]);
  expect((await open(ask({ contactId: contact(HERS) }))).status).toBe(400);
  expect(await (await open(ask({ groups: true }))).json()).toEqual({ groups: 0 });
  expect(done).not.toHaveBeenCalled();
  role = "dono";
  for (const id of [chat(HERS), GROUP]) expect((await read(ask(), at(id))).status).toBe(200);
});
it("ligar e desligar o número é do dono", async () => {
  const { GET, POST } = await import("@/app/api/crm/whatsapp/route");
  expect((await (await GET(ask())).json()).other).toBeNull();
  expect((await POST(ask({ action: "desligar" }))).status).toBe(400);
  expect(done).not.toHaveBeenCalled();
});
