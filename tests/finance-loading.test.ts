import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
const mocks = vi.hoisted(() => ({ db: vi.fn(), contracts: vi.fn(), projects: vi.fn(), members: vi.fn(), tasks: vi.fn(), tags: vi.fn(), notifications: vi.fn(), generated: vi.fn() }));
vi.mock("@/lib/supabase-client", () => ({ getSupabase: mocks.db }));
vi.mock("@/lib/storage", () => ({ listContracts: mocks.contracts, listProjects: mocks.projects, listMembers: mocks.members, listTasks: mocks.tasks, listTags: mocks.tags, createNotifications: mocks.notifications }));
vi.mock("@/lib/finance/calculations", async (importOriginal) => ({ ...await importOriginal<object>(), contractEntries: mocks.generated }));
import { closeFinishedMonth, loadFinanceContracts, loadFinanceProduction, mutateFinance } from "@/lib/finance/storage";
import { varrerAvisosFinanceiros } from "@/lib/finance/alerts";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/finance/types";
let writes: unknown[];
let stored: Record<string, unknown>[];
let settings: Settings;
let settingsTimestamp: string | undefined;
let staleWrite: boolean;
let closingRows: Record<string, unknown>[];
const entry = { direction: "income", category: "servicos", description: "Parcela", amount: 10000, competence: "2026-09", projectId: "project", memberId: null, recurring: true, seriesId: "contract", sourceKey: "contract:contract:1", notes: "" };
beforeEach(() => {
  vi.clearAllMocks(); writes = []; stored = []; closingRows = []; settingsTimestamp = undefined; staleWrite = false;
  settings = { ...DEFAULT_SETTINGS, importedContractIds: ["contract"] };
  mocks.contracts.mockResolvedValue([{ id: "contract", status: "assinado" }]);
  mocks.members.mockResolvedValue([{ id: "owner", role: "dono", active: true }]);
  mocks.projects.mockResolvedValue([]); mocks.tasks.mockResolvedValue([]); mocks.tags.mockResolvedValue([]);
  mocks.generated.mockReturnValue({ entries: [entry] });
  mocks.db.mockReturnValue(createClient("https://database.example", "test-key", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (input, init) => {
    const url = new URL(String(input));
    const table = url.pathname.split("/").at(-1);
    if (init?.method === "PATCH") {
      const row = JSON.parse(String(init.body)); writes.push(row);
      if (table === "finance_settings") {
        expect(url.searchParams.get("updated_at")).toBe(`eq.${settingsTimestamp}`);
        if (staleWrite) return Response.json([]);
        settings = row.data; settingsTimestamp = row.updated_at; return Response.json([{ id: true }]);
      }
      if (table === "finance_entries") stored = stored.map((entry) => ({ ...entry, ...row }));
      if (table === "finance_closings") return Response.json(closingRows.map((closing) => ({ id: closing.id })));
      return new Response(null, { status: 204 });
    }
    if (init?.method === "POST") { const rows = JSON.parse(String(init.body)); writes.push(rows); if (table === "finance_settings") settings = rows.data; else if (table?.startsWith("finance_cancel")) { stored = stored.map((row) => ({ ...row, cancelled: true })); return Response.json(1); } else stored = (Array.isArray(rows) ? rows : [rows]).map((row: object) => ({ id: "entry", cancelled: false, ...row })); return new Response(null, { status: 201 }); }
    return new Response(JSON.stringify(table === "finance_settings" ? { data: settings, updated_at: settingsTimestamp } : table === "finance_entries" ? stored : table === "finance_closings" ? closingRows : table === "finance_audit" && writes.length ? [{ id: "audit-new", entity_id: "entry", action: "insert", actor_id: "owner", created_at: "2026-09-16" }] : []), { headers: { "Content-Type": "application/json" } });
  } } }));
});
describe("carregamento financeiro", () => {
  it("os contratos são só lidos: abrir a tela não grava nada", async () => {
    stored = [{ id: "entry", source_key: entry.sourceKey, direction: "income", amount: 9000, competence: "2026-09", project_id: "project", cancelled: true }, { id: "custo", direction: "expense", category: "ferramentas", amount: 100, competence: "2026-09" }];
    const result = await loadFinanceContracts();
    expect(writes).toEqual([]);
    expect(result.contracts).toHaveLength(1);
    // O que foi ajustado à mão continua valendo; custo antigo fica guardado e fora da tela.
    expect(result.entries).toEqual([expect.objectContaining({ id: "entry", amount: 9000, cancelled: true })]);
    expect(mocks.tasks).not.toHaveBeenCalled();
  });
  it("avisos de contrato não carregam tarefas nem escrevem no financeiro", async () => {
    mocks.contracts.mockResolvedValue([]);
    await varrerAvisosFinanceiros("2026-09-16");
    expect(mocks.contracts).toHaveBeenCalledOnce();
    expect(mocks.projects).toHaveBeenCalledOnce();
    expect(mocks.tasks).not.toHaveBeenCalled();
    expect(mocks.db).not.toHaveBeenCalled();
  });
});

it("produção funciona sem consultar ou importar contratos", async () => {
  mocks.contracts.mockRejectedValue(new Error("Contratos indisponíveis"));
  const result = await loadFinanceProduction();
  expect(result.members[0].id).toBe("owner");
  expect(mocks.tasks).toHaveBeenCalledWith({ all: true, projection: "production", includeArchivedPlans: true });
  expect(mocks.contracts).not.toHaveBeenCalled();
  expect(writes).toEqual([]);
});

it("fechamento do servidor lança a despesa para o responsável atual", async () => {
  const erika = "11111111-1111-4111-8111-111111111111";
  const luis = "22222222-2222-4222-8222-222222222222";
  mocks.members.mockResolvedValue([{ id: erika, role: "diretor_criativo" }, { id: luis, role: "diretor_criativo" }]);
  mocks.tasks.mockResolvedValue([{ id: "task", name: "Reels", projectId: "project", assigneeId: luis, createdAt: "2026-09-01T12:00:00Z", formatTagIds: [], status: "aprovado", statusHistory: [{ status: "aprovado", enteredAt: "2026-09-05T12:00:00Z", exitedAt: null, assigneeId: erika }], comments: [] }]);
  await mutateFinance({ action: "closeMonth", memberId: luis, competence: "2026-09", requestId: "33333333-3333-4333-8333-333333333333" }, "owner");
  expect(writes[0]).toEqual(expect.arrayContaining([expect.objectContaining({ member_id: luis, source_key: "production:task", amount: 7000 })]));
  expect(mocks.contracts).not.toHaveBeenCalled();
});

it("volta um salário fixo antigo para produção, e só para quem é do criativo", async () => {
  const memberId = "11111111-1111-4111-8111-111111111111";
  settings.compensationRules = [{ memberId, fromMonth: "2026-08", mode: "salary", salary: 180000 }];
  mocks.members.mockResolvedValue([{ id: memberId, role: "diretor_criativo", name: "Luís", active: true }]);
  await mutateFinance({ action: "compensation", memberId, fromMonth: "2026-10" }, "owner");
  expect(settings.compensationRules).toEqual([{ memberId, fromMonth: "2026-08", mode: "salary", salary: 180000 }, { memberId, fromMonth: "2026-10", mode: "demand", salary: 0 }]);
  mocks.members.mockResolvedValue([{ id: memberId, role: "social_media", name: "Social", active: true }]);
  await expect(mutateFinance({ action: "compensation", memberId, fromMonth: "2026-10" }, "owner")).rejects.toThrow("diretor criativo");
});

it("para de contar um cadastro antigo a partir do mês escolhido", async () => {
  stored = [{ id: "88888888-8888-4888-8888-888888888888", cancelled: false }];
  await mutateFinance({ action: "stopManual", entryId: stored[0].id }, "owner");
  expect(writes[0]).toEqual({ p_entry: "88888888-8888-4888-8888-888888888888", p_actor: "owner" });
});

it("assinar lança as parcelas e desfazer a assinatura cancela", async () => {
  const contractId = "22222222-2222-4222-8222-222222222222";
  settings = { ...DEFAULT_SETTINGS };
  mocks.contracts.mockResolvedValue([{ id: contractId, status: "assinado" }]);
  mocks.generated.mockReturnValue({ entries: [{ ...entry, seriesId: contractId, sourceKey: `contract:${contractId}:0` }] });
  await mutateFinance({ action: "importContract", contractId }, "owner");
  expect(stored[0].source_key).toBe(`contract:${contractId}:0`);
  await mutateFinance({ action: "removeContract", seriesId: contractId }, "owner");
  expect(settings.excludedContractIds).toContain(contractId);
  expect(stored[0].cancelled).toBe(true);
});


it("reativa um contrato somente pela ação explícita e mantém o valor editado", async () => {
  const contractId = "22222222-2222-4222-8222-222222222222";
  mocks.contracts.mockResolvedValue([{ id: contractId, status: "assinado" }]);
  mocks.generated.mockReturnValue({ entries: [{ ...entry, seriesId: contractId, sourceKey: `contract:${contractId}:0` }] });
  stored = [{ id: "entry", source_key: `contract:${contractId}:0`, series_id: contractId, cancelled: true, amount: 12000 }];
  settings.excludedContractIds = [contractId];
  await mutateFinance({ action: "importContract", contractId, restore: true }, "owner");
  expect(stored[0]).toMatchObject({ cancelled: false, amount: 12000 });
  expect(settings.excludedContractIds).not.toContain(contractId);
});

const rates = (unit: number) => ({ ...DEFAULT_SETTINGS.rates, reels: { ...DEFAULT_SETTINGS.rates.reels, unit } });
it("atualiza os preços sem sobrescrever outra sessão", async () => {
  settingsTimestamp = "2026-10-06T10:00:00Z";
  await mutateFinance({ action: "rates", rates: rates(8000) }, "owner");
  expect(settings.rates.reels.unit).toBe(8000); expect(settings.importedContractIds).toEqual(["contract"]);
  staleWrite = true;
  await expect(mutateFinance({ action: "rates", rates: rates(9000) }, "owner")).rejects.toThrow("outra sessão");
  expect(settings.rates.reels.unit).toBe(8000);
});

it("fechar o mês grava peças, ajuste combinado e o comprovante com o total pago", async () => {
  const luis = "22222222-2222-4222-8222-222222222222";
  mocks.members.mockResolvedValue([{ id: luis, name: "Luís", role: "diretor_criativo" }]);
  mocks.tasks.mockResolvedValue([{ id: "task", name: "Reels", projectId: "project", assigneeId: luis, createdAt: "2026-10-01T12:00:00Z", formatTagIds: [], status: "aprovado", statusHistory: [{ status: "aprovado", enteredAt: "2026-10-05T12:00:00Z", exitedAt: null }], comments: [] }]);
  await mutateFinance({ action: "closeMonth", memberId: luis, competence: "2026-10", requestId: "33333333-3333-4333-8333-333333333333", adjustments: [{ description: "Peça refeita", amount: -2000 }] }, "owner");
  expect(writes[0]).toEqual([
    expect.objectContaining({ member_id: luis, source_key: "production:task", amount: 7000, competence: "2026-10" }),
    expect.objectContaining({ member_id: luis, source_key: "ajuste:33333333-3333-4333-8333-333333333333:0", amount: -2000, description: "Ajuste · Peça refeita" }),
  ]);
  expect(writes[1]).toMatchObject({ member_id: luis, competence: "2026-10", total: 5000, task_ids: ["task"], lines: [{ kind: "peca", description: "Reels", amount: 7000, taskId: "task" }, { kind: "ajuste", description: "Peça refeita", amount: -2000 }] });
  expect(mocks.notifications).toHaveBeenCalledWith([expect.objectContaining({ recipientMemberId: luis, type: "finance_closing" })]);
});

it("o mês que terminou fecha sozinho para quem tem valor, sem ninguém clicar", async () => {
  const luis = "22222222-2222-4222-8222-222222222222";
  const camila = "44444444-4444-4444-8444-444444444444";
  mocks.members.mockResolvedValue([{ id: luis, name: "Luís", role: "diretor_criativo" }, { id: camila, name: "Camila", role: "diretor_criativo" }]);
  // Luís entregou em outubro; a peça da Camila foi aprovada já em novembro e fica para o mês dela.
  mocks.tasks.mockResolvedValue([
    { id: "outubro", name: "Reels", projectId: "project", assigneeId: luis, createdAt: "2026-10-01T12:00:00Z", formatTagIds: [], status: "aprovado", statusHistory: [{ status: "aprovado", enteredAt: "2026-10-31T23:30:00-03:00", exitedAt: null }], comments: [] },
    { id: "novembro", name: "Reels", projectId: "project", assigneeId: camila, createdAt: "2026-10-20T12:00:00Z", formatTagIds: [], status: "aprovado", statusHistory: [{ status: "aprovado", enteredAt: "2026-11-01T00:10:00-03:00", exitedAt: null }], comments: [] },
  ]);
  const closed = await closeFinishedMonth("2026-11-01");
  expect(closed).toEqual([{ name: "Luís", total: 7000 }]);
  expect(writes[1]).toMatchObject({ member_id: luis, competence: "2026-10", total: 7000, closed_by: null });
  expect(writes).toHaveLength(2);
});

it("mês fechado e não pago recebe a peça corrigida depois, sem criar outro fechamento", async () => {
  const josiano = "55555555-5555-4555-8555-555555555555";
  mocks.members.mockResolvedValue([{ id: josiano, name: "Josiano", role: "diretor_criativo" }]);
  mocks.tags.mockResolvedValue([{ id: "stories", label: "Stories" }]);
  mocks.tasks.mockResolvedValue([{ id: "stories-task", name: "Horário do feriado", projectId: "project", assigneeId: josiano, createdAt: "2026-10-01T12:00:00Z", formatTagIds: ["stories"], status: "finalizado", statusHistory: [{ status: "finalizado", enteredAt: "2026-10-10T20:29:33Z", exitedAt: null }], comments: [] }]);
  closingRows = [{ id: "66666666-6666-4666-8666-666666666666", number: 4, member_id: josiano, competence: "2026-10", total: 69000, lines: [], task_ids: [], closed_at: "2026-11-03T12:44:55Z", paid_on: null }];
  await mutateFinance({ action: "adjustClosing", closingId: closingRows[0].id, requestId: "77777777-7777-4777-8777-777777777777" }, "owner");
  expect(writes[0]).toEqual([expect.objectContaining({ member_id: josiano, source_key: "production:stories-task", amount: 5000, competence: "2026-10" })]);
  expect(writes[1]).toMatchObject({ total: 5000, task_ids: ["stories-task"] });
  closingRows[0].paid_on = "2026-11-05";
  await expect(mutateFinance({ action: "adjustClosing", closingId: closingRows[0].id, requestId: "77777777-7777-4777-8777-777777777777" }, "owner")).rejects.toThrow("já foi pago");
});
