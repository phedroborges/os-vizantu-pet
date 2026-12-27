import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrafficMonth } from "@/components/traffic-month";
import { buildTraffic, readTraffic, stageOf, type InsightRow, type RawTraffic } from "@/lib/meta/insights";
import { getTraffic } from "@/lib/meta/traffic";
import { withBuyers } from "@/lib/results/traffic";
import type { ServiceFlow } from "@/lib/service/analysis";

const db = vi.hoisted(() => ({ kept: null as unknown, saved: [] as unknown[], account: { id: "1", name: "Conta" } as { id: string; name: string } | null, expiresAt: "2027-02-20T00:00:00Z", later: [] as (() => unknown)[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("next/server", () => ({ after: (job: () => unknown) => db.later.push(job) }));
vi.mock("@/lib/meta/connection", () => ({ metaToken: async () => "chave", readMetaConnection: async () => ({ expiresAt: db.expiresAt }) }));
vi.mock("@/lib/results/store", () => ({ coversFor: async () => {} }));
vi.mock("@/lib/meta/store", () => ({ getProjectAdAccount: async () => db.account, readStoredTraffic: async () => db.kept, storeTraffic: async (...args: unknown[]) => { db.saved.push(args); } }));

const TALK = "onsite_conversion.messaging_conversation_started_7d";
const stats = (values: Record<string, number>) => Object.entries(values).map(([action_type, value]) => ({ action_type, value: String(value) }));
const day = "2026-12-01";
const result = (indicator: string, value: number) => [{ indicator, values: [{ value: String(value) }] }];
const raw: RawTraffic = {
  months: [
    { date_start: day, spend: "1000.50", reach: "30000", impressions: "90000", clicks: "1500", instagram_profile_follow: "120", video_thruplay_watched_actions: stats({ video_view: 8000 }), actions: stats({ [TALK]: 80, video_view: 20000, post_reaction: 500, comment: 20, post: 30, "onsite_conversion.post_save": 2, post_engagement: 21000 }) },
    { date_start: "2026-11-01", spend: "1400.00", reach: "32000", instagram_profile_follow: "150", actions: stats({ [TALK]: 90 }) },
  ],
  daily: [{ date_start: "2026-12-03", spend: "10.5", actions: stats({ [TALK]: 2 }) }],
  platforms: [{ date_start: day, publisher_platform: "instagram", spend: "900.00", reach: "25000", actions: stats({ [TALK]: 60 }) }, { date_start: day, publisher_platform: "audience_network", spend: "1" }],
  ages: [{ date_start: day, age: "65+", gender: "female", actions: stats({ [TALK]: 1 }) }, { date_start: day, age: "25-34", gender: "female", actions: stats({ [TALK]: 24 }) }, { date_start: day, age: "25-34", gender: "male", actions: stats({ [TALK]: 5 }) }, { date_start: day, age: "Unknown", gender: "unknown", actions: stats({ [TALK]: 3 }) }],
  campaigns: [
    { date_start: day, campaign_id: "a", campaign_name: "WhatsApp", objective: "OUTCOME_ENGAGEMENT", spend: "600.40", results: result(`actions:${TALK}`, 70), actions: stats({ [TALK]: 70 }) },
    { date_start: day, campaign_id: "b", campaign_name: "Perfil", objective: "OUTCOME_TRAFFIC", spend: "400.10", results: result("profile_visit_view", 1200), instagram_profile_follow: "110" },
    { date_start: day, campaign_id: "c", campaign_name: "Parada", objective: "OUTCOME_SALES", spend: "0" },
  ],
  ads: [{ date_start: day, ad_id: "1", ad_name: "ADS 1", campaign_id: "a", spend: "150.25", actions: stats({ [TALK]: 15 }) }, { date_start: day, ad_id: "2", ad_name: "v4", campaign_id: "b", spend: "90.00", results: result("profile_visit_view", 400), instagram_profile_follow: "25" }],
  active: ["a"], creatives: { "1": "77" },
};
const build = (change: Partial<RawTraffic> = {}) => buildTraffic({ ...raw, ...change }, "2026-12", "2026-12-26", "2026-12-26");
const text = (month: ReturnType<typeof build>) => renderToStaticMarkup(createElement(TrafficMonth, { month }));

it("os números da Meta viram o mês da tela, em centavos", () => {
  const month = build();
  expect(month.total).toEqual({ spent: 100050, reach: 30000, views: 20000, followers: 120, conversations: 80, reactions: 500, impressions: 90000, clicks: 1500, finished: 8000, visits: 1200, comments: 20, shares: 30, saves: 2, engagement: 21000 });
  expect(month.days).toBe("1 a 26 de dezembro");
  expect(month.campaigns.map(({ name, stage, active }) => [name, stage, active])).toEqual([["WhatsApp", "fundo", true], ["Perfil", "topo", false]]);
  expect(month.ads).toEqual([expect.objectContaining({ name: "ADS 1", creativeId: "77", spent: 15025, conversations: 15 })]);
  expect(month.profile).toEqual([expect.objectContaining({ name: "v4", adId: "2", visits: 400, followers: 25 })]);
  expect(month.channels.map((item) => item.id)).toEqual(["instagram"]);
  expect(month.months.map(({ label, partial }) => [label, partial])).toEqual([["Novembro", undefined], ["Dezembro", true]]);
  expect(month.daily).toHaveLength(26);
  expect(month.daily[2]).toEqual({ day: 3, spent: 1050, views: 0, followers: 0, conversations: 2 });
  expect(month.ages).toEqual([{ label: "25 a 34", women: 24, men: 5 }, { label: "65 ou mais", women: 1, men: 0 }]);
});
it("fundo é o que busca conversa, cadastro ou venda", () => {
  const stage = (indicator: string, objective = "") => stageOf({ objective, results: indicator ? result(indicator, 1) : undefined });
  expect([stage(`actions:${TALK}`), stage("actions:offsite_conversion.fb_pixel_lead"), stage("actions:offsite_conversion.fb_pixel_purchase"), stage("", "OUTCOME_SALES")]).toEqual(Array(4).fill("fundo"));
  expect([stage("profile_visit_view"), stage("actions:post_engagement", "OUTCOME_ENGAGEMENT"), stage("actions:omni_landing_page_view"), stage("", "OUTCOME_AWARENESS")]).toEqual(Array(4).fill("topo"));
});
it("o que a Meta não informa some da tela, em vez de virar zero", () => {
  const plain = text(build());
  for (const piece of ["Compradores", "Custo por comprador", "CAC", "Venda direta", "Contatos no Tintim", ">Vendas"]) expect(plain).not.toContain(piece);
  for (const piece of ["Seguidores novos", "Visitas ao perfil", "Por conversa"]) expect(plain).toContain(piece);
  const row = (item: InsightRow) => ({ ...item, instagram_profile_follow: undefined });
  const less = text(build({ months: raw.months.map(row), ads: raw.ads.map(row), campaigns: [{ ...raw.campaigns[1], results: result("actions:omni_landing_page_view", 1234), instagram_profile_follow: undefined }] }));
  expect(less).not.toMatch(/eguidor|Visitas|visitas|NaN/);
  expect(less).toContain("1.234 acessos ao site");
});
it("os compradores vêm do Tintim, só quando tudo já foi lido", () => {
  const flow = (channel: ServiceFlow["channel"], status: ServiceFlow["status"], count: number): ServiceFlow => ({ channel, door: "whatsapp", status, count, cents: 0, priced: 0 });
  const flows = [flow("meta_ads", "ganho", 5), flow("meta_ads", "aberto", 15), flow("direto", "ganho", 40)];
  const month = withBuyers(build(), { flows, reading: 0 });
  expect(month.buyers).toMatchObject({ contacts: 20, people: 5, sales: 5 });
  const screen = text(month);
  expect(screen).toContain("Custo por comprador");
  // Sem valor nas vendas e sem saber quem é novo, estes dois seriam inventados.
  expect(screen).not.toMatch(/Venda direta|CAC estimado|que já conhec/);
  expect(withBuyers(build(), { flows, reading: 3 }).unknown).toContain("compradores");
  expect(withBuyers(build(), undefined).unknown).toContain("compradores");
});

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-26T15:00:00Z"), toFake: ["Date"] });
  Object.assign(db, { kept: null, saved: [], account: { id: "1", name: "Conta" }, expiresAt: "2027-02-20T00:00:00Z", later: [] });
  delete (globalThis as { metaTraffic?: unknown }).metaTraffic;
  fetchMock.mockReset().mockImplementation(async (url) => Response.json({ data: url.includes("monthly") ? raw.months : [] }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const refuse = (code: number) => Response.json({ error: { code, message: "não" } }, { status: 400 });

it("a leitura só consulta, com a chave no cabeçalho, e segue sem os seguidores se a Meta recusar", async () => {
  fetchMock.mockImplementation(async (url) => (url.includes("instagram_profile_follow") ? refuse(100) : Response.json({ data: url.includes("monthly") ? raw.months.map((item) => ({ ...item, instagram_profile_follow: undefined })) : [] })));
  const month = await readTraffic("1", "2026-12");
  expect(month.total.spent).toBe(100050);
  expect(month.unknown).toContain("seguidores");
  expect(fetchMock.mock.calls.filter(([url]) => url.includes("instagram_profile_follow"))).toHaveLength(1);
  for (const [url, init] of fetchMock.mock.calls) {
    expect(url).not.toContain("chave");
    expect(init?.method).toBeUndefined();
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer chave");
  }
  fetchMock.mockImplementation(async () => Response.json({ data: [{ date_start: day, account_currency: "USD" }] }));
  await expect(readTraffic("1", "2026-12")).rejects.toThrow("USD");
});
it("o mês guardado abre na hora, e a atualização fica para depois", async () => {
  const kept = { accountId: "1", rules: 1, readAt: "2026-12-26T14:55:00Z", data: build() };
  db.kept = kept;
  expect((await getTraffic("p", "2026-12"))?.month?.total.spent).toBe(100050);
  expect([fetchMock.mock.calls.length, db.later.length]).toEqual([0, 0]);
  db.kept = { ...kept, readAt: "2026-12-26T14:30:00Z" };
  await getTraffic("p", "2026-12");
  expect([fetchMock.mock.calls.length, db.later.length]).toEqual([0, 1]);
  await db.later[0]();
  expect(db.saved).toHaveLength(1);
  // Mais de uma hora: espera a leitura nova, e se a Meta falhar fica a guardada, com aviso.
  db.kept = { ...kept, readAt: "2026-12-26T10:00:00Z" };
  expect((await getTraffic("p", "2026-12"))?.month?.readAt).toBe("2026-12-26T15:00:00.000Z");
  expect([db.saved.length, db.later.length]).toEqual([2, 1]);
  fetchMock.mockImplementationOnce(async () => refuse(190));
  const old = await getTraffic("p", "2026-12");
  expect(old).toMatchObject({ month: { readAt: "2026-12-26T10:00:00Z" }, problem: expect.stringContaining("caiu") });
  // Mês fechado e assentado nunca mais é lido.
  db.kept = { ...kept, readAt: "2026-12-05T10:00:00Z" };
  await getTraffic("p", "2026-11");
  expect(db.later).toHaveLength(1);
  // Trocar a conta do projeto invalida o que estava guardado.
  db.kept = { ...kept, accountId: "2" };
  await getTraffic("p", "2026-12");
  expect(db.saved).toHaveLength(3);
});
it("sem conta não aparece, e a falha é dita em português", async () => {
  db.expiresAt = "2026-12-29T00:00:00Z";
  expect((await getTraffic("p", "2026-12"))?.problem).toContain("vence em 3 dias");
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const [code, words] of [[190, "caiu"], [17, "pausa"], [200, "não tem acesso"], [2, "não respondeu"]] as const) {
    fetchMock.mockImplementation(async () => refuse(code));
    expect(await getTraffic("p", "2026-12")).toEqual({ problem: expect.stringContaining(words) });
  }
  db.account = null;
  expect(await getTraffic("p", "2026-12")).toBeUndefined();
});
