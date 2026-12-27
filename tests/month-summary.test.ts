import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MonthSummary } from "@/components/month-summary";
import { monthSummary, summaryReport } from "@/lib/results/summary";
import type { TrafficMonth } from "@/lib/results/traffic";
import type { ServiceReport } from "@/lib/service/analysis";
import type { ServiceReview } from "@/lib/service/review";

const report = {
  period: "1 a 20 de dezembro", conversations: 40, reading: 0, sale: "conversa", total: { conversations: 30, ads: 5 },
  summary: { sold: 9, attendances: 50, messages: 600, firstReply: 3 },
} as unknown as ServiceReport;
const seller = (name: string | null, grade: number, conversations: number) => ({ name, grade, conversations, sales: 4, cents: 1000, about: "", points: [{ good: false, text: "PRIVADO: falta algo" }, { good: true, text: "Explica bem" }] });
const review = {
  read: 41, evaluated: 45, grade: 6, least: 20, noContext: 0, praise: [{ quote: "PRIVADO" }], care: {},
  sales: { count: 10, priced: 8, cents: 80000, buyers: 9, again: 1 },
  criteria: [["A", 30], ["B", 27], ["C", 24], ["D", 9], ["E", 6], ["F", 3]].map(([label, met]) => ({ label, met, of: 30 })).concat({ label: "Raro", met: 0, of: 2 }),
  sellers: [seller("Lia", 7, 25), seller("Rui", 9, 3), seller("Bia", 8, 30), seller(null, 5, 10)],
  lost: [{ label: "Preço", count: 1, fix: "Mostrar opções." }, { label: "Sem retorno", count: 3, quote: "PRIVADO", fix: "Chamar de novo." }],
  missing: [{ product: "Mandou só a foto", count: 30 }, ...[2, 3, 1, 4].map((count, i) => ({ count, product: "Item " + i }))],
} as unknown as ServiceReview;
const numbers = { spent: 10000, reach: 5000, views: 1, followers: 0, conversations: 20, reactions: 1 };
const ad = (name: string, sales: number, conversations: number) => ({ name, sales, conversations, priced: sales, cents: sales * 1000, spent: 500 });
const traffic = {
  days: "1 a 20 de dezembro", source: "Meta Ads", total: numbers, campaigns: [{ stage: "fundo", ...numbers }],
  channels: [{ id: "instagram", name: "Instagram", ...numbers, conversations: 15, sales: { count: 2, priced: 1, cents: 1000 } }],
  ads: [ad("Um", 0, 9), ad("Dois", 1, 3), ad("Três", 3, 2)],
  buyers: { contacts: 12, people: 4, fresh: 1, sales: 4, priced: 2, cents: 15000 }, customers: { people: 0, cents: 0, priced: 0, valued: 0, again: 0 }, notes: [],
} as unknown as TrafficMonth;
const full = monthSummary({ month: "2026-12", report, review, traffic })!;
const html = (summary = full) => renderToStaticMarkup(createElement(MonthSummary, { summary }));

it("resume tráfego e físico com os números da leitura", () => {
  expect(full.store?.numbers.map((item) => item.value).slice(0, 3)).toEqual(["R$ 800,00", "10", "R$ 100,00"]);
  expect(full.traffic?.numbers.at(-1)).toEqual({ label: "Vendido pelos anúncios", value: "R$ 150,00", detail: "R$ 1,50 para cada R$ 1 investido, com valor em 2 de 4 vendas" });
  expect(full.traffic?.ads.map((item) => item.name)).toEqual(["Três", "Dois"]);
  expect(full.next).toEqual(["Sem retorno: chamar de novo.", "Preço: mostrar opções."]);
});
it("a equipe vem do melhor para o menor, e quem tem poucas conversas fica sem nota", () => {
  expect(full.team?.people.map((item) => [item.name, item.best, item.grade])).toEqual([["Bia", true, 8], ["Lia", false, 7], ["Rui", false, null]]);
  expect(full.team?.unnamed).toContain("4 das 10 vendas");
});
it("a qualidade não repete critério nem usa o que quase não aconteceu", () => {
  expect(full.quality?.good.map((item) => item.label)).toEqual(["A", "B", "C"]);
  expect(full.quality?.gaps.map((item) => item.label)).toEqual(["F", "E", "D"]);
  expect(full.quality?.missing).toEqual(["Item 3 (4 pedidos)", "Item 1 (3 pedidos)", "Item 0 (2 pedidos)"]);
});
it("tela e PDF levam os mesmos números, sem frase de cliente nem ponto fraco de ninguém", () => {
  const pdf = JSON.stringify(summaryReport("p", full, "2026-12-20"));
  for (const { value, label } of [...full.traffic!.numbers, ...full.store!.numbers]) {
    expect(html()).toContain(value);
    expect(pdf).toContain(label);
    expect(pdf).toContain(value);
  }
  expect(html() + pdf).not.toContain("PRIVADO");
});
it("cliente sem leitura, sem anúncio ou sem nada", () => {
  const plain = monthSummary({ month: "2026-12", report })!;
  expect(plain.store?.numbers[0]).toMatchObject({ label: "Vendas na conversa", value: "9" });
  expect(html(plain)).not.toMatch(/undefined|NaN|<h3>A equipe|Qualidade/);
  expect(summaryReport("p", plain, "2026-12-20").report.nextSteps).toEqual([]);
  const live = monthSummary({ month: "2026-12", traffic: { ...traffic, unknown: ["compradores", "vendas por anúncio"], channels: [] } })!;
  expect(live.traffic?.numbers.map((item) => item.label)).toEqual(["Investido", "Pessoas alcançadas", "Conversas"]);
  expect(live.traffic?.ads[0]).toMatchObject({ name: "Um", result: "9 conversas" });
  expect(html(live)).not.toMatch(/undefined|NaN/);
  expect(monthSummary({ month: "2026-12" })).toBeNull();
});
