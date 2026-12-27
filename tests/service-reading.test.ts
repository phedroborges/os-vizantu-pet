import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveDashboardPeriod } from "../src/lib/dashboard-period";
import { withReadSales, type TrafficMonth, type TrafficSales } from "../src/lib/results/traffic";
import type { StoredAttendance } from "../src/lib/service/analysis";
import { exportEvidence, listEvidence } from "../src/lib/service/evidence-route";
import { applyReading, checkReading, coversMonth, type ReadingFile } from "../src/lib/service/reading";
import { buildReport, type ServiceContact } from "../src/lib/service/report";

const files = new Map<string, string>();
vi.mock("../src/lib/supabase-client", () => ({
  getSupabase: () => ({ storage: { createBucket: async () => ({}), from: () => ({
    download: async (name: string) => ({ data: files.has(name) ? new Blob([files.get(name)!]) : null }),
    upload: async (name: string, content: string) => { files.set(name, content); return { error: null }; },
  }) } }),
}));

const item = (startedAt: string, more: Partial<StoredAttendance> = {}): StoredAttendance => ({ conversationId: "x", source: "meta", startedAt, kind: "pedido", seller: null, replies: [], talked: null, waiting: null, sold: false, unmarkedSale: false, led: false, messages: 2, clientMessages: 1, ...more });
const contact = (id: string, items: StoredAttendance[], more: Partial<ServiceContact> = {}): ServiceContact => ({ id, source: "meta", bought: false, first: items[0].startedAt, last: items.at(-1)!.startedAt, changed: null, items, ...more });
const PROJECT = "48a143a3-b060-4089-b513-818cac40669f";
const readAt = "2026-12-20T17:00:00.000Z";
const reading = (): ReadingFile => ({
  projectId: PROJECT, month: "2026-12", readAt,
  review: { read: 2, sales: { count: 1, priced: 1, cents: 5000, buyers: 1, again: 0 }, evaluated: 2, noContext: 0, grade: 6, criteria: [], sellers: [], least: 1, praise: [], lost: [], missing: [], care: { unanswered: 0, calledBack: 0, forgotten: 0, promises: 0, broken: 0, complaints: 0, solved: 0, examples: [] } },
  contacts: [contact("1", [item("2026-12-10T12:00:00Z", { sold: true, seller: "Lia" })], { cents: 5000, priced: 1 })],
  evidence: {
    summary: { month: "2026-12", readAt, conversations: 1, categories: [], identified: 0, unmarked: 1, leads: 1, payments: 0 },
    cases: [{ id: "c1-0", contact: "c1", at: "2026-12-10T09:00", seller: "Lia", sold: true, marked: false, categories: [], issues: [], criteria: {}, missing: [], consult: false, lines: [{ at: "2026-12-10T09:00", store: false, text: "Tem ração?" }] }],
    leads: { c1: "1" },
  },
});

describe("leitura das conversas do mês", () => {
  it("a venda lida vale até a leitura, e depois conta o que chega ao vivo", () => {
    const live = [
      contact("1", [item("2026-11-30T12:00:00Z"), item("2026-12-10T12:00:00Z"), item("2026-12-22T12:00:00Z", { sold: true })], { bought: true }),
      contact("2", [item("2026-12-21T12:00:00Z")]),
    ];
    const [one, two] = applyReading(live, reading());
    expect(one).toMatchObject({ bought: true, cents: 5000, priced: 1 });
    expect(one.items.map((i) => [i.startedAt.slice(0, 10), i.sold, i.seller])).toEqual([["2026-11-30", false, null], ["2026-12-10", true, "Lia"], ["2026-12-22", true, null]]);
    expect(two).toBe(live[1]);
  });
  it("a conversa que continuou depois da leitura fica com as mensagens de agora", () => {
    const [one] = applyReading([contact("1", [item("2026-12-10T12:00:00.000Z", { messages: 9 })])], reading());
    expect(one.items).toMatchObject([{ messages: 9, sold: true, seller: "Lia", conversationId: "1" }]);
  });
  it("onde a venda vem do Tintim, vale a que a leitura achou e o nome lido não conta como apresentação", () => {
    const read = reading();
    read.contacts[0].items[0].found = true;
    const live = [
      // A frase da equipe não vira venda sozinha, nem em conversa lida que continuou.
      contact("1", [item("2026-12-10T12:00:00Z")]), contact("2", [item("2026-12-21T12:00:00Z", { sold: true })]), contact("3", [item("2026-12-11T12:00:00Z")]),
    ];
    const contacts = applyReading(live, { ...read, contacts: [...read.contacts, contact("3", [item("2026-12-11T12:00:00Z")])] }, "tintim");
    const client = { account: "x", hours: { 1: [0, 1440] as [number, number] }, sale: "tintim" as const, ignore: ["3"] };
    const report = buildReport(contacts, client, Date.parse("2026-12-27T12:00:00Z"), resolveDashboardPeriod({ periodo: "mes" }, "2026-12-27"));
    expect(report).toMatchObject({ sale: "conversa", others: 1, summary: { attendances: 2, sold: 1, unmarkedSales: 1, introduced: 0 } });
    expect(report.summary.sellers.map((seller) => seller.name)).toEqual(["Lia", null]);
  });
  it("só mostra a nota com o mês inteiro", () => {
    const covers = (query: Parameters<typeof resolveDashboardPeriod>[0], today = "2026-12-27") => coversMonth(resolveDashboardPeriod(query, today), "2026-12", today);
    expect(covers({ periodo: "mes" })).toBe(true);
    expect(covers({ de: "2026-12-01", ate: "2026-12-31" }, "2027-01-15")).toBe(true);
    expect([covers({ periodo: "7d" }), covers({ de: "2026-12-01", ate: "2026-12-10" }), covers({ periodo: "tudo" }), covers({ de: "2026-11-01", ate: "2026-12-27" })]).toEqual([false, false, false, false]);
  });
  it("recusa arquivo de outro projeto ou incompleto", () => {
    expect(checkReading(reading(), PROJECT)).not.toBeNull();
    expect(checkReading(reading(), "outro")).toBeNull();
    expect(checkReading({ ...reading(), month: "../2026" }, PROJECT)).toBeNull();
    expect(checkReading({ ...reading(), ignore: [7] }, PROJECT)).toBeNull();
    expect(checkReading({ ...reading(), readAt: "2026-12-21T17:00:00.000Z" }, PROJECT)).toBeNull();
    for (const value of [null, "texto", {}, { projectId: PROJECT }]) expect(checkReading(value, PROJECT)).toBeNull();
  });
});

describe("vendas lidas no tráfego", () => {
  it("volta a venda de cada canal e de cada anúncio, e avisa a que não achou anúncio", () => {
    const month = {
      ads: [{ name: "V2 | CARRAPATO", spent: 1, conversations: 1, sales: 0, priced: 0, cents: 0 }, { name: "ADS 1", creativeId: "7", spent: 1, conversations: 1, sales: 0, priced: 0, cents: 0 }],
      channels: [{ id: "instagram", name: "Instagram" }, { id: "facebook", name: "Facebook" }], unknown: ["visitas", "compradores", "novos", "vendas por anúncio"], notes: ["Meta"],
    } as unknown as TrafficMonth;
    const sales: TrafficSales = {
      buyers: { contacts: 9, people: 4, fresh: 1, sales: 4, priced: 1, cents: 900 }, customers: { people: 4, again: 0, sales: 4, priced: 1, cents: 900, valued: 1, since: "desde 1º" },
      channels: [{ id: "instagram", count: 2, priced: 1, cents: 900 }],
      ads: [{ name: "v2 - carrapato", sales: 1, priced: 0, cents: 0 }, { name: "outro nome", creativeId: "7", sales: 2, priced: 1, cents: 900 }, { name: "sumiu", sales: 1, priced: 0, cents: 0 }], notes: ["Lida"],
    };
    const next = withReadSales(month, sales, readAt);
    expect(next.ads.map((ad) => ad.sales)).toEqual([1, 2]);
    expect(next.channels.map((channel) => channel.sales)).toEqual([{ count: 2, priced: 1, cents: 900 }, undefined]);
    expect([next.unknown, next.buyers.people]).toEqual([["visitas"], 4]);
    expect(next.notes.join(" ")).toContain("1 venda é de anúncio que não aparece");
    // A leitura da Meta fica guardada na memória: não pode mudar.
    expect(month.ads[0].sales).toBe(0);
  });
});

describe("link da bio", () => {
  it("separa de anúncio quem chegou pelo perfil do Instagram", async () => {
    const { sourceOf } = await import("../src/lib/service/tintim");
    expect(sourceOf({ source: "meta", origin: { campaign_name: "link da bio(perfil)" } })).toBe("bio");
    expect(sourceOf({ source: "meta", origin: { campaign_name: "link da bio", meta_ad_id: "7" } })).toBe("meta");
    expect(sourceOf({ source: "meta", origin: { campaign_name: "biotina" } })).toBe("meta");
    expect(sourceOf({ source: "untracked" })).toBe("untracked");
  });
  it("mostra a venda da bio fora da conta dos anúncios", () => {
    const month = { ads: [], channels: [], notes: [] } as unknown as TrafficMonth;
    const sales = { buyers: { contacts: 3, people: 0, fresh: 0, sales: 0, priced: 0, cents: 0 }, customers: {}, channels: [], ads: [], notes: [], bio: { people: 2, sales: 2, priced: 1, cents: 500 } } as unknown as TrafficSales;
    expect(withReadSales(month, sales, readAt).bio).toEqual({ people: 2, sales: 2, priced: 1, cents: 500 });
    expect(withReadSales(month, { ...sales, bio: undefined }, readAt)).not.toHaveProperty("bio");
  });
});

describe("onde a leitura fica guardada", () => {
  beforeEach(() => { files.clear(); (globalThis as { tintim?: unknown }).tintim = undefined; vi.useFakeTimers({ now: new Date("2026-12-27T15:00:00Z"), toFake: ["Date"] }); vi.stubEnv("TINTIM_TOKEN", "de-teste"); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
  it("guarda, casa com o Tintim e separa as conversas da tela", async () => {
    const { readEvidence, readReading, readService, saveReading } = await import("../src/lib/service/tintim");
    files.set(`${PROJECT}.json`, JSON.stringify({ rules: 3, updatedAt: "2026-12-27T14:00:00Z", contacts: [contact("1", [item("2026-12-10T12:00:00Z")], { whole: true })] }));
    const month = resolveDashboardPeriod({ periodo: "mes" }, "2026-12-27");
    const before = await readService(PROJECT, month);
    expect([before?.report?.summary.sold, before?.review, before?.reviewAway]).toEqual([0, undefined, undefined]);
    await saveReading(reading());
    const after = await readService(PROJECT, month);
    expect(after?.report?.summary.sold).toBe(1);
    expect(after?.report?.flows).toMatchObject([{ status: "ganho", cents: 5000 }]);
    expect(after?.review?.evidence?.conversations).toBe(1);
    expect(await readService(PROJECT, resolveDashboardPeriod({ periodo: "7d" }, "2026-12-27"))).toMatchObject({ reviewAway: true });
    expect(JSON.stringify(await readReading(PROJECT, "2026-12"))).not.toContain("Tem ração");
    expect((await readEvidence(PROJECT, "2026-12"))?.cases).toHaveLength(1);
    expect(await readReading(PROJECT, "../2026-12")).toBeUndefined();
  });
  it("entrega a lista sem as mensagens, uma conversa por vez, e só da leitura vigente", async () => {
    const data = reading().evidence;
    const url = "https://app.test/provas?" + new URLSearchParams({ mes: "2026-12", leitura: readAt });
    expect(await listEvidence(new Request(url), data).text()).not.toContain("Tem ração");
    expect(await listEvidence(new Request(url + "&caso=c1-0"), data).json()).toMatchObject([{ text: "Tem ração?" }]);
    expect(listEvidence(new Request(url.replace("17%3A00", "18%3A00")), data).status).toBe(404);
    const list = await exportEvidence(new Request(url, { method: "POST", body: '["c1-0"]' }), data);
    expect(await list.text()).toContain("1;1;2026-12-10 09:00");
  });
});
