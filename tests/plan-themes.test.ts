import { describe, expect, it } from "vitest";
import { themeLines, themesProblem } from "@/lib/plan-themes";

describe("temas da montagem", () => {
  it("lê um tema por linha, na ordem, sem contar linha vazia", () => {
    expect(themeLines(" Banho \n\n  Vacina\r\n")).toEqual(["Banho", "Vacina"]);
    expect(themeLines(undefined)).toEqual([]);
  });
  it("diz o problema em vez de descartar tema", () => {
    expect(themesProblem(["a"], 3)).toBeNull();
    expect(themesProblem(["a", "b"], 1)).toBe("São 2 temas para 1 conteúdo.");
    expect(themesProblem(Array(31).fill("a"), 30)).toContain("até 30");
    expect(themesProblem(["a".repeat(201)], 1)).toContain("200 caracteres");
  });
});
