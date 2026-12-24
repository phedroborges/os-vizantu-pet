// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { Avatar } from "../src/components/avatar";
import { TeamRanking } from "../src/components/team-ranking";
import type { DashboardRankingEntry } from "../src/lib/dashboard-metrics";

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const entry = (patch: Partial<DashboardRankingEntry>): DashboardRankingEntry => ({
  memberId: "m1", name: "Clara Dias", position: 1, score: 84, deliveries: 39, averageMs: 7_200_000, cleanDeliveries: 26,
  reworkRounds: 16, speedScore: 100, volumeScore: 100, qualityScore: 67, ...patch,
});
const show = (patch: Partial<DashboardRankingEntry>, compares = true) => {
  const ranking = { minDeliveries: 3, criacao: { entries: [entry(patch)], warmingUp: [] }, estrategia: { entries: [], warmingUp: [] } };
  act(() => root.render(<TeamRanking ranking={ranking} compares={compares} />));
  return container.textContent!;
};
const previous = { score: 78, deliveries: 30, averageMs: 3_600_000, qualityScore: 56 };

it("mostra a variação da pessoa contra ela mesma", () => {
  expect(show({ previous })).toContain("6 pts a mais que no período anterior");
  expect(container.textContent).toContain("Período anterior: 78 pts · 30 entregas · 1h por entrega · 56% sem refação");
  expect(show({ previous: { ...previous, score: 85 } })).toContain("1 pt a menos que no período anterior");
  expect(show({ previous: { ...previous, score: 84 } })).toContain("mesma nota que no período anterior");
});

it("não inventa comparação quando não há base", () => {
  expect(show({})).toContain("Sem nota no período anterior: menos de 3 entregas.");
  expect(container.textContent).not.toContain("que no período anterior");
  expect(show({}, false)).not.toContain("Sem nota no período anterior");
});

it("a foto que não carrega vira as iniciais, e uma foto nova tenta de novo", () => {
  const render = (url: string) => act(() => root.render(<Avatar name="Clara Dias" imageUrl={url} />));
  render("/a.png");
  act(() => { container.querySelector("img")!.dispatchEvent(new Event("error")); });
  expect(container.querySelector("img")).toBeNull();
  expect(container.textContent).toBe("CD");
  render("/b.png");
  expect(container.querySelector("img")).toBeTruthy();
});
