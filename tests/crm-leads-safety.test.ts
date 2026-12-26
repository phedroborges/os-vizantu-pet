import { beforeEach, expect, it, vi } from "vitest";

// Cadastrar lead à noite e marcar vários como perdidos.
type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({ from: (name: string) => {
  const table = (tables[name] ??= []);
  let rows = table, made: Row[] | null = null, patch: Row | null = null;
  const out = () => { if (patch) rows.forEach((row) => Object.assign(row, patch)); return made ?? rows; };
  const query: Row = {
    select: () => query, order: () => query, limit: () => query, is: () => query, range: () => query,
    eq: (key: string, value: unknown) => { rows = rows.filter((row) => row[key] === value); return query; },
    neq: (key: string, value: unknown) => { rows = rows.filter((row) => row[key] !== value); return query; },
    in: (key: string, list: unknown[]) => { rows = rows.filter((row) => list.includes(row[key])); return query; },
    insert: (value: Row | Row[]) => { made = [value].flat().map((row) => ({ id: `${name}-${table.length + 1}`, ...row })); table.push(...made); return query; },
    update: (value: Row) => { patch = value; return query; },
    single: async () => ({ data: out()[0], error: null }), maybeSingle: async () => ({ data: out()[0] ?? null, error: null }),
    then: (done: (value: unknown) => void) => done({ data: out(), error: null }),
  };
  return query;
} }) }));
const A = "aaaaaaaa-1111-4111-8111-111111111111", B = "bbbbbbbb-1111-4111-8111-111111111111", ME = "11111111-1111-4111-8111-111111111111";
const deal = (id: string, status: string) => ({ id, status, contact_id: "c1", funnel: "aquisicao", stage_id: "s1", furthest: 1, contact: { id: "c1", name: "Ana" }, tags: [], forms: [], activities: [] });
beforeEach(() => { vi.resetModules(); tables = { crm_stages: [{ id: "s1", funnel: "aquisicao", position: 1, name: "Entrada" }], crm_contacts: [], crm_deals: [], crm_events: [] }; });
const crm = async (body: Row) => (await import("../src/lib/crm/storage")).mutateCrm(body, ME);

it("às 22h de Brasília dá para cadastrar um lead à mão", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-27T01:00:00Z"), toFake: ["Date"] });
  try {
    expect(await crm({ action: "criar", contact: { name: "Ana" } })).toMatchObject({ existed: false });
    expect(tables.crm_deals[0]).toMatchObject({ created_at: "2026-12-27T01:00:00.000Z", status: "aberto" });
  } finally { vi.useRealTimers(); }
});
it("planilha com data no futuro é recusada sem deixar contato solto", async () => {
  const send = (createdOn: string) => crm({ action: "importar", rows: [{ line: 2, contact: { name: "Ana" }, createdOn }] });
  expect(await send("2999-01-01")).toMatchObject({ created: 0, problems: [{ line: 2, text: "A data de entrada não pode ser depois de hoje." }] });
  expect(tables.crm_contacts).toEqual([]);
  expect(await send("2026-01-10")).toMatchObject({ created: 1, problems: [] });
});
it("marcar vários como não fechou não transforma venda em perda", async () => {
  tables.crm_deals = [deal(A, "aberto"), deal(B, "ganho")];
  expect(await crm({ action: "lote", dealIds: [A, B], each: { action: "perder", reason: "Preço" } })).toEqual({ skipped: 1 });
  expect(tables.crm_deals.map((row) => row.status)).toEqual(["perdido", "ganho"]);
});
