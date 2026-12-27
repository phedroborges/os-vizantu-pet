import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const image = (size = 30, type = "image/jpeg") => new Response(new Uint8Array(size), { headers: { "content-type": type } });
const thumb = (url = "https://scontent.xx.fbcdn.net/capa.jpg") => Response.json({ thumbnail_url: url });

let token = "teste";
vi.mock("@/lib/meta/connection", () => ({ metaToken: async () => { if (!token) throw new Error("sem conexão"); return token; } }));

describe("Capa buscada na Meta", () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  let metaCovers: typeof import("../src/lib/results/meta-cover").metaCovers;
  beforeEach(async () => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    token = "teste";
    ({ metaCovers } = await import("../src/lib/results/meta-cover"));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sem chave não chama ninguém", async () => {
    token = "";
    expect((await metaCovers(["creative:1"])).size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("traz a capa do criativo e manda a chave só no cabeçalho", async () => {
    fetchMock.mockResolvedValueOnce(thumb()).mockResolvedValueOnce(image());
    const covers = await metaCovers(["creative:12", "dezembro:ADS 1"]);
    expect(covers.get("creative:12")).toMatch(/^data:image\/jpeg;base64,/);
    expect(covers.size).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain("/12?fields=thumbnail_url&thumbnail_width=540");
    expect(fetchMock.mock.calls.every(([url]) => !url.includes("teste"))).toBe(true);
    expect(fetchMock.mock.calls[1][1]?.headers).toBeUndefined();
  });
  it("acha o criativo a partir do anúncio", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ creative: { id: "77" } })).mockResolvedValueOnce(thumb()).mockResolvedValueOnce(image());
    expect((await metaCovers(["ad:5"])).has("ad:5")).toBe(true);
    expect(fetchMock.mock.calls[1][0]).toContain("/77?");
  });
  it("capa pesada demais é pedida menor", async () => {
    fetchMock.mockResolvedValueOnce(thumb()).mockResolvedValueOnce(image(200_000)).mockResolvedValueOnce(thumb()).mockResolvedValueOnce(image());
    expect((await metaCovers(["creative:1"])).size).toBe(1);
    expect(fetchMock.mock.calls[2][0]).toContain("thumbnail_width=360");
  });
  it("capa em PNG vira JPEG", async () => {
    const png = await sharp({ create: { width: 54, height: 96, channels: 3, background: "#7033e6" } }).png().toBuffer();
    fetchMock.mockResolvedValueOnce(thumb()).mockResolvedValueOnce(new Response(new Uint8Array(png), { headers: { "content-type": "image/png" } }));
    expect((await metaCovers(["creative:3"])).get("creative:3")).toMatch(/^data:image\/jpeg;base64,\/9j\//);
  });
  it("recusa outro endereço e outro formato, e não insiste na mesma hora", async () => {
    fetchMock.mockResolvedValueOnce(thumb("https://exemplo.com/capa.jpg"));
    expect((await metaCovers(["creative:1"])).size).toBe(0);
    fetchMock.mockResolvedValueOnce(thumb()).mockResolvedValueOnce(image(30, "text/html"));
    expect((await metaCovers(["creative:2"])).size).toBe(0);
    expect((await metaCovers(["creative:1", "creative:2"])).size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
