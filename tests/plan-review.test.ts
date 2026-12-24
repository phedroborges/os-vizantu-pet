import { describe, expect, it, vi, beforeEach } from "vitest";
import { missingForRound, readyForRound } from "@/lib/plan-review";
import { serializeDescription, emptySections } from "@/lib/description-sections";
import type { Task, PlanItemApproval } from "@/lib/types";
import type { NextRequest } from "next/server";
import { POST } from "@/app/api/plans/[id]/external-review/route";
import * as storage from "@/lib/storage";
import { getCurrentUser } from "@/lib/current-user";

vi.mock("@/lib/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/storage", () => ({ getTask: vi.fn(), getPlan: vi.fn(), submitPlanApprovalResponse: vi.fn() }));

const task = {
  id: "t",
  projectId: "p",
  planId: "pl",
  lists: ["criativa"],
  name: "Vacinação",
  kind: "conteudo",
  formatTagIds: ["reels"],
  dueDate: "2026-12-24",
  driveLink: "https://example.org/video",
  description: serializeDescription({
    ...emptySections(),
    direcionamento: "Guia",
    roteiro: "Filme",
    legenda: "Legenda",
  }),
  status: "revisao",
} as Task;
const approval = { taskId: task.id, reviewVersion: 1, status: "approved", updatedAt: "2026-12-21" } as PlanItemApproval;
describe("Revisões independentes por conteúdo", () => {
  it("não reenvia aprovados, finalizados, pedidos em análise ou conteúdo sem texto", () => {
    for (const status of ["finalizado", "aprovacao_copy", "para_aprovacao", "aprovado", "em_criacao"] as const)
      expect(readyForRound({ ...task, status }, undefined, "copy")).toBe(false);
    expect(readyForRound({ ...task, status: "rascunho", description: "" }, undefined, "copy")).toBe(false);
    expect(readyForRound({ ...task, status: "rascunho" }, undefined, "copy")).toBe(true);
    expect(readyForRound({ ...task, status: "rascunho" }, approval, "copy")).toBe(false);
    expect(
      readyForRound(
        { ...task, status: "ajuste" },
        { ...approval, status: "changes_requested", reviewVersion: 100 },
        "copy",
      ),
    ).toBe(false);
  });
  it("texto incompleto fica na fila dizendo o que falta", () => {
    const draft = { ...task, status: "rascunho" as const };
    const description = serializeDescription({ ...emptySections(), direcionamento: "Guia" });
    expect(missingForRound({ ...draft, description }, undefined, "copy")).toEqual(["roteiro", "legenda"]);
    expect(readyForRound({ ...draft, description }, undefined, "copy")).toBe(false);
    expect(missingForRound({ ...draft, status: "finalizado" }, undefined, "copy")).toBeNull();
  });
  it("só abre revisão do material completo", () => {
    expect(readyForRound(task, approval, "creative")).toBe(true);
    expect(readyForRound({ ...task, driveLink: undefined }, approval, "creative")).toBe(false);
    expect(readyForRound(task, { ...approval, reviewVersion: 100 }, "creative")).toBe(false);
    expect(readyForRound({ ...task, status: "para_aprovacao" }, approval, "creative")).toBe(false);
  });
});
describe("Registro externo", () => {
  const user = {
    id: "u",
    name: "Ana",
    role: "dono",
    accessibleProjectIds: ["p"],
    accessibleListKinds: ["criativa"],
  } as NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
  const submit = (patch: Record<string, unknown> = {}) =>
    POST(
      {
        json: async () => ({
          taskId: task.id,
          source: "WhatsApp",
          status: "approved",
          reviewerName: "Marina",
          comment: "",
          reviewVersion: 100,
          ...patch,
        }),
      } as NextRequest,
      { params: Promise.resolve({ id: "pl" }) },
    );
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(storage.getPlan).mockResolvedValue({ id: "pl", projectId: "p" } as Awaited<
      ReturnType<typeof storage.getPlan>
    >);
    vi.mocked(storage.getTask).mockResolvedValue({ ...task, status: "para_aprovacao" });
    vi.mocked(storage.submitPlanApprovalResponse).mockResolvedValue({
      ...approval,
      reviewVersion: 100,
      taskStatus: "aprovado",
    });
  });
  it("identifica a origem e quem registrou a resposta", async () => {
    expect((await submit()).status).toBe(200);
    expect(storage.submitPlanApprovalResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        reviewVersion: 100,
        expectedPlanId: "pl",
        reviewerName: "Marina",
        comment: expect.stringMatching(/WhatsApp.*Ana/),
      }),
    );
  });
  it("não registra um retorno externo de texto, sem autor ou ajuste sem motivo", async () => {
    for (const patch of [
      { reviewVersion: 1 },
      { reviewerName: " " },
      { status: "changes_requested" },
      { source: "Outro" },
    ])
      expect((await submit(patch)).status).toBe(400);
    expect(storage.submitPlanApprovalResponse).not.toHaveBeenCalled();
  });
  it("recusa itens de outro plano ou sem acesso à lista e papéis sem permissão", async () => {
    vi.mocked(storage.getTask).mockResolvedValueOnce({ ...task, planId: "outra" });
    expect((await submit()).status).toBe(403);
    vi.mocked(getCurrentUser).mockResolvedValueOnce({ ...user, accessibleListKinds: [] });
    expect((await submit()).status).toBe(403);
    vi.mocked(getCurrentUser).mockResolvedValueOnce({ ...user, role: "diretor_criativo" });
    expect((await submit()).status).toBe(403);
    expect(storage.submitPlanApprovalResponse).not.toHaveBeenCalled();
  });
});
