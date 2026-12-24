import { afterEach, expect, it, vi } from "vitest";
import ProjetoPage from "@/app/projetos/[id]/page";
import Report from "@/app/c/resultado/[resultId]/[token]/page";
import { signReportLink } from "@/lib/client-session";

const model = vi.hoisted(() => ({
  project: vi.fn(async (id: string) => ({ id, name: "Clínica" })),
  tasks: vi.fn(async () => []),
  summaries: vi.fn(async () => []),
  history: vi.fn(async () => []),
  contract: vi.fn(async () => []),
  passwords: vi.fn(async () => []),
  sources: vi.fn(async () => []),
  team: vi.fn(async () => []),
  activeLink: vi.fn(async (): Promise<string | null> => "project"),
  blocked: vi.fn(async () => false),
  result: vi.fn(async () => ({ report: {}, title: "Resumo" })),
  role: "dono",
}));
vi.mock("@/components/admin-shell", () => ({ AdminShell: () => null }));
vi.mock("@/components/project-profile-view", () => ({ ProjectProfileView: () => null }));
vi.mock("@/components/project-results-panel", () => ({ SharedReport: () => null }));
vi.mock("@/lib/crypto-secrets", () => ({ secretsAvailable: () => true }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/page-guard", () => ({
  requirePageAccess: async () => ({
    id: "m",
    role: model.role,
    accessibleProjectIds: ["project"],
    accessibleListKinds: "all",
  }),
}));
vi.mock("@/lib/whatsapp/queue", () => ({ getProjectCommunication: async () => ({ approvalDeadlineDays: 4 }) }));
vi.mock("@/lib/timeline/store", () => ({ listTimeline: model.history }));
vi.mock("@/lib/storage", () => ({
  getProject: model.project,
  getProjectProfile: async () => null,
  listMembers: async () => [],
  listProjectTeam: model.team,
  listTasks: model.tasks,
  listTaskSummaries: model.summaries,
  listProjectSources: model.sources,
  listProjectCredentials: model.passwords,
  listContracts: model.contract,
  listTags: async () => [],
  listStatusColors: async () => [],
  readMemberPreferences: async () => null,
}));
vi.mock("@/lib/client-access", () => ({ isClientBlocked: model.blocked }));
vi.mock("@/lib/client-links", () => ({ projectOfActiveLink: model.activeLink }));
vi.mock("@/lib/results/store", () => ({ findProjectResult: model.result }));

const open = (aba: string, id = "project") =>
  ProjetoPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ aba }) });
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  model.role = "dono";
});

it("carrega o histórico e o resumo sem puxar tarefas, fontes, contratos ou acessos", async () => {
  await open("informacoes");
  expect(model.summaries).toHaveBeenCalledOnce();
  expect(model.history).toHaveBeenCalledWith("project");
  for (const query of [model.tasks, model.contract, model.passwords, model.sources])
    expect(query).not.toHaveBeenCalled();
});
it("carrega a mesma projeção leve de tarefas só do projeto aberto", async () => {
  await open("calendario");
  expect(model.tasks).toHaveBeenCalledWith({
    all: true,
    projection: "list",
    projectIds: ["project"],
    listKinds: "all",
  });
  for (const query of [model.history, model.summaries, model.contract, model.passwords, model.sources, model.team])
    expect(query).not.toHaveBeenCalled();
});
it("restringe a consulta ao cargo e ao cliente", async () => {
  model.role = "diretor_criativo";
  await expect(open("documentos", "outro")).rejects.toThrow();
  expect(model.project).not.toHaveBeenCalled();
  await open("documentos");
  expect(model.contract).not.toHaveBeenCalled();
  expect(model.team).not.toHaveBeenCalled();
});
it("a leitura do relatório requer um vínculo ativo e respeita o bloqueio do cliente", async () => {
  vi.stubEnv("CLIENT_SESSION_SECRET", "session-local");
  const token = signReportLink("link", "report");
  const view = () => Report({ params: Promise.resolve({ resultId: "report", token }) });
  model.activeLink.mockResolvedValueOnce(null);
  await expect(view()).rejects.toThrow();
  model.blocked.mockResolvedValueOnce(true);
  await expect(view()).rejects.toThrow();
  expect(model.result).not.toHaveBeenCalled();
  await view();
  expect(model.result).toHaveBeenCalledWith("project", "report");
});
