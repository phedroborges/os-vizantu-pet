import { afterEach, describe, expect, it, vi } from "vitest";
import { listDriveMedia, parseDriveLink, streamDriveVideo } from "../src/lib/drive-media";

const folder = "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp?usp=sharing&resourcekey=0-chave";
const file = (id: string, name: string, mimeType: string) => ({ id, name, mimeType });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("material da pasta do Drive", () => {
  it("reconhece pasta e arquivo, e recusa endereço de fora", () => {
    expect(parseDriveLink(folder)).toEqual({ type: "folder", id: "1AbCdEfGhIjKlMnOp", resourceKey: "0-chave" });
    expect(parseDriveLink("https://drive.google.com/drive/u/1/folders/1AbCdEfGhIjKlMnOp")).toEqual({ type: "folder", id: "1AbCdEfGhIjKlMnOp" });
    expect(parseDriveLink("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view")).toEqual({ type: "file", id: "1AbCdEfGhIjKlMnOp" });
    for (const bad of ["https://exemplo.com/folders/1AbCdEfGhIjKlMnOp", "https://drive.google.com/drive/folders/a'b", "texto", ""]) expect(parseDriveLink(bad)).toBeNull();
  });
  it("traz artes e vídeos na ordem das telas e ignora o resto", async () => {
    vi.stubEnv("GOOGLE_DRIVE_API_KEY", "chave-de-teste");
    const fetchMock = vi.fn(async (...args: [string, RequestInit]) => { void args; return Response.json({ files: [file("f10", "10.png", "image/png"), file("f2", "2.png", "image/png"), file("fv", "reels.mp4", "video/mp4"), file("fp", "arte.psd", "application/x-photoshop")] }); });
    vi.stubGlobal("fetch", fetchMock);
    const media = await listDriveMedia(folder);
    expect(media.map((item) => [item.name, item.kind])).toEqual([["2.png", "image"], ["10.png", "image"], ["reels.mp4", "video"]]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(url).searchParams.get("q")).toBe("'1AbCdEfGhIjKlMnOp' in parents and trashed = false");
    // A chave vai no cabeçalho: endereço fica em log.
    expect(url).not.toContain("chave-de-teste");
    expect(JSON.stringify(media)).not.toContain("chave-de-teste");
    expect(init.headers).toMatchObject({ "X-Goog-Api-Key": "chave-de-teste", "X-Goog-Drive-Resource-Keys": "1AbCdEfGhIjKlMnOp/0-chave" });
  });
  it("no carrossel, busca as telas na subpasta images e nunca mostra Assets", async () => {
    vi.stubEnv("GOOGLE_DRIVE_API_KEY", "chave-de-teste");
    const dir = "application/vnd.google-apps.folder";
    const inside: Record<string, unknown[]> = {
      "1AbCdEfGhIjKlMnOp": [file("pasta-assets", "Assets", dir), file("pasta-images", "images", dir)],
      "pasta-images": [file("t2", "2.png", "image/png"), file("t1", "1.png", "image/png")],
      "pasta-assets": [file("cru", "foto crua.png", "image/png")],
    };
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { const id = new URL(url).searchParams.get("q")!.split("'")[1]; asked.push(id); return Response.json({ files: inside[id] }); }));
    expect((await listDriveMedia(folder)).map((item) => item.name)).toEqual(["1.png", "2.png"]);
    expect(asked).toEqual(["1AbCdEfGhIjKlMnOp", "pasta-images"]);
    inside["1AbCdEfGhIjKlMnOp"].pop();
    expect(await listDriveMedia(folder)).toEqual([]);
  });
  it("entrega o vídeo em pedaços, só o que está na pasta e sem mostrar a chave", async () => {
    vi.stubEnv("GOOGLE_DRIVE_API_KEY", "chave-de-teste");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const link = "https://drive.google.com/drive/folders/1PastaDoVideo";
    let status = 206;
    const fetchMock = vi.fn(async (...args: [string, RequestInit]) => args[0].includes("alt=media")
      ? new Response(status === 206 ? "abc" : null, { status, headers: { "content-type": "video/mp4", "content-range": "bytes 0-2/9", "x-guploader": "interno" } })
      : Response.json({ files: [file("video-final", "FINAL.mp4", "video/mp4"), file("arte", "capa.png", "image/png")] }));
    vi.stubGlobal("fetch", fetchMock);
    const ask = (id: string) => streamDriveVideo(link, id, new Request("http://portal/video", { headers: { range: "bytes=0-2" } }));
    const response = await ask("video-final");
    expect([response.status, await response.text(), response.headers.get("content-range")]).toEqual([206, "abc", "bytes 0-2/9"]);
    expect(response.headers.get("x-guploader")).toBeNull();
    expect(fetchMock.mock.calls[1][0]).not.toContain("chave-de-teste");
    expect(fetchMock.mock.calls[1][1].headers).toMatchObject({ Range: "bytes=0-2" });
    // Arquivo de outra pasta e arte não saem por aqui.
    expect((await ask("video-de-outro-cliente")).status).toBe(404);
    expect((await ask("arte")).status).toBe(404);
    expect(fetchMock.mock.calls.filter(([url]) => url.includes("alt=media"))).toHaveLength(1);
    status = 403;
    expect((await ask("video-final")).status).toBe(502);
  });
  it("sem chave, sem permissão ou fora do ar, devolve vazio para o portal usar o botão", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GOOGLE_DRIVE_API_KEY", "");
    expect(await listDriveMedia(folder)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("GOOGLE_DRIVE_API_KEY", "x");
    fetchMock.mockResolvedValueOnce(new Response("", { status: 404 }));
    expect(await listDriveMedia(folder)).toEqual([]);
    fetchMock.mockRejectedValueOnce(new Error("rede"));
    expect(await listDriveMedia(folder)).toEqual([]);
  });
});
