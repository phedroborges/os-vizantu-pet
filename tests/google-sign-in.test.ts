import { beforeEach, expect, it, vi } from "vitest";

// Entrar com o Google nunca cria conta: só abre a de um membro ativo.
let logins: Record<string, string> = {};
const generateLink = vi.fn(async () => ({ data: { properties: { hashed_token: "prova" } }, error: null }));
const verifyOtp = vi.fn(async () => ({ error: null as { message: string } | null }));
const members = [{ id: "m1", email: "Ana@Gmail.com" }, { id: "m2", email: "semlogin@gmail.com" }, { id: "m3", email: "trocou@gmail.com" }];
vi.mock("@/lib/supabase/server-client", () => ({ createClient: async () => ({ auth: { verifyOtp } }) }));
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({
  from: () => ({ select: () => ({ eq: async (field: string, value: unknown) => ({ data: field === "active" && value === true ? members : [], error: null }) }) }),
  auth: { admin: { generateLink, getUserById: async (id: string) => ({ data: { user: logins[id] ? { email: logins[id] } : null } }) } },
}) }));
beforeEach(() => { logins = { m1: "ana@gmail.com", m3: "antigo@gmail.com" }; generateLink.mockClear(); verifyOtp.mockClear(); vi.stubEnv("VIZANTU_ACESSO", "todos"); });
const enter = async (email: string) => (await import("@/lib/google/sign-in")).signInWithGoogle(email);

it("abre a conta do membro, sem ligar para maiúsculas", async () => {
  expect(await enter("ana@gmail.com")).toBe(true);
  expect(generateLink).toHaveBeenCalledWith({ type: "magiclink", email: "ana@gmail.com" });
  expect(verifyOtp).toHaveBeenCalledWith({ type: "magiclink", token_hash: "prova" });
});
it("quem não é membro, não tem login ou trocou de e-mail fica de fora", async () => {
  for (const email of ["", "estranho@gmail.com", "semlogin@gmail.com", "trocou@gmail.com"]) expect(await enter(email), email).toBe(false);
  expect(generateLink).not.toHaveBeenCalled();
});
it("antes de liberar para a equipe, só entra quem está na lista", async () => {
  vi.stubEnv("VIZANTU_ACESSO", "dono@empresa.test");
  expect(await enter("ana@gmail.com")).toBe(false);
  expect(generateLink).not.toHaveBeenCalled();
});
it("falha do banco de logins não vira entrada", async () => {
  verifyOtp.mockResolvedValueOnce({ error: { message: "vencido" } });
  await expect(enter("ana@gmail.com")).rejects.toThrow("vencido");
});
