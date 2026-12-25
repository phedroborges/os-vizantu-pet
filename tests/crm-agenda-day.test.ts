import { expect, it } from "vitest";
import { fitDay, type DayKind } from "@/lib/crm/agenda-day";

type Item = { id: string; kind: DayKind };
const day = (...kinds: DayKind[]): Item[] => kinds.map((kind, index) => ({ id: `${kind}${index}`, kind }));
const fit = (list: Item[]) => { const { shown, more } = fitDay(list, (item) => item.kind); return [shown.map((item) => item.id).join(" "), more]; };
const many = (count: number): DayKind[] => Array.from({ length: count }, () => "pessoal");

it("cabendo, mostra tudo na ordem da hora", () => {
  expect(fit(day("pessoal", "crm", "equipe", "pessoal"))).toEqual(["pessoal0 crm1 equipe2 pessoal3", 0]);
  expect(fit(day(...many(10)))[1]).toBe(0);
  expect(fit([])).toEqual(["", 0]);
});
it("não cabendo, o CRM fica primeiro, depois a equipe, e o resto vira número", () => {
  expect(fit(day("pessoal", "crm", "pessoal", "crm"))).toEqual(["pessoal0 crm1 pessoal2 crm3", 0]);
  expect(fit(day("pessoal", "crm", "pessoal", "crm", "pessoal"))).toEqual(["pessoal0 crm1 crm3", 2]);
  expect(fit(day("crm", "crm", "crm"))).toEqual(["crm0 crm1", 1]);
  expect(fit(day("crm", ...many(6), "equipe"))).toEqual(["crm0 pessoal1 pessoal2 pessoal3 pessoal4 equipe7", 2]);
  expect(fit(day(...many(11)))[1]).toBe(2);
});
