import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createDailyOverdueNotifications, listContracts, listMemberQueue, listPlanStages, listProjectPlanItems, listTaskSummaries, listTaskCounts, listTasks, listTasksForMetrics, listTasksWithTimers } from "@/lib/storage";
import { OVERDUE_STATUSES } from "@/lib/types";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/lib/supabase-client", () => ({ getSupabase: getDb }));
let requests: URL[];
let respond: (url: URL) => unknown | Promise<unknown>;
beforeEach(() => {
  requests = [];
  respond = () => [];
  getDb.mockReturnValue(createClient("https://database.example", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input) => {
      const url = new URL(String(input));
      requests.push(url);
      return new Response(JSON.stringify(await respond(url)), { headers: { "Content-Type": "application/json" } });
    } },
  }));
});
const table = (url: URL) => url.pathname.split("/").at(-1);

describe("consultas proporcionais à tela", () => {
  it("aplica projeto e listas no banco, incluindo tarefas sem lista", async () => {
    await listTasks({ projectIds: ["project-a"], listKinds: ["criativa"] });
    expect(requests).toHaveLength(1);
    expect(requests[0].searchParams.get("project_id")).toBe('in.(project-a)');
    expect(requests[0].searchParams.get("or")).toBe('(lists.is.null,lists.eq.{},lists.ov.{criativa})');
  });
  it("sem projetos autorizados não busca tarefas de outros clientes", async () => {
    expect(await listTasks({ projectIds: [] })).toEqual([]);
    expect(await listTaskSummaries({ projectIds: [] })).toEqual([]);
    expect(requests).toHaveLength(0);
  });
  it("a fila traz o que está no nome da pessoa, mesmo em cliente de outra equipe", async () => {
    const row = (id: string, project_id: string, due_date: string) => ({ id, project_id, due_date, name: id, status: "ajuste" });
    respond = (url) => url.searchParams.get("status") ? [] : url.searchParams.get("assignee_id") === "eq.eu" ? [row("minha", "outro", "2026-12-01"), row("comum", "a", "2026-12-02")] : [row("comum", "a", "2026-12-02")];
    expect((await listMemberQueue({ projectIds: ["a"], listKinds: "all" }, "eu")).map((task) => task.id)).toEqual(["minha", "comum"]);
    requests = [];
    await listMemberQueue({ projectIds: "all", listKinds: "all" }, "eu");
    expect(requests.some((url) => url.searchParams.has("assignee_id"))).toBe(false);
  });
  it("o Dashboard não baixa textos nem imagens, e ainda abre se o banco não tiver a função", async () => {
    await listTasksForMetrics({ projectIds: "all" });
    const select = requests[0].searchParams.get("select")!;
    expect(select).toContain("comments:dashboard_comments");
    expect(select).not.toMatch(/description|images|,comments,/);
    let calls = 0;
    getDb.mockReturnValue(createClient("https://database.example", "test-key", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async () =>
      calls++ ? Response.json([{ id: "t", project_id: "a", status: "ajuste", comments: [] }]) : Response.json({ code: "42703", message: "column does not exist" }, { status: 400 }) } }));
    expect(await listTasksForMetrics({ projectIds: "all" })).toHaveLength(1);
  });
  it("conta mais de 1000 tarefas sem baixar descrições, anexos e comentários", async () => {
    respond = (url) => Array.from({ length: url.searchParams.get("offset") === "0" ? 1000 : 1 }, () => ({ project_id: "a", status: "rascunho", due_date: null, lists: [] }));
    expect(await listTaskSummaries()).toHaveLength(1001);
    expect(requests).toHaveLength(2);
    expect(requests.every((url) => url.searchParams.get("select") === "id,project_id,status,due_date,lists,plan:plans!inner(period_month,status)")).toBe(true);
  });
  it("filtra contratos pelo projeto no banco", async () => {
    await listContracts("project-a");
    expect(requests[0].searchParams.get("project_id")).toBe("eq.project-a");
  });
  it("varredura só lê atrasadas com responsável, usando o dia solicitado", async () => {
    await createDailyOverdueNotifications("2026-09-16");
    expect(requests).toHaveLength(1);
    expect(requests[0].searchParams.get("select")).toBe("id,name,due_date,assignee_id,plan:plans!inner(period_month,status)");
    expect(requests[0].searchParams.get("due_date")).toBe("lt.2026-09-16");
    expect(requests[0].searchParams.get("assignee_id")).toBe("not.is.null");
    expect(requests[0].searchParams.get("status")).toBe(`in.(${OVERDUE_STATUSES.join(",")})`);
  });
  it("busca links e itens de planos simultaneamente", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    respond = async () => { await gate; return []; };
    const result = listPlanStages([{ id: "plan", projectId: "project" }]);
    try { await vi.waitFor(() => expect(requests.map(table).sort()).toEqual(["client_links", "tasks"])); }
    finally { release(); }
    await result;
  });
  it("busca pacotes, etiquetas, aprovações e agenda simultaneamente no portal", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    respond = async (url) => {
      if (table(url) === "plans") return [{ id: "p", kind: "content", title: "Plano" }];
      if (table(url) === "tasks") return [{ id: "t", plan_id: "p", name: "Conteúdo", status: "rascunho", format_tag_ids: ["f"], channel_tag_ids: [], category_tag_ids: [], updated_at: "2026-09-16" }];
      await gate; return [];
    };
    const result = listProjectPlanItems("project");
    try { await vi.waitFor(() => expect(requests.map(table)).toEqual(expect.arrayContaining(["plan_captacoes", "tags", "plan_item_approvals", "plan_events"]))); }
    finally { release(); }
    expect(await result).toHaveLength(1);
  });
});

it("lista completa usa só campos leves e não consulta planos", async () => {
  respond = (url) => Array.from({ length: url.searchParams.get("offset") === "0" ? 1000 : 1 }, (_, i) => ({ id: `task-${i}`, name: "Reels", plan_id: "plan", lists: [] }));
  const tasks = await listTasks({ all: true, projection: "list" });
  expect(tasks).toHaveLength(1001);
  expect(tasks.every((task) => task.preview && task.comments.length === 0)).toBe(true);
  expect(requests).toHaveLength(2);
  for (const url of requests) {
    expect(table(url)).toBe("tasks");
    const columns = url.searchParams.get("select")!.split(",");
    for (const field of ["description", "comments", "images", "status_history"]) expect(columns).not.toContain(field);
  }
});
it("a tela de Tarefas busca o histórico só de quem está em criação", async () => {
  const history = [{ status: "em_criacao", enteredAt: "2026-12-25T12:00:00Z", exitedAt: null }];
  respond = (url) => url.searchParams.get("status") === "eq.em_criacao"
    ? [{ id: "a", status_history: history }]
    : [{ id: "a", status: "em_criacao", lists: [] }, { id: "b", status: "rascunho", lists: [] }];
  const tasks = await listTasksWithTimers({ projectIds: ["p"], listKinds: ["criativa"] });
  expect(tasks.find((task) => task.id === "a")!.statusHistory).toEqual(history);
  expect(tasks.find((task) => task.id === "b")!.statusHistory).toEqual([]);
  expect(requests).toHaveLength(2);
  for (const url of requests) expect(url.searchParams.get("project_id")).toBe("in.(p)");
});
it("produção mantém evidências de autoria sem enviar descrições ao painel", async () => {
  const assignment = { kind: "activity", fieldKey: "assigneeId", oldValue: "a", newValue: "b" };
  respond = () => [{ id: "task", comments: [assignment, { kind: "activity", fieldKey: "description", newValue: "roteiro extenso" }, { text: "conversa" }], status_history: [{ status: "aprovado" }] }];
  const [task] = await listTasks({ all: true, projection: "production" });
  expect(task.comments).toEqual([assignment]);
  expect(task.statusHistory).toEqual([{ status: "aprovado" }]);
  expect(requests[0].searchParams.get("select")!.split(",")).not.toContain("description");
  expect(requests).toHaveLength(1);
});

it("contagens opcionais preservam o acesso e não enviam comentários ou anexos", async () => {
  respond = () => [{ id: "t", comments: [{ text: "Conversa" }, { kind: "activity", text: "Histórico" }], images: ["file"] }];
  expect(await listTaskCounts({ projectIds: ["p"], listKinds: ["criativa"] })).toEqual([{ id: "t", commentCount: 1, imageCount: 1 }]);
  expect(requests[0].searchParams.get("project_id")).toBe("in.(p)");
  expect(requests[0].searchParams.get("or")).toContain("criativa");
});
