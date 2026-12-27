import { describe, expect, it } from "vitest";
import { prepareAdTables, previewFor, previewsOf } from "../src/lib/results/ad-media";
import { coverInput } from "../src/lib/results/cover-input";
import type { ResultsReport } from "../src/lib/results/types";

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
});
