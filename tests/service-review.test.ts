import { expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { rates } from "@/components/flow-map";
import { ServiceMonth } from "@/components/service-review";
import { demoReview } from "@/app/design-system/os/demo-review";
import { buildReport } from "@/lib/service/report";
import { bestSeller, stars, type ServiceReview } from "@/lib/service/review";

const flow = { channel: "meta_ads", door: "whatsapp" as const, cents: 0, priced: 0 };
it("conversão olha todos que chegaram e o ticket só as vendas com valor", () => {
  const list = [{ ...flow, status: "ganho" as const, count: 4, cents: 30000, priced: 3 }, { ...flow, status: "aberto" as const, count: 16 }];
  expect(rates(list)).toMatchObject({ arrived: 20, sales: 4, conversion: 0.2, ticket: 10000 });
  expect(rates([{ ...flow, status: "aberto", count: 2 }])).toMatchObject({ conversion: 0, ticket: null });
  expect(rates([])).toMatchObject({ arrived: 0, conversion: 0, ticket: null });
});

const seller = (name: string | null, grade: number, conversations: number) => ({ name, grade, conversations, sales: 0, cents: 0, about: "", points: [] });
it("o melhor do mês precisa do nome e do mínimo de conversas", () => {
  expect(bestSeller({ least: 20, sellers: [seller("A", 7, 50), seller("B", 10, 2), seller(null, 9, 90)] })?.name).toBe("A");
  expect(bestSeller({ least: 20, sellers: [seller("B", 10, 2)] })).toBeUndefined();
});
it("a estrela é metade da nota, com uma casa, entre 1 e 5", () => {
  expect([0, 5, 6.4, 7.6, 10].map(stars)).toEqual([1, 2.5, 3.2, 3.8, 5]);
});

const report = buildReport([], { account: "", hours: {}, sale: "conversa" }, Date.parse("2026-12-26T14:00:00Z"));
const page = (review?: ServiceReview) => renderToStaticMarkup(createElement(ServiceMonth, { report, review }));
const empty: ServiceReview = {
  read: 1, sales: { count: 0, priced: 0, cents: 0, buyers: 0, again: 0 }, evaluated: 0, noContext: 0, grade: 0, criteria: [], sellers: [], least: 20, praise: [], lost: [], missing: [],
  care: { unanswered: 0, calledBack: 0, forgotten: 0, promises: 0, broken: 0, complaints: 0, solved: 0, examples: [] },
};
it("sem leitura avisa, e sem dado não sobra cartão vazio", () => {
  expect(page()).toContain("As conversas deste mês ainda não foram lidas");
  // O Relatório é o resumo: o aviso e os achados da leitura ficam só no Físico.
  const summary = renderToStaticMarkup(createElement(ServiceMonth, { report, short: true }));
  expect(summary).toContain("Vendas no WhatsApp");
  expect(summary).not.toContain("lidas</h3>");
  expect(page(empty)).not.toContain("<article");
});
it("mostra o feito e o não feito, e ninguém precisa confirmar venda", () => {
  const html = page({ ...empty, noContext: 12, criteria: [{ label: "Ofereceu algo a mais", met: 3, of: 10 }], sellers: [seller(null, 9, 90), seller("Ana", 7, 30)] });
  expect(html).toContain("Feito em 3");
  expect(html).toContain("Não feito em 7");
  expect(html).toContain("12 conversas ficaram sem avaliar por falta de contexto");
  expect(html).toContain('aria-label="3,5 de 5 estrelas"');
  expect(html.indexOf("Ana")).toBeLessThan(html.indexOf("Sem apresentação"));
  expect(html).not.toContain('<button class="ev-open"');
  expect(html).toContain("Como a nota é feita");
  expect(html).toContain("Como é a conta de ");
});
it("mês sem atendimento não inventa leitura de exemplo", () => {
  expect(demoReview(report)).toBeUndefined();
});
