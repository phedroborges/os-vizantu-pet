import { expect, it } from "vitest";
import { projectSection } from "@/lib/project-overview";
import { reportMonth, resolveResultsView } from "@/lib/results/month";

const today = "2026-12-26";
const month = (period: string, createdAt = "2026-11-03") => reportMonth({ report: { period, sections: [] }, createdAt });

it("abre no mês atual, até hoje", () => {
  expect(resolveResultsView({}, today)).toMatchObject({ month: "2026-12", path: undefined, chosen: false, period: { range: { from: "2026-12-01", to: today } } });
});
it("mês escolhido vai do primeiro ao último dia", () => {
  expect(resolveResultsView({ mes: "2026-11", caminho: "fisico" }, today)).toMatchObject({ month: "2026-11", path: "fisico", chosen: true, period: { range: { from: "2026-11-01", to: "2026-11-30" } } });
  expect(resolveResultsView({ mes: "2024-02" }, today).period.range?.to).toBe("2024-02-29");
});
it("mês que não existe ou não chegou cai no atual", () => {
  for (const mes of ["2026-13", "2027-01", "dezembro"]) expect(resolveResultsView({ mes }, today)).toMatchObject({ month: "2026-12", chosen: false });
});
it("o filtro do atendimento manda no período e o mês acompanha", () => {
  expect(resolveResultsView({ mes: "2026-12", de: "2026-10-05", ate: "2026-10-09" }, today)).toMatchObject({ month: "2026-10", period: { range: { from: "2026-10-05", to: "2026-10-09" } } });
});
it("o link antigo do atendimento abre no Físico", () => {
  expect(projectSection("atendimento", ["informacoes", "resultados"])).toBe("resultados");
  expect(resolveResultsView({ aba: "atendimento" }, today).path).toBe("fisico");
});
it("acha o mês do relatório no texto do período", () => {
  expect(month("Setembro de 2026")).toBe("2026-09");
  expect(month("Outubro a dezembro de 2026")).toBe("2026-12");
  expect(month("Março de 2027")).toBe("2027-03");
  expect(month("01/10/2026 a 31/10/2026")).toBe("2026-10");
  expect(month("Balanço da campanha")).toBe("2026-11");
  expect(month("Sem mês", "2026-12-01T01:00:00Z")).toBe("2026-11");
});
