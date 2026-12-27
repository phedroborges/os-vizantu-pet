import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { TrafficMonth } from "@/components/traffic-month";
import { chartStep, each, stageTotals, trafficMoney, type TrafficMonth as Month } from "@/lib/results/traffic";
import { buildReport, type ServiceContact } from "@/lib/service/report";

const numbers = { spent: 0, reach: 0, views: 0, followers: 0, conversations: 0, reactions: 0 };
const total = { ...numbers, spent: 100000, reach: 20000, impressions: 0, clicks: 0, finished: 0, visits: 0, comments: 0, shares: 0, saves: 0, engagement: 0 };
const campaign = { name: "", active: true, stage: "topo" as const, spent: 20000, reach: 0, views: 10, visits: 100, followers: 50, conversations: 3 };
const month = {
  total,
  campaigns: [campaign, { ...campaign, stage: "fundo" as const, spent: 80000, followers: 9, conversations: 40 }],
  buyers: { contacts: 30, people: 10, fresh: 4, sales: 12, priced: 8, cents: 76000 },
  customers: { people: 100, again: 25, sales: 150, priced: 120, cents: 960000, valued: 80, since: "" },
};
it("CAC usa a verba toda, e o custo por conversa e por seguidor só a verba de cada um", () => {
  expect(trafficMoney(month)).toEqual({ cac: 10000, freshCac: 25000, perConversation: 2000, perFollower: 400, perThousand: 5000, ltv: 12000, ticket: 8000, again: 0.25, toPay: 1.25, back: 0.76 });
  expect(stageTotals(month, "topo")).toEqual({ spent: 20000, views: 10, visits: 100, followers: 50, conversations: 3 });
});
it("sem comprador e sem gasto, nada é dividido por zero", () => {
  const none = { total: { ...total, spent: 0, reach: 0 }, campaigns: [], buyers: { contacts: 0, people: 0, fresh: 0, sales: 0, priced: 0, cents: 0 }, customers: { people: 0, again: 0, sales: 0, priced: 0, cents: 0, valued: 0, since: "" } };
  expect(new Set(Object.values(trafficMoney(none)))).toEqual(new Set([null]));
  expect([each(1000, 4), each(1000, 0)]).toEqual([250, null]);
});
it("quatro degraus do gráfico cobrem o maior valor, sempre em número inteiro", () => {
  for (const most of [0, 1, 7, 9, 91, 199, 1584, 1700.08, 59956]) {
    expect(chartStep(most) * 4).toBeGreaterThanOrEqual(most);
    expect(Number.isInteger(chartStep(most))).toBe(true);
  }
  expect([chartStep(7), chartStep(199), chartStep(59956)]).toEqual([2, 50, 20000]);
});
it("a tela abre com o mês cheio, resumida e sem dado nenhum", () => {
  const full: Month = {
    ...month, source: "Meta Ads", days: "1 a 26 de dezembro", total: { ...total, impressions: 80000, views: 9000, visits: 120, followers: 59, conversations: 43, reactions: 5 },
    channels: [{ ...numbers, id: "instagram", name: "Instagram", spent: 90000, conversations: 40 }], ads: [], profile: [],
    months: [{ ...numbers, label: "Novembro", followers: 10 }, { ...numbers, label: "Dezembro", followers: 59, partial: true }], daily: [], ages: [{ label: "25–34", women: 30, men: 6 }], notes: ["Nota"],
  };
  const text = renderToStaticMarkup(createElement(TrafficMonth, { month: full }));
  for (const piece of ["pessoas alcançadas", "33% compraram", "Custo por comprador", "Receita média por cliente", "1,3 compra", "Mês a mês", "ainda não acabou", "Quem conversou"]) expect(text).toContain(piece);
  expect(renderToStaticMarkup(createElement(TrafficMonth, { month: full, short: true }))).not.toContain("Mês a mês");
  const empty: Month = { ...full, total: { ...total, spent: 0, reach: 0 }, campaigns: [], channels: [], months: [], ages: [], notes: [], buyers: { contacts: 0, people: 0, fresh: 0, sales: 0, priced: 0, cents: 0 }, customers: { people: 0, again: 0, sales: 0, priced: 0, cents: 0, valued: 0, since: "" } };
  const blank = renderToStaticMarkup(createElement(TrafficMonth, { month: empty }));
  expect(blank).not.toMatch(/<article|NaN|Infinity/);
});
it("card do canal mostra as vendas dele e diz quantas não dá para separar", () => {
  const channel = { ...numbers, spent: 100, conversations: 5 };
  const full: Month = { ...month, source: "", days: "", ads: [], profile: [], months: [], daily: [], ages: [], notes: [], channels: [
    { ...channel, id: "instagram", name: "Instagram", sales: { count: 5, priced: 4, cents: 34000 } }, { ...channel, id: "whatsapp", name: "Status do WhatsApp", sales: { count: 1, priced: 0, cents: 0 } }] };
  const text = renderToStaticMarkup(createElement(TrafficMonth, { month: full }));
  for (const piece of ["Vendido (valor em 4 de 5)", "valor não aparece", "Mais 6 vendas vieram do Instagram ou do Facebook"]) expect(text).toContain(piece);
  const plain = renderToStaticMarkup(createElement(TrafficMonth, { month: { ...full, channels: full.channels.map((item) => ({ ...item, sales: undefined })) } }));
  expect(plain).not.toContain("não dá para saber de qual");
});
it("quem comprou várias vezes não infla o ticket médio", () => {
  const at = "2026-12-10T14:00:00Z";
  const contact: ServiceContact = { id: "1", source: "meta", bought: true, first: at, last: at, changed: null, cents: 30000, priced: 3, items: [], whole: true };
  const report = buildReport([contact], { account: "", hours: {}, sale: "conversa" }, Date.parse("2026-12-26T14:00:00Z"));
  expect(report.flows).toEqual([expect.objectContaining({ channel: "meta_ads", status: "ganho", count: 1, cents: 30000, priced: 3 })]);
});
