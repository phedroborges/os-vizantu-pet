import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const { auth, read, login, logout, open } = vi.hoisted(() => ({
  auth: vi.fn(),
  read: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  open: vi.fn(),
}));
vi.mock("@/lib/authz", () => ({
  requireUser: auth,
  isResponse: (value: unknown) => value instanceof NextResponse,
  podeAbrirProjeto: (user: { projects: string[] }, project: string) => user.projects.includes(project),
}));
vi.mock("@/lib/storage", () => ({ readCredentialSecret: read }));
vi.mock("@/lib/crypto-secrets", () => ({ decryptSecret: open, MissingSecretKeyError: Error }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { signInWithPassword: login, signOut: logout } }),
}));
import { POST } from "@/app/api/credentials/[id]/reveal/route";
const request = (password?: string) =>
  POST(
    new NextRequest("http://localhost/api/credentials/exemplo/reveal", {
      method: "POST",
      body: JSON.stringify({ email: "ignored@example.invalid", password }),
    }),
    { params: Promise.resolve({ id: "exemplo" }) },
  );
let id = "";
beforeEach(() => {
  vi.clearAllMocks();
  id = crypto.randomUUID();
  auth.mockResolvedValue({ id, email: "own@example.invalid", projects: ["p1"] });
  read.mockResolvedValue({ projectId: "p1", secret: "test-only" });
  login.mockResolvedValue({ data: { user: { id }, session: {} }, error: null });
  logout.mockResolvedValue({ error: null });
  open.mockReturnValue("demo");
});
it("exige autenticação, projeto e senha antes de abrir o cofre", async () => {
  auth.mockResolvedValueOnce(NextResponse.json({}, { status: 401 }));
  expect((await request()).status).toBe(401);
  expect(read).not.toHaveBeenCalled();
  read.mockResolvedValueOnce({ projectId: "p2" });
  expect((await request("test")).status).toBe(403);
  expect((await request()).status).toBe(400);
  expect(login).not.toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
});
it("falha com senha incorreta, outra identidade ou indisponibilidade", async () => {
  login.mockResolvedValueOnce({ error: { status: 400 } });
  expect((await request("test")).status).toBe(403);
  login.mockResolvedValueOnce({ data: { session: {}, user: { id: "other" } } });
  expect((await request("test")).status).toBe(403);
  login.mockRejectedValueOnce(new Error("unavailable"));
  expect((await request("test")).status).toBe(503);
  expect(open).not.toHaveBeenCalled();
});
it("confirma o próprio login a cada consulta, encerra a sessão temporária e evita cache", async () => {
  for (let i = 0; i < 2; i++) {
    const response = await request("test");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ secret: "demo" });
  }
  expect(login).toHaveBeenCalledTimes(2);
  expect(login).toHaveBeenCalledWith({ email: "own@example.invalid", password: "test" });
  expect(logout).toHaveBeenCalledWith({ scope: "local" });
});
it("respeita o limite de tentativas por usuário", async () => {
  login.mockResolvedValue({ error: { status: 400 } });
  for (let i = 0; i < 5; i++) expect((await request("test")).status).toBe(403);
  expect((await request("test")).status).toBe(429);
  expect(login).toHaveBeenCalledTimes(5);
  expect(open).not.toHaveBeenCalled();
});
