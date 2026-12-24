import { describe, expect, it, vi } from "vitest";
import { mutateFinance, validateRates } from "../src/lib/finance/storage";
import { DEFAULT_SETTINGS } from "../src/lib/finance/types";
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({}) }));
const { rates } = DEFAULT_SETTINGS;
describe("entrada de dados do financeiro", () => {
  it("aceita a tabela de preços e mantém sem pacote o que não tem pacote", () => {
    expect(validateRates({ ...rates, manual: { unit: 40000, pack: 1 } }).manual).toEqual({ unit: 40000, pack: null });
  });
  it.each([{ unit: 0, pack: 28000 }, { unit: 70.5, pack: 28000 }, { unit: 7000, pack: 0 }, { unit: 7000, pack: null }, undefined])("recusa preço inválido %s", (reels) => {
    expect(() => validateRates({ ...rates, reels })).toThrow();
  });
  it.each(["entry", "settings", "salary", "block", "production"])("não aceita mais a ação antiga %s", async (action) => {
    await expect(mutateFinance({ action }, "owner")).rejects.toThrow("inválida");
  });
});
