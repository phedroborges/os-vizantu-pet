import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

// Entrada e acesso: link de senha, conta desligada e banco que falha.
const { verifyOtp, getUser, claims } = vi.hoisted(() => ({ verifyOtp: vi.fn(), getUser: vi.fn(), claims: vi.fn() }));
vi.mock("@/lib/supabase/server-client", () => ({ createClient: async () => ({ auth: { verifyOtp, getUser } }) }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims: claims } }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`vai para ${to}`); } }));

type Row = Record<string, string | boolean>;
let tables: Record<string, Row[]> = {}, broken = "", steps: string[] = [];
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({ from: (name: string) => {
  let rows = tables[name] ?? [], work = () => {};
  const fails = (what: string) => broken === name || broken === `${name}.${what}`;
  let kind = "ler";
  const query = {
    select: () => query,
    eq: (key: string, value: string) => { rows = rows.filter((row) => row[key] === value); return query; },
    match: (keys: Row) => { rows = rows.filter((row) => Object.entries(keys).every(([key, value]) => row[key] === value)); return query; },
    not: (key: string, _: string, list: string) => { const out = list.slice(1, -1).split(","); rows = rows.filter((row) => !out.includes(String(row[key]))); return query; },
    upsert: (more: Row[]) => { kind = "por"; work = () => { for (const row of more) if (!tables[name].some((old) => JSON.stringify(old) === JSON.stringify(row))) tables[name].push(row); }; return query; },
    delete: () => { kind = "tirar"; work = () => { tables[name] = tables[name].filter((row) => !rows.includes(row)); }; return query; },
    maybeSingle: async () => (fails(kind) ? { data: null, error: { message: "banco fora" } } : { data: rows[0] ?? null, error: null }),
    then: (done: (value: unknown) => void) => { steps.push(kind); if (fails(kind)) return done({ data: null, error: { message: "banco fora" } }); work(); done({ data: rows, error: null }); },
  };
  return query;
} }) }));

beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); broken = ""; steps = [];
  vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("VIZANTU_ACESSO", "todos"); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://os.exemplo.test/");
  tables = {
    members: [{ id: "bia", name: "Bia", role: "diretor_criativo", active: true, email: "bia@x.test" }], projects: [{ id: "p1" }, { id: "p2" }], member_list_access: [],
    project_access: [{ project_id: "p1", member_id: "ana" }, { project_id: "p2", member_id: "bia" }],
  };
  getUser.mockResolvedValue({ data: { user: { id: "bia", email: "bia@x.test" } }, error: null });
  claims.mockResolvedValue({ data: { claims: { email: "bia@x.test" } }, error: null });
});

it("o link de senha volta para o endereço público, nunca para o de dentro do servidor nem para outro site", async () => {
  const { GET } = await import("../src/app/auth/confirm/route");
  const open = async (query: string) => (await GET(new NextRequest(`https://0.0.0.0:31111/auth/confirm?${query}`))).headers.get("location");
  verifyOtp.mockResolvedValue({ error: null });
  expect(await open("token_hash=a&type=recovery&next=/reset-password")).toBe("https://os.exemplo.test/reset-password");
  expect(await open("token_hash=a&type=recovery")).toBe("https://os.exemplo.test/reset-password");
  for (const next of ["https://fora.test", "//fora.test", "@fora.test"]) expect(await open(`token_hash=a&type=recovery&next=${encodeURIComponent(next)}`)).toBe("https://os.exemplo.test/");
  verifyOtp.mockResolvedValue({ error: { message: "vencido" } });
  expect(await open("token_hash=a&type=recovery")).toBe("https://os.exemplo.test/login?error=link_invalido");
});
it("conta desligada sai da sessão e para no login, sem dar voltas", async () => {
  tables.members[0].active = false;
  const { requirePageAccess } = await import("../src/lib/page-guard");
  await expect(requirePageAccess("tarefas")).rejects.toThrow("vai para /login?error=inativo");
  const { proxy } = await import("../src/proxy");
  const at = (path: string) => proxy(new NextRequest(`https://os.exemplo.test${path}`, { headers: { cookie: "sb-sessao=1" } }));
  const stop = await at("/login?error=inativo");
  expect([stop.headers.get("location"), stop.headers.get("set-cookie")]).toEqual([null, expect.stringMatching(/sb-sessao=;.*1970/)]);
  // Quem está com a conta certa continua indo direto para a tela.
  expect((await at("/login?next=/tarefas")).headers.get("location")).toBe("https://os.exemplo.test/tarefas");
});
it("banco que falha nunca abre todos os clientes", async () => {
  const load = async () => (await import("../src/lib/current-user")).memberScope("bia", "diretor_criativo");
  expect((await load()).accessibleProjectIds).toEqual(["p2"]);
  for (broken of ["project_access", "projects", "member_list_access"]) await expect(load()).rejects.toThrow("conferir os acessos");
  broken = "members";
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { requireUser } = await import("../src/lib/authz");
  expect(await requireUser()).toMatchObject({ status: 503 });
});
it("trocar a equipe põe quem entra antes de tirar quem sai", async () => {
  const { setProjectTeam } = await import("../src/lib/storage");
  await setProjectTeam("p1", ["bia", "caio"]);
  expect(steps).toEqual(["por", "tirar"]);
  expect(tables.project_access.filter((row) => row.project_id === "p1").map((row) => row.member_id)).toEqual(["bia", "caio"]);
  expect(tables.project_access.filter((row) => row.project_id === "p2")).toHaveLength(1);
  // Falhou ao pôr: ninguém perde o acesso e o cliente não fica aberto a todos.
  broken = "project_access.por";
  await expect(setProjectTeam("p1", ["duda"])).rejects.toThrow();
  expect(tables.project_access.filter((row) => row.project_id === "p1")).toHaveLength(2);
  broken = "";
  await setProjectTeam("p1", []);
  expect(tables.project_access.filter((row) => row.project_id === "p1")).toEqual([]);
});
