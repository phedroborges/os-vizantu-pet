import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

// Só o dono liga a Meta, a volta só vale para quem começou, e a chave nunca vai no endereço.
let role = "dono";
const save = vi.fn(async () => {}), link = vi.fn(async () => {}), remove = vi.fn(async () => {});
vi.mock("@/lib/authz", () => ({ requireUser: async (roles?: string[]) => (roles && !roles.includes(role) ? NextResponse.json({}, { status: 403 }) : { id: "m", role }), isResponse: (value: unknown) => value instanceof NextResponse }));
vi.mock("@/lib/meta/connection", () => ({ saveMetaConnection: save, removeMetaConnection: remove, readMetaConnection: async () => null, metaToken: async () => "chave" }));
vi.mock("@/lib/meta/store", () => ({ listProjectAdAccounts: async () => ({}), setProjectAdAccount: link }));
vi.mock("@/lib/storage", () => ({ listProjects: async () => [{ id: "p1" }] }));

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
let status = "granted";
beforeEach(() => {
  role = "dono"; status = "granted";
  for (const mock of [save, link, remove]) mock.mockClear();
  fetchMock.mockReset().mockImplementation(async (url) => {
    if (url.includes("oauth/access_token")) return Response.json({ access_token: "longa", expires_in: 5_183_944 });
    if (url.includes("me/permissions")) return Response.json({ data: [{ permission: "ads_read", status }] });
    if (url.includes("me/adaccounts")) return Response.json(url.includes("after=B") ? { data: [{ account_id: "22", name: "Outra" }] } : { data: [{ account_id: "11", name: "Cliente" }], paging: { next: "https://graph.facebook.com/x?access_token=chave", cursors: { after: "B" } } });
    return Response.json({ name: "Ana" });
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://sistema.exemplo");
  vi.stubEnv("META_APP_ID", "123"); vi.stubEnv("META_APP_SECRET", "segredo");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const back = async (query: string, cookie = "meta-volta=estado") => (await import("@/app/api/meta/callback/route")).GET(new NextRequest(`https://sistema.exemplo/api/meta/callback?${query}`, { headers: { cookie } }));
const put = async (links: Record<string, string>) => (await import("@/app/api/meta/route")).PUT(new NextRequest("https://sistema.exemplo/api/meta", { method: "PUT", body: JSON.stringify({ links }) }));
const connect = async () => (await import("@/app/api/meta/connect/route")).GET();

it("a ida pede só leitura e guarda o estado num cookie que a página não lê", async () => {
  const response = await connect();
  const url = new URL(response.headers.get("location")!);
  expect(url.origin + url.pathname).toBe("https://www.facebook.com/v27.0/dialog/oauth");
  expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: "123", scope: "ads_read", redirect_uri: "https://sistema.exemplo/api/meta/callback" });
  expect(url.href).not.toContain("segredo");
  expect(response.headers.get("set-cookie")).toMatch(new RegExp(`meta-volta=${url.searchParams.get("state")}.*HttpOnly`, "i"));
  vi.stubEnv("META_APP_SECRET", "");
  expect((await connect()).status).toBe(409);
});
it("a volta guarda a chave longa e o prazo, e só com o mesmo estado", async () => {
  expect((await back("code=c&state=estado")).headers.get("location")).toBe("https://sistema.exemplo/configuracoes?aba=integracoes&meta=ligado");
  const [grant] = save.mock.calls[0] as unknown as [{ name: string; token: string; expiresAt: string }];
  expect(grant).toMatchObject({ name: "Ana", token: "longa" });
  expect(Math.round((Date.parse(grant.expiresAt) - Date.now()) / 86_400_000)).toBe(60);
  expect(fetchMock.mock.calls.every(([url]) => !/longa|segredo/.test(url))).toBe(true);
  save.mockClear();
  for (const response of [await back("code=c&state=outro"), await back("code=c&state=estado", "")]) expect(response.headers.get("location")).toContain("meta=falhou");
  expect((await back("error=access_denied")).headers.get("location")).toContain("meta=cancelado");
  status = "declined";
  expect((await back("code=c&state=estado")).headers.get("location")).toContain("meta=falhou");
  expect(save).not.toHaveBeenCalled();
});
it("quem não é dono não liga, não vê, não escolhe e não desliga", async () => {
  role = "gestor";
  const { GET, DELETE } = await import("@/app/api/meta/route");
  for (const response of [await connect(), await back("code=c&state=estado"), await GET(), await put({ p1: "11" }), await DELETE()]) expect(response.status).toBe(403);
  for (const mock of [save, link, remove]) expect(mock).not.toHaveBeenCalled();
});
it("só entra conta que a pessoa enxerga, em projeto que existe", async () => {
  expect((await put({ p1: "99" })).status).toBe(400);
  expect((await put({ p9: "11" })).status).toBe(400);
  expect(link).not.toHaveBeenCalled();
  // A segunda conta só aparece na segunda página.
  expect((await put({ p1: "22" })).status).toBe(200);
  expect((await put({ p1: "" })).status).toBe(200);
  expect(link.mock.calls).toEqual([["p1", { id: "22", name: "Outra" }], ["p1", null]]);
  expect(fetchMock.mock.calls.every(([url]) => !url.includes("access_token="))).toBe(true);
});
