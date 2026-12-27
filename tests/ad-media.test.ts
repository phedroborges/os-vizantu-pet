import { describe, expect, it } from "vitest";
import { prepareAdTables, previewFor, previewsOf } from "../src/lib/results/ad-media";
import { coverInput } from "../src/lib/results/cover-input";
import type { ResultsReport } from "../src/lib/results/types";
import { monthlyBrief } from "../src/lib/results/monthly-brief";
import type { ServiceReview } from "../src/lib/service/review";
import type { TrafficMonth } from "../src/lib/results/traffic";

describe("Capas de anúncios", () => {
  it("usa a peça, não o nome nem a posição, para reencontrar uma capa", () => {
    const ad = { creative: { id: "ABC", thumbnail_url: "capa", video_url: "video" } };
    const first = previewFor(ad, "dez", "ADS 1");
    expect(first).toMatchObject({ poster: "capa", video: "video" });
    expect(previewFor(ad, "jan", "Outro nome")?.key).toEqual(first?.key);
    expect(previewFor({ creativeId: "DEF" }, "dez", "ADS 1")?.key).not.toEqual(first?.key);
    expect(previewFor({}, "jan", "ADS 1")?.key).not.toEqual(previewFor({}, "dez", "ADS 1")?.key);
    expect(previewFor({}, "jan", "Outros 5 anúncios")).toBeNull();
  });
  it("consome mídia na entrada do relatório, preserva métricas e deixa o vídeo sem capa para extração", () => {
    const report: ResultsReport = {
      period: "Dez",
      sections: [
        {
          title: "Anúncios",
          table: {
            columns: ["Anúncio", "video_url", "Vendas", "creative_id", "image_url"],
            rows: [
              ["A", "video", "3", "1", ""],
              ["B", "", "0", "2", "arte"],
            ],
          },
        },
      ],
    };
    prepareAdTables(report, "relatorio");
    prepareAdTables(report, "relatorio");
    expect(report.sections[0].table?.rows).toEqual([
      ["A", "3"],
      ["B", "0"],
    ]);
    expect(previewsOf(report)).toMatchObject([
      { key: "creative:1", video: "video" },
      { key: "creative:2", poster: "arte" },
    ]);
    expect(previewsOf(report)[0].poster).toBeFalsy();
  });
  it("recusa capa de anúncio alheio ao relatório", async () => {
    const request = (key: string, poster = "data:image/jpeg;base64,/9j/AA==") => {
      const body = JSON.stringify({ key, poster });
      return new Request("https://example.com", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": String(body.length) },
        body,
      });
    };
    const previews = [{ key: "uma" }];
    expect(await coverInput(request("outra"), previews)).toBeUndefined();
    expect(await coverInput(request("uma", "data:text/html,teste"), previews)).toBeUndefined();
    expect(await coverInput(request("uma"), previews)).toMatchObject({ key: "uma" });
  });
  it("limita a cinco itens identificados na versão do cliente sem alterar a lista interna", () => {
    const missing = [2, 3, 1, 4, 1, 5].map((count, i) => ({ count, product: "Item " + i }));
    missing.push({ count: 30, product: "Mandou só a foto, sem dizer o nome" });
    const review = {
      missing,
      grade: 6,
      sales: { cents: 0, count: 0, buyers: 0, priced: 0 },
      criteria: [],
      lost: [],
      sellers: [],
      care: {},
      evidence: { month: "2026-12", categories: [] },
    } as unknown as ServiceReview;
    const result = monthlyBrief("p", review, { days: "Dez" } as TrafficMonth, "fisico");
    const products = result.report.sections.filter((s) => s.title === "Produtos em falta");
    expect(products).toHaveLength(1);
    expect(products[0].bars?.items.map((c) => c.value)).toEqual([5, 4, 3, 2, 1]);
    expect(review.missing.map((c) => c.count)).toEqual([2, 3, 1, 4, 1, 5, 30]);
  });
});
