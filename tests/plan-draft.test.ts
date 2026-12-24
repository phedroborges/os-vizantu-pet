// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDraft, readDraft, saveDraft } from "@/lib/draft";

describe("rascunho da montagem", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.useRealTimers());
  it("sobrevive a recarregar e diz se o diálogo estava aberto", () => {
    saveDraft("producao:p1", [{ tagId: "reels", count: 4 }]);
    expect(JSON.parse(readDraft("producao:p1")!)).toMatchObject({ open: true, value: [{ tagId: "reels", count: 4 }] });
    saveDraft("producao:p1", [{ tagId: "reels", count: 4 }], false);
    expect(JSON.parse(readDraft("producao:p1")!).open).toBe(false);
  });
  it("não mistura planos e some quando descartado", () => {
    saveDraft("producao:p1", 1);
    expect(readDraft("producao:p2")).toBeNull();
    clearDraft("producao:p1");
    expect(readDraft("producao:p1")).toBeNull();
  });
  it("vence em sete dias e ignora conteúdo ilegível", () => {
    vi.useFakeTimers();
    saveDraft("producao:p1", 1);
    vi.advanceTimersByTime(8 * 24 * 60 * 60 * 1000);
    expect(readDraft("producao:p1")).toBeNull();
    localStorage.setItem("vz-rascunho:ruim", "{");
    expect(readDraft("ruim")).toBeNull();
  });
});
