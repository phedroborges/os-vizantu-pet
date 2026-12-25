import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

// Só o dono liga o Drive, e a volta do Google só vale para quem começou.
let role = "dono";
const finish = vi.fn(async () => grant);
const link = vi.fn(async () => {});
vi.mock("@/lib/authz", () => ({ requireUser: async (roles?: string[]) => (roles && !roles.includes(role) ? NextResponse.json({}, { status: 403 }) : { id: "m", role }), isResponse: (value: unknown) => value instanceof NextResponse }));
const grant = { email: "ana@gmail.com", refreshToken: "permissao" };
const drive = vi.fn(async () => {}), calendar = vi.fn(async () => {}), enter = vi.fn(async () => true);
vi.mock("@/lib/google/oauth", () => ({ GoogleError: class extends Error {}, appUrl: () => "https://sistema.exemplo", googleReady: () => true, finishGoogle: finish, startGoogle: () => ({ url: "https://accounts.google.com/x", state: "estado", verifier: "prova" }) }));
vi.mock("@/lib/drive/connection", () => ({ saveConnection: drive, readConnection: async () => null, removeConnection: async () => {} }));
vi.mock("@/lib/google/calendar", () => ({ saveCalendar: calendar }));
vi.mock("@/lib/google/sign-in", () => ({ signInWithGoogle: enter }));
vi.mock("@/lib/drive/google", () => ({ listDrives: async () => [{ id: "drive-1", name: "Cliente" }] }));
vi.mock("@/lib/drive/store", () => ({ listProjectDrives: async () => ({}), setProjectDrive: link }));
vi.mock("@/lib/storage", () => ({ listProjects: async () => [{ id: "p1" }] }));
beforeEach(() => { role = "dono"; for (const mock of [finish, link, drive, calendar, enter]) mock.mockClear(); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://sistema.exemplo"); });

const back = async (query: string, cookie = "google-volta=drive.estado.prova.Lw") => (await import("@/app/api/google/callback/route")).GET(new NextRequest(`https://sistema.exemplo/api/google/callback?${query}`, { headers: { cookie } }));
const put = async (links: Record<string, string>) => (await import("@/app/api/google/route")).PUT(new NextRequest("https://sistema.exemplo/api/google", { method: "PUT", body: JSON.stringify({ links }) }));

const connect = async (query = "") => (await import("@/app/api/google/connect/route")).GET(new NextRequest(`https://sistema.exemplo/api/google/connect${query}`));

it("a ida guarda o segredo num cookie que a página não lê", async () => {
  const response = await connect();
  expect(response.headers.get("location")).toBe("https://accounts.google.com/x");
  expect(response.headers.get("set-cookie")).toMatch(/google-volta=drive\.estado\.prova\.Lw.*HttpOnly/i);
});
it("a volta só termina com o mesmo estado", async () => {
  expect((await back("code=c&state=estado")).headers.get("location")).toBe("https://sistema.exemplo/configuracoes?aba=integracoes&google=ligado");
  expect(finish).toHaveBeenCalledWith("drive", "c", "prova");
  expect(drive).toHaveBeenCalledWith(grant);
  finish.mockClear();
  expect((await back("code=c&state=outro")).headers.get("location")).toContain("falhou");
  expect((await back("code=c&state=estado", "")).headers.get("location")).toContain("/login?error=google");
  expect((await back("error=access_denied&state=estado")).headers.get("location")).toContain("cancelado");
  expect(finish).not.toHaveBeenCalled();
});
it("quem não é dono liga a própria agenda, mas não o Drive", async () => {
  role = "social_media";
  const { GET, DELETE } = await import("@/app/api/google/route");
  expect((await connect("?para=agenda")).status).toBe(307);
  for (const response of [await connect(), await back("code=c&state=estado"), await GET(), await put({ p1: "drive-1" }), await DELETE()]) expect(response.status).toBe(403);
  // O login da IA não usa o CRM: nem a agenda.
  role = "agente";
  for (const response of [await connect("?para=agenda"), await back("code=c&state=estado", "google-volta=agenda.estado.prova.Lw")]) expect(response.status).toBe(403);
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

it("a agenda vai para quem pediu, sem mexer no Drive", async () => {
  expect((await back("code=c&state=estado", "google-volta=agenda.estado.prova.Lw")).headers.get("location")).toContain("google=agenda-ligado");
  expect(calendar).toHaveBeenCalledWith("m", grant);
  expect(drive).not.toHaveBeenCalled();
});
it("entrar com o Google volta para o link aberto e nunca para fora", async () => {
  const cookie = async (next: string) => (await connect(`?para=entrar&next=${encodeURIComponent(next)}`)).headers.get("set-cookie")!.split(";")[0];
  role = "ninguem";
  expect((await back("code=c&state=estado", await cookie("/tarefas/1"))).headers.get("location")).toBe("https://sistema.exemplo/tarefas/1");
  expect((await back("code=c&state=estado", await cookie("https://ruim.exemplo"))).headers.get("location")).toBe("https://sistema.exemplo/");
  expect((await back("code=c&state=outro", await cookie("/"))).headers.get("location")).toContain("/login?error=google");
  enter.mockResolvedValueOnce(false);
  expect((await back("code=c&state=estado", await cookie("/"))).headers.get("location")).toContain("error=google-conta");
  expect(drive).not.toHaveBeenCalled();
  expect(calendar).not.toHaveBeenCalled();
});
