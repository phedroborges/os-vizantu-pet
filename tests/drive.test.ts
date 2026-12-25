import { beforeEach, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto-secrets";
import { isPrivateFolder, kindOf, monthIndex, sizeLabel, sortEntries, suggestDrive } from "@/lib/drive/files";

const DRIVE = "0Adrive-do-cliente", OTHER = "0Adrive-de-outro";
const FOLDER = "application/vnd.google-apps.folder";
type Row = { id: string; name: string; mimeType: string; parents: string[]; driveId: string; thumbnailLink?: string };
const row = (id: string, name: string, parent: string, mimeType = FOLDER, driveId = DRIVE): Row => ({ id, name, mimeType, parents: [parent], driveId });
const rows = [
  row("pasta-marca", "Gestão de Marca", DRIVE), row("pasta-ano1", "2025", "pasta-marca"), row("pasta-ano2", "2026", "pasta-marca"),
  row("pasta-dez1", "12 - DEZEMBRO", "pasta-ano2"), row("pasta-mar1", "Março", "pasta-ano2"), row("video-final", "Vídeo final.mp4", "pasta-dez1", "video/mp4"),
  row("pasta-docs", "DOCUMENTOS", DRIVE), row("pasta-termos", "Termos", "pasta-docs"), row("contrato-1", "Contrato vídeo.pdf", "pasta-termos", "application/pdf"),
  row("pagina-html", "pagina.html", "pasta-dez1", "text/html"), row("outro-arquivo", "Segredo.png", OTHER, "image/png", OTHER),
];
let calls: { url: URL; headers: Headers; body: string }[] = [];
let saved: Record<string, unknown> | null = null;
let answer: () => Response;
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({ from: () => ({
  select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: saved, error: null }) }) }),
  upsert: async (row: Record<string, unknown>) => { saved = row; return { error: null }; },
  delete: () => ({ eq: async () => { saved = null; return { error: null }; } }),
}) }) }));
beforeEach(() => {
  vi.resetModules();
  calls = [];
  vi.stubEnv("CREDENTIALS_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "sistema");
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "segredo-do-sistema");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://sistema.exemplo");
  delete (globalThis as { googlePass?: unknown }).googlePass;
  saved = { email: "dono@exemplo.test", connected_at: "2026-12-25", refresh_token: encryptSecret("permissao") };
  answer = () => Response.json({ access_token: "passe", expires_in: 3600 });
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    calls.push({ url, headers: new Headers(init?.headers), body: String(init?.body ?? "") });
    if (url.pathname === "/token") return answer();
    if (url.pathname === "/revoke") return new Response(null);
    if (url.searchParams.get("alt") === "media") return new Response("abc", { status: 206, headers: { "content-range": "bytes 0-2/9" } });
    const id = url.pathname.split("/files/")[1];
    if (id) { const found = rows.find((item) => item.id === id); return found ? Response.json(found) : new Response(null, { status: 404 }); }
    const q = url.searchParams.get("q")!;
    const parent = q.match(/^'([^']+)' in parents/)?.[1], text = q.match(/name contains '(.*)' and/)?.[1]?.toLowerCase();
    return Response.json({ files: rows.filter((item) => item.driveId === url.searchParams.get("driveId") && (parent ? item.parents[0] === parent : item.name.toLowerCase().includes(text!))) });
  });
});
const google = () => import("@/lib/drive/google");
const names = (list: { name: string }[]) => list.map((item) => item.name);

it("ordena do jeito da casa e reconhece cada tipo", () => {
  const folders = ["Banco de imagens", "Documentos", "Marca", "Gestão de Marca"].map((name) => ({ name, kind: "pasta" as const }));
  expect(names(sortEntries(folders))).toEqual(["Gestão de Marca", "Marca", "Documentos", "Banco de imagens"]);
  expect(names(sortEntries(["Março", "abril", "Janeiro"].map((name) => ({ name, kind: "pasta" as const }))))).toEqual(["Janeiro", "Março", "abril"]);
  expect(names(sortEntries([{ name: "10.png", kind: "imagem" }, { name: "2.png", kind: "imagem" }, { name: "Assets", kind: "pasta" }, { name: "Zelo", kind: "pasta" }]))).toEqual(["Zelo", "Assets", "2.png", "10.png"]);
  expect(names(sortEntries(["2024", "2026"].map((name) => ({ name, kind: "pasta" as const }))))).toEqual(["2026", "2024"]);
  expect([kindOf("a.psd", "image/vnd.adobe.photoshop"), kindOf("a.ai", "application/pdf"), kindOf("a.mp4", "video/mp4")]).toEqual(["editavel", "editavel", "video"]);
  expect([monthIndex("03 - março"), monthIndex("Maiores")]).toEqual([2, -1]);
  expect([isPrivateFolder("03. Documentos"), isPrivateFolder("Documentos da marca")]).toEqual([true, false]);
  expect([sizeLabel(1.5 * 1024 ** 2), sizeLabel(900), sizeLabel(0)]).toEqual(["1,5 MB", "900 B", ""]);
  expect(suggestDrive("Clínica Pata", [{ id: "1", name: "Outro" }, { id: "2", name: "Clinica Pata Azul" }])?.id).toBe("2");
});
it("quem não vê contratos não chega na pasta Documentos por nenhum caminho", async () => {
  const { openFile, openFolder, searchDrive } = await google();
  expect(names((await openFolder(DRIVE, null, false)).entries)).toEqual(["Gestão de Marca"]);
  expect(names((await openFolder(DRIVE, null, true)).entries)).toEqual(["Gestão de Marca", "DOCUMENTOS"]);
  for (const id of ["pasta-docs", "pasta-termos"]) await expect(openFolder(DRIVE, id, false)).rejects.toMatchObject({ status: 404 });
  await expect(openFile(DRIVE, "contrato-1", false)).rejects.toMatchObject({ status: 404 });
  expect(names(await searchDrive(DRIVE, "vídeo", false))).toEqual(["Vídeo final.mp4"]);
  expect(names(await searchDrive(DRIVE, "vídeo", true))).toHaveLength(2);
});
it("arquivo do drive de outro cliente não abre", async () => {
  const { openFile, openFolder } = await google();
  await expect(openFile(DRIVE, "outro-arquivo", true)).rejects.toMatchObject({ status: 404 });
  await expect(openFolder(DRIVE, OTHER, true)).rejects.toMatchObject({ status: 404 });
  await expect(openFile(DRIVE, "../about", true)).rejects.toMatchObject({ status: 404 });
});
it("abre direto no mês atual, e para onde a pasta existir", async () => {
  const { monthFolder } = await google();
  expect(names((await monthFolder(DRIVE, "2026-12-25", false)).path)).toEqual(["Gestão de Marca", "2026", "12 - DEZEMBRO"]);
  expect(names((await monthFolder(DRIVE, "2026-07-01", false)).path)).toEqual(["Gestão de Marca", "2026"]);
});
it("busca com aspas não muda a pergunta feita ao Google", async () => {
  const { searchDrive } = await google();
  await searchDrive(DRIVE, "d'or\\", true);
  expect(calls.at(-1)!.url.searchParams.get("q")).toBe("name contains 'd\\'or\\\\' and trashed = false");
});
it("o vídeo sai no pedaço pedido, e página HTML só baixa", async () => {
  const { openFile, streamFile } = await google();
  const ask = new Request("https://os.exemplo/", { headers: { range: "bytes=0-2" } });
  const video = await streamFile((await openFile(DRIVE, "video-final", false)).file, ask, false);
  expect([video.status, video.headers.get("content-range"), video.headers.get("content-type")]).toEqual([206, "bytes 0-2/9", "video/mp4"]);
  expect(calls.at(-1)!.headers.get("range")).toBe("bytes=0-2");
  const page = await streamFile((await openFile(DRIVE, "pagina-html", false)).file, ask, false);
  expect(page.headers.get("content-type")).toBe("application/octet-stream");
  expect(page.headers.get("content-disposition")).toMatch(/^attachment/);
  expect(calls.filter(({ url }) => url.pathname === "/token")).toHaveLength(1);
});

const connection = () => import("@/lib/drive/connection");
const oauth = () => import("@/lib/google/oauth");
const idToken = (person: object) => `x.${Buffer.from(JSON.stringify(person)).toString("base64url")}.x`;
it("pede só leitura e guarda a permissão cifrada", async () => {
  const { startGoogle, finishGoogle } = await oauth();
  const { url, state, verifier } = startGoogle("drive");
  const asked = new URL(url).searchParams;
  expect(asked.get("scope")).toBe("openid email https://www.googleapis.com/auth/drive.readonly");
  expect(asked.get("redirect_uri")).toBe("https://sistema.exemplo/api/google/callback");
  expect(asked.get("state")).toBe(state);
  expect(url).not.toContain(verifier);
  answer = () => Response.json({ refresh_token: "permissao-nova", scope: `openid ${asked.get("scope")}`, id_token: idToken({ email: "dono@exemplo.test", email_verified: true, hd: "exemplo.test" }) });
  await (await connection()).saveConnection(await finishGoogle("drive", "codigo", verifier));
  expect(saved!.email).toBe("dono@exemplo.test");
  expect(JSON.stringify(saved)).not.toContain("permissao-nova");
  expect(decryptSecret(String(saved!.refresh_token))).toBe("permissao-nova");
});
it("cada uso pede só a permissão dele", async () => {
  const { startGoogle } = await oauth();
  const scope = (use: "agenda" | "entrar") => new URL(startGoogle(use).url).searchParams;
  expect(scope("entrar").get("scope")).toBe("openid email");
  expect(scope("entrar").get("access_type")).toBeNull();
  expect(scope("agenda").get("scope")).toBe("openid email https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.events.owned");
});
it("sem marcar a permissão na tela do Google, não liga nada", async () => {
  answer = () => Response.json({ refresh_token: "permissao-nova", scope: "openid email", id_token: idToken({}) });
  await expect((await oauth()).finishGoogle("drive", "codigo", "v")).rejects.toThrow("Faltou marcar");
  await expect((await oauth()).finishGoogle("agenda", "codigo", "v")).rejects.toThrow("Faltou marcar");
  // A agenda pede duas: marcar só uma não basta.
  const both = ["calendar.app.created", "calendar.events.owned"].map((name) => `https://www.googleapis.com/auth/${name}`);
  for (const only of both) {
    answer = () => Response.json({ refresh_token: "permissao-nova", scope: `openid email ${only}`, id_token: idToken({}) });
    await expect((await oauth()).finishGoogle("agenda", "codigo", "v")).rejects.toThrow("Faltou marcar");
  }
  answer = () => Response.json({ refresh_token: "permissao-nova", scope: ["openid", ...both].join(" "), id_token: idToken({}) });
  expect((await (await oauth()).finishGoogle("agenda", "codigo", "v")).refreshToken).toBe("permissao-nova");
});
it("só vale o e-mail que o Google garante ser da pessoa", async () => {
  const emailOf = async (person: object) => { answer = () => Response.json({ id_token: idToken(person) }); return (await (await oauth()).finishGoogle("entrar", "codigo", "v")).email; };
  expect(await emailOf({ email: "ana@gmail.com", email_verified: true })).toBe("ana@gmail.com");
  expect(await emailOf({ email: "ana@empresa.test", email_verified: true, hd: "empresa.test" })).toBe("ana@empresa.test");
  expect(await emailOf({ email: "ana@empresa.test", email_verified: true })).toBe("");
  expect(await emailOf({ email: "ana@gmail.com", email_verified: false })).toBe("");
});
it("permissão cancelada no Google vira aviso para conectar de novo", async () => {
  answer = () => Response.json({ error: "invalid_grant" }, { status: 400 });
  await expect((await google()).listDrives()).rejects.toThrow("precisa conectar de novo");
});
it("falha nossa no Google não derruba a conexão de ninguém", async () => {
  answer = () => Response.json({ error: "invalid_client" }, { status: 401 });
  await expect((await google()).listDrives()).rejects.toThrow("não respondeu");
});
it("desconectar apaga aqui e tira a permissão no Google", async () => {
  await (await connection()).removeConnection();
  expect(saved).toBeNull();
  expect(calls.find((call) => call.url.pathname === "/revoke")!.body).toBe("token=permissao");
});
