import { describe, expect, it } from "vitest";
import { isRecorded, isReleased, packagePrep, prepSummary, reorder } from "@/lib/package-prep";
import type { PlanItemApproval, TaskStatus } from "@/lib/types";

const piece = (id: string, status: TaskStatus, description = "**Roteiro**\nAbrir na recepção.") => ({ id, status, description });
const pack = { packageKind: "capture" as const, recordingAssigneeId: "ana", editingAssigneeId: "bia", clientProduces: undefined };
const prep = (tasks: ReturnType<typeof piece>[], extra = {}, date = "2026-12-20", approvals: PlanItemApproval[] = []) => packagePrep({ pack: { ...pack, ...extra }, date, tasks, approvals });

describe("preparo do pacote", () => {
  it("diz só o que falta, com a conta certa", () => {
    const state = prep([piece("a", "aprovacao_copy"), piece("b", "aguardando_captacao", "")], { recordingAssigneeId: undefined }, "");
    expect(prepSummary(state)).toBe("Falta a data, quem grava, 1 texto e liberar 1 texto");
    expect(state.steps.find((step) => step.key === "liberados")?.firstMissing).toBe("a");
  });
  it("libera a gravação quando tudo está em ordem e fecha quando tudo foi gravado", () => {
    expect(prepSummary(prep([piece("a", "aguardando_captacao")]))).toBe("Tudo pronto");
    const done = prep([piece("a", "pronto_para_criacao"), piece("b", "finalizado")]);
    expect(done.finished).toBe(true);
    expect(prepSummary(done)).toBe("Tudo gravado");
  });
  it("sem gravação, não cobra quem grava; e o cliente pode ser quem cria", () => {
    const state = prep([piece("a", "pronto_para_criacao")], { packageKind: "creation", recordingAssigneeId: undefined, editingAssigneeId: undefined, clientProduces: true });
    expect(state.steps.some((step) => step.key === "grava")).toBe(false);
    expect(prepSummary(state)).toBe("Tudo pronto");
  });
  it("pacote vazio nunca aparece como pronto, e o reprovado não segura os outros", () => {
    expect(prepSummary(prep([]))).toBe("Sem conteúdo ainda");
    expect(prep([piece("a", "aguardando_captacao"), piece("b", "problema", "")]).missing).toBe(0);
  });
  it("ajuste de texto segura a gravação; ajuste de arte não", () => {
    const approval = (reviewVersion: number) => [{ taskId: "a", status: "changes_requested", reviewVersion, updatedAt: "" }] as PlanItemApproval[];
    expect(isReleased(piece("a", "ajuste"), approval(1))).toBe(false);
    expect(isReleased(piece("a", "ajuste"), approval(101))).toBe(true);
    expect(isRecorded(piece("a", "aguardando_captacao"), [])).toBe(false);
  });
  it("reordenar grava só o que mudou e respeita as pontas", () => {
    const tasks = [0, 1, 2].map((sequenceOrder) => ({ id: "t" + sequenceOrder, sequenceOrder }));
    const { order, changed } = reorder(tasks, "t0", 1);
    expect(order.map((task) => task.id)).toEqual(["t1", "t0", "t2"]);
    expect(changed.map((task) => task.id).sort()).toEqual(["t0", "t1"]);
    expect(reorder(tasks, "t0", -1).changed).toEqual([]);
  });
});
