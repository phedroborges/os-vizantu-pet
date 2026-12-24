import { missingForApproval } from "./task-readiness";
import type { Task, PlanItemApproval } from "./types";
import type { ApprovalStage } from "./approval-workflow";

// Uma fila por item. Um vídeo em revisão não deve reabrir o texto de outro.
/** O que falta para o item entrar na rodada: vazio está pronto, null não é desta fila. */
export function missingForRound(task: Task, approval: PlanItemApproval | undefined, stage: ApprovalStage) {
  const creative = (approval?.reviewVersion ?? 1) >= 100;
  if (stage === "copy") {
    if (creative || approval?.status === "approved" || !["rascunho", "ajuste"].includes(task.status)) return null;
  } else if ((creative && approval?.status === "approved") || !["revisao", "em_criacao"].includes(task.status))
    return null;
  return missingForApproval(task, stage);
}
export function readyForRound(task: Task, approval: PlanItemApproval | undefined, stage: ApprovalStage) {
  return missingForRound(task, approval, stage)?.length === 0;
}
export function externalReviewNote(source: "WhatsApp" | "Drive", author: string, note: string) {
  return ["Via " + source + " · registrado por " + author, note.trim()].filter(Boolean).join("\n");
}
