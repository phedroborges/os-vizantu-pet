import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

// Só o dono conecta, e a volta do Google só vale para quem começou.
let role = "dono";
const finish = vi.fn(async () => {});
const link = vi.fn(async () => {});
vi.mock("@/lib/authz", () => ({ requireUser: async (roles?: string[]) => (roles && !roles.includes(role) ? NextResponse.json({}, { status: 403 }) : { id: "m", role }), isResponse: (value: unknown) => value instanceof NextResponse }));
vi.mock("@/lib/drive/connection", () => ({ DriveError: class extends Error {}, finishConnection: finish, googleReady: () => true, readConnection: async () => null, removeConnection: async () => {}, startConnection: () => ({ url: "https://accounts.google.com/x", state: "estado", verifier: "prova" }) }));
vi.mock("@/lib/drive/google", () => ({ listDrives: async () => [{ id: "drive-1", name: "Cliente" }] }));
vi.mock("@/lib/drive/store", () => ({ listProjectDrives: async () => ({}), setProjectDrive: link }));
vi.mock("@/lib/storage", () => ({ listProjects: async () => [{ id: "p1" }] }));
beforeEach(() => { role = "dono"; finish.mockClear(); link.mockClear(); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://sistema.exemplo"); });

const back = async (query: string, cookie = "google-volta=estado.prova") => (await import("@/app/api/google/callback/route")).GET(new NextRequest(`https://sistema.exemplo/api/google/callback?${query}`, { headers: { cookie } }));
const put = async (links: Record<string, string>) => (await import("@/app/api/google/route")).PUT(new NextRequest("https://sistema.exemplo/api/google", { method: "PUT", body: JSON.stringify({ links }) }));

it("a ida guarda o segredo num cookie que a página não lê", async () => {
  const response = await (await import("@/app/api/google/connect/route")).GET();
  expect(response.headers.get("location")).toBe("https://accounts.google.com/x");
  expect(response.headers.get("set-cookie")).toMatch(/google-volta=estado\.prova.*HttpOnly/i);
});
it("a volta só termina com o mesmo estado", async () => {
  expect((await back("code=c&state=estado")).headers.get("location")).toBe("https://sistema.exemplo/configuracoes?aba=drive&google=ligado");
  expect(finish).toHaveBeenCalledWith("c", "prova");
  finish.mockClear();
  expect((await back("code=c&state=outro")).headers.get("location")).toContain("falhou");
  expect((await back("code=c&state=estado", "")).headers.get("location")).toContain("falhou");
  expect((await back("error=access_denied&state=estado")).headers.get("location")).toContain("cancelado");
  expect(finish).not.toHaveBeenCalled();
});
it("quem não é dono não conecta, não vê a lista e não escolhe drive", async () => {
  role = "social_media";
  const { GET, DELETE } = await import("@/app/api/google/route");
  for (const response of [await (await import("@/app/api/google/connect/route")).GET(), await back("code=c&state=estado"), await GET(), await put({ p1: "drive-1" }), await DELETE()]) expect(response.status).toBe(403);
  expect(finish).not.toHaveBeenCalled();
  expect(link).not.toHaveBeenCalled();
});
it("só entra drive da conta conectada, em projeto que existe", async () => {
  expect((await put({ p1: "drive-de-fora" })).status).toBe(400);
  expect((await put({ p9: "drive-1" })).status).toBe(400);
  expect(link).not.toHaveBeenCalled();
  expect((await put({ p1: "drive-1" })).status).toBe(200);
  expect((await put({ p1: "" })).status).toBe(200);
  expect(link.mock.calls).toEqual([["p1", { id: "drive-1", name: "Cliente" }], ["p1", null]]);
});
