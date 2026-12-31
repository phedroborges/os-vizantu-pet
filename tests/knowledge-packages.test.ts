import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Member, Plan, PlanCaptacao, Task } from "../src/lib/types";

const db = vi.hoisted(() => ({ tasks: [] as unknown[], packs: [] as unknown[], plans: [] as unknown[], scope: "all" as "all" | string[], calls: [] as unknown[][] }));
const tasks = () => db.tasks as Task[], packs = () => db.packs as PlanCaptacao[], plans = () => db.plans as Plan[];
vi.mock("../src/lib/current-user", () => ({ memberScope: async () => ({ accessibleProjectIds: db.scope, accessibleListKinds: "all" }) }));
vi.mock("../src/lib/knowledge/store", () => ({ countPendingFrom: vi.fn(), createLearning: vi.fn(), listLearnings: async () => [], listReviewEvents: async () => [], logAccess: vi.fn() }));
vi.mock("../src/lib/timeline/store", () => ({ listTimeline: async () => [] }));
vi.mock("../src/lib/storage", () => {
  const none = async () => [];
  class TaskRuleError extends Error {}
  return {
    TaskRuleError, addComment: vi.fn(), deleteTask: vi.fn(), getMember: vi.fn(), getProjectProfile: vi.fn(), listKnowledgeDocs: none, listProjectProfiles: none, listProjectSources: none, listProjectTeam: none,
    listPlanApprovalResponses: none, listPlanItemApprovals: none,
    listTags: async (kind = "formato") => (kind === "formato" ? [{ id: "f1", label: "Reels", kind }] : []),
    listProjects: async () => [{ id: "a", name: "Casa Caramelo", status: "ativo" }],
    getProject: async () => ({ id: "a", name: "Casa Caramelo" }),
    listMembers: async () => [{ id: "u1", name: "Ana Souza", email: "ana@x.example", active: true, role: "dono" }, { id: "u2", name: "Beto Lima", email: "beto@x.example", active: true, role: "diretor_criativo" }],
    listPlans: async (id?: string) => plans().filter((plan) => !id || plan.projectId === id),
    getPlan: async (id: string) => plans().find((plan) => plan.id === id),
    listPlanCaptacoes: async (planId: string) => packs().filter((pack) => pack.planId === planId),
    listPlanTasks: async (planId: string) => tasks().filter((item) => item.planId === planId),
    deletePlan: async (id: string) => { db.calls.push(["apagou plano", id]); db.plans = plans().filter((plan) => plan.id !== id); return true; },
    planIdOfCaptacao: async (id: string) => packs().find((pack) => pack.id === id)?.planId,
    listTasks: async () => structuredClone(tasks()),
    getTask: async (id: string) => tasks().find((task) => task.id === id),
    notifyTaskAssigned: vi.fn(),
    setCaptureSuggestion: async (...args: unknown[]) => void db.calls.push(["data", ...args]),
    createPlanCaptacao: async (input: Partial<PlanCaptacao>) => { const pack = { ...input, id: "00000000-0000-4000-8000-000000000009" } as PlanCaptacao; db.packs.push(pack); return pack; },
    updatePlanCaptacao: async (id: string, patch: Partial<PlanCaptacao>) => { const pack = packs().find((item) => item.id === id)!; for (const [key, value] of Object.entries(patch)) if (value !== undefined) Object.assign(pack, { [key]: value }); return pack; },
    deletePlanCaptacao: async (id: string) => { db.packs = packs().filter((pack) => pack.id !== id); for (const task of tasks()) if (task.captacaoId === id) task.captacaoId = undefined; return true; },
    createTask: async (input: Partial<Task>) => { const task = { formatTagIds: [], channelTagIds: [], ...input, id: "novo", name: `V9 · ${input.name}` } as Task; db.tasks.push(task); return task; },
    updateTask: async (id: string, patch: Partial<Task>) => {
      if (id === "travada" && patch.captacaoId !== undefined) throw new TaskRuleError("Este plano está encerrado.");
      db.calls.push(["tarefa", id, patch]);
      const task = tasks().find((item) => item.id === id)!;
      for (const [key, value] of Object.entries(patch)) if (value !== undefined) Object.assign(task, { [key]: value || undefined });
      return task;
    },
  };
});
import { handleMcp } from "../src/lib/knowledge/mcp";
import { memberMcpAccess } from "../src/lib/knowledge/service";

const PACK = "00000000-0000-4000-8000-000000000001";
const task = (id: string, name: string, extra: Partial<Task> = {}) => ({ id, name, projectId: "a", planId: "p1", status: "rascunho", kind: "conteudo", formatTagIds: ["f1"], channelTagIds: [], categoryTagIds: [], comments: [], statusHistory: [], ...extra }) as unknown as Task;
async function run(name: string, args: Record<string, unknown>, role: Member["role"] = "dono", canWrite = true) {
  const access = await memberMcpAccess({ id: "u1", name: "Ana Souza", role, active: true } as Member, { canSuggest: true, canWrite });
  const { body } = await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, new Headers(), access);
  const result = (body as { result?: { content: { text: string }[]; isError?: boolean } }).result;
  return { text: result?.content[0].text ?? "recusado", isError: result?.isError ?? true };
}
const pack = (name: string) => packs().find((item) => item.label === name);

beforeEach(() => {
  db.scope = "all";
  db.calls = [];
  db.plans = [
    { id: "p1", projectId: "a", title: "Janeiro", kind: "content", status: "active", periodMonth: "2099-01" },
    { id: "velho", projectId: "a", title: "Passado", kind: "content", status: "active", periodMonth: "2020-01" },
  ];
  db.packs = [{ id: PACK, planId: "p1", label: "Carrosséis", packageKind: "creation", sequenceOrder: 0 }];
  db.tasks = [task("t1", "V1 · Banho"), task("t2", "V2 · Tosa", { captacaoId: PACK }), task("t3", "V3 · Descartada", { status: "problema" }), task("fora", "V8 · Outro plano", { planId: "velho" })];
});

describe("pacotes pelo MCP", () => {
  it("cria com os conteúdos dentro, pelo código, e tira do pacote anterior", async () => {
    const result = await run("criar_pacote", { cliente: "caramelo", plano: "2099-01", nome: "Reels de janeiro", tipo: "captacao", tarefas: ["v1", "t2"], responsavel: "Beto", data: "2099-01-05" });
    expect(result).toMatchObject({ isError: false });
    expect(result.text).toContain("V1, V2");
    expect(pack("Reels de janeiro")).toMatchObject({ packageKind: "capture", editingAssigneeId: "u2", sequenceOrder: 1 });
    expect(tasks().filter((item) => item.captacaoId === pack("Reels de janeiro")!.id).map((item) => item.id)).toEqual(["t1", "t2"]);
    expect(db.calls).toContainEqual(["data", pack("Reels de janeiro")!.id, "2099-01-05"]);
  });
  it("não grava nada quando algo não confere", async () => {
    const base = { cliente: "caramelo", plano: "2099-01", nome: "Novo", tipo: "criacao" };
    for (const [args, message] of [
      [{ tarefas: ["V1", "V8"] }, "V8"], [{ responsavel: "Zé Ninguém" }, "Zé Ninguém"], [{ nome: "carrosseis" }, "Já existe"], [{ plano: "2020-01" }, "encerrado"],
      [{ plano: "2098-02" }, "não encontrado"], [{ tipo: "outro" }, "tipo"], [{ nome: " " }, "nome"], [{ data: "05/01" }, "Data"], [{ quem_grava: "Ana" }, "captação"],
    ] as const) {
      const result = await run("criar_pacote", { ...base, ...args });
      expect(result.isError, JSON.stringify(args)).toBe(true);
      expect(result.text).toContain(message);
    }
    expect(packs()).toHaveLength(1);
    expect(db.calls).toEqual([]);
  });
  it("só quem planeja, com escrita ligada e acesso ao cliente", async () => {
    const args = { cliente: "caramelo", plano: "2099-01", nome: "Novo", tipo: "criacao" };
    expect((await run("criar_pacote", args, "diretor_criativo")).isError).toBe(true);
    expect((await run("criar_pacote", args, "dono", false)).isError).toBe(true);
    db.scope = [];
    expect((await run("editar_pacote", { pacote_id: PACK, nome: "Invadido" }, "social_media")).isError).toBe(true);
    expect(packs().map((item) => item.label)).toEqual(["Carrosséis"]);
  });
  it("edita só o que veio e avisa o conteúdo que não pôde mudar", async () => {
    db.tasks.push(task("travada", "V5 · Travada"));
    const result = await run("editar_pacote", { pacote_id: PACK, adicionar_tarefas: ["V1", "V5"], remover_tarefas: ["V2"], responsavel: "cliente" });
    expect(result).toMatchObject({ isError: false });
    expect(result.text).toContain("V5 não mudou de pacote");
    expect(pack("Carrosséis")).toMatchObject({ clientProduces: true, packageKind: "creation" });
    expect(tasks().filter((item) => item.captacaoId === PACK).map((item) => item.id)).toEqual(["t1"]);
  });
  it("apaga o pacote e mantém os conteúdos", async () => {
    expect((await run("apagar_pacote", { pacote_id: PACK })).isError).toBe(true);
    expect(packs()).toHaveLength(1);
    expect((await run("apagar_pacote", { pacote_id: PACK, confirmar: true })).text).toContain("Continuam no plano, sem pacote: V2");
    expect(packs()).toHaveLength(0);
    expect(tasks()).toHaveLength(4);
  });
  it("a lista traz o ID do pacote, os códigos e não conta a descartada", async () => {
    const { text } = await run("listar_planos", { cliente: "caramelo" });
    expect(text).toContain(`[${PACK}] Carrosséis (criação): V2`);
    expect(text).toContain("0/2 entregas");
  });
});

describe("apagar plano pelo MCP", () => {
  const PAID = "00000000-0000-4000-8000-0000000000a1", ORGANIC = "00000000-0000-4000-8000-0000000000a2";
  const remove = (plano_id: string, extra: Record<string, unknown> = {}, role?: Member["role"], canWrite?: boolean) => run("apagar_plano", { plano_id, confirmar: true, ...extra }, role, canWrite);
  beforeEach(() => {
    db.plans.push(
      { id: PAID, projectId: "a", title: "Tráfego de janeiro", kind: "content", status: "active", periodMonth: "2099-01", track: "paid" },
      { id: ORGANIC, projectId: "a", title: "Orgânico de janeiro", kind: "content", status: "active", periodMonth: "2099-01", track: "organic" },
    );
  });
  const kept = () => { expect(db.calls).toEqual([]); expect(plans()).toHaveLength(4); };

  it("apaga o plano vazio e diz qual foi", async () => {
    const result = await remove(PAID);
    expect(result).toMatchObject({ isError: false });
    expect(result.text).toContain("Tráfego de janeiro (Casa Caramelo)");
    expect(db.calls).toEqual([["apagou plano", PAID]]);
  });
  it("com conteúdo, mesmo descartado, ou com pacote, recusa e mostra o que tem dentro", async () => {
    db.tasks.push(task("t7", "V7 · Descartado", { planId: PAID, status: "problema" }));
    expect((await remove(PAID)).text).toContain("V7 (descartado) [t7]");
    db.tasks = [];
    db.packs.push({ id: "pk", planId: PAID, label: "Vazio", packageKind: "creation", sequenceOrder: 0 });
    const result = await remove(PAID);
    expect(result.isError).toBe(true);
    expect(result.text).toContain("pacotes: Vazio [pk]");
    kept();
  });
  it("não apaga o orgânico do mês nem sem confirmar", async () => {
    expect((await remove(ORGANIC)).text).toContain("não pode ser apagado");
    expect((await remove(PAID, { confirmar: false })).isError).toBe(true);
    expect((await remove("2099-01")).text).toContain("não encontrado");
    kept();
  });
  it("só quem planeja, com escrita ligada e acesso ao cliente", async () => {
    expect((await remove(PAID, {}, "diretor_criativo")).isError).toBe(true);
    expect((await remove(PAID, {}, "dono", false)).isError).toBe(true);
    db.scope = [];
    expect((await remove(PAID, {}, "social_media")).text).toContain("não encontrado");
    kept();
  });
});

describe("campos do conteúdo pelo MCP", () => {
  it("grava cada campo no lugar, sem marcação, e já no pacote", async () => {
    const result = await run("criar_tarefa", { cliente: "caramelo", titulo: "Filhote", formato: "Reels", plano: "2099-01", pacote: "carrosseis", direcionamento: "**Gravar** na loja", roteiro: "Fala: **Oi**, gente", referencias: ["instagram.com/p/x"] });
    expect(result.text).toContain("V9 · Filhote");
    expect(tasks().at(-1)).toMatchObject({ captacaoId: PACK, description: "**Direcionamento**\nGravar na loja\n\n**Roteiro**\nOi, gente\n\n**Referência**\nhttps://instagram.com/p/x" });
  });
  it("recusa texto na referência e instrução no roteiro, dizendo para onde levar", async () => {
    const result = await run("atualizar_tarefa", { tarefa_id: "t1", roteiro: "Oi, gente\nNa tela: cachorro", referencias: ["Manual da marca"] });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Na tela: cachorro");
    expect(result.text).toContain("Manual da marca");
    expect(db.calls).toEqual([]);
    expect((await run("atualizar_tarefa", { tarefa_id: "t1", legenda: "Vacina em dia — sempre" })).text).toContain("Reescreva");
    expect((await run("atualizar_tarefa", { tarefa_id: "t1", legenda: "Ligue [número oculto]" })).isError).toBe(true);
  });
  it("mudar um campo não apaga os outros; vazio apaga só aquele", async () => {
    tasks()[0].description = "**Direcionamento**\ngravar\n\n**Roteiro**\nantigo\n\n**Referência**\nhttps://x.example";
    await run("atualizar_tarefa", { tarefa_id: "t1", roteiro: "novo" });
    expect(tasks()[0].description).toBe("**Direcionamento**\ngravar\n\n**Roteiro**\nnovo\n\n**Referência**\nhttps://x.example");
    await run("atualizar_tarefa", { tarefa_id: "t1", referencias: [] });
    expect(tasks()[0].description).toBe("**Direcionamento**\ngravar\n\n**Roteiro**\nnovo");
    await run("atualizar_tarefa", { tarefa_id: "t2", pacote: "" });
    expect(tasks()[1].captacaoId).toBeUndefined();
  });
  it("conexão antiga com um texto só passa pelas mesmas regras", async () => {
    expect((await run("atualizar_tarefa", { tarefa_id: "t1", texto: "## Roteiro\nVisual: loja" })).isError).toBe(true);
    await run("atualizar_tarefa", { tarefa_id: "t1", texto: "## Roteiro\n**Oi**\n## Legenda\nVem" });
    expect(tasks()[0].description).toBe("**Roteiro**\nOi\n\n**Legenda**\nVem");
  });
});
