import { describe, expect, it } from "vitest";
import { batchMessage, runBatch } from "../src/lib/run-batch";

describe("ações em várias tarefas", () => {
  it("uma falha não para as outras e volta com o motivo", async () => {
    const result = await runBatch(["a", "b", "c", "d"], 2, async (id) => {
      if (id === "c") throw new Error("rede");
      return id === "b" ? "Plano encerrado." : "";
    });
    expect(result.ok.sort()).toEqual(["a", "d"]);
    expect([...result.failed]).toEqual(expect.arrayContaining([["b", "Plano encerrado."], ["c", "Sem conexão."]]));
    expect(batchMessage(result, "alterada")).toBe("2 tarefas alteradas. 2 tarefas não foram: Plano encerrado. E mais 1 motivo.");
  });
  it("com limite 1, segue a ordem da lista", async () => {
    const seen: string[] = [];
    await runBatch(["1", "2", "3"], 1, async (id) => { seen.push(id); return ""; });
    expect(seen).toEqual(["1", "2", "3"]);
  });
});
