import { afterEach, expect, it, vi } from "vitest";
import { projectSection, projectStats } from "@/lib/project-overview";
import { comparison } from "@/lib/results/comparison";
import { signReportLink, verifyReportLink, verifyClientSession } from "@/lib/client-session";
import { abasDoProjeto } from "@/lib/permissions";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/tasks/route";
import type { Task } from "@/lib/types";
const { list, counts } = vi.hoisted(() => ({
  list: vi.fn(async () => [
    { projectId: "A", lists: [] },
    { projectId: "B", lists: [] },
  ]),
  counts: vi.fn(async () => []),
}));
vi.mock("@/lib/current-user", () => ({
  getCurrentUser: async () => ({
    id: "m",
    role: "social_media",
    active: true,
    accessibleProjectIds: ["A", "B"],
    accessibleListKinds: "all",
  }),
}));
vi.mock("@/lib/storage", () => ({ listTasksWithTimers: list, listTaskCounts: counts }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("revalida abas protegidas na navegação direta", () => {
  const tabs = abasDoProjeto("diretor_criativo");
  expect(projectSection("onboard", tabs)).toBe("informacoes");
  expect(projectSection("documentos", tabs)).toBe("informacoes");
  expect(projectSection("calendario", tabs)).toBe("calendario");
});
it("conta tarefas abertas e mantém as pendências de aprovação separadas do prazo", () => {
  const task = (status: Task["status"], dueDate: string) => ({ status, dueDate, projectId: "A", lists: [] });
  expect(
    projectStats(
      [
        task("aprovacao_copy", "2026-01-01"),
        task("para_aprovacao", "2026-01-02"),
        task("problema", "2026-01-03"),
        task("finalizado", "2026-01-04"),
        task("em_criacao", "2026-01-05"),
      ],
      "2026-01-03",
    ),
  ).toEqual({ open: 3, waiting: 2, late: 1, next: "05/01" });
});
it("limita a atualização da lista e do calendário ao projeto permitido", async () => {
  const req = (view: string, id: string) =>
    GET(new NextRequest("http://localhost/api/tasks?view=" + view + "&projectId=" + id));
  expect((await req("list", "C")).status).toBe(403);
  expect(list).not.toHaveBeenCalled();
  expect((await (await req("list", "A")).json()).tasks).toEqual([{ projectId: "A", lists: [] }]);
  await req("counts", "A");
  expect(counts).toHaveBeenCalledWith(expect.objectContaining({ projectIds: ["A"] }));
});
it("só desenha barras quando os dois valores têm a mesma unidade", () => {
  expect(comparison("R$ 1.200,00", "R$ 600,00")).toEqual([1, 0.5]);
  expect(comparison("1,5%", "3%")).toEqual([0.5, 1]);
  expect(comparison("R$ 60", "40%")).toBeNull();
  expect(comparison(undefined, "350")).toBeNull();
  expect(comparison("0", "0")).toBeNull();
});
it("o link de um relatório não autoriza outros relatórios ou a sessão do portal", () => {
  vi.stubEnv("CLIENT_SESSION_SECRET", "local-unit-test");
  const token = signReportLink("link-a", "relatorio-a");
  expect(verifyReportLink(token, "relatorio-a")).toBe("link-a");
  expect(verifyReportLink(token, "relatorio-b")).toBeNull();
  expect(verifyClientSession(token)).toBeNull();
});
