import { approvalDisplay } from "./approval-history";
import { canReviewItem } from "./approval-workflow";
import type { DashboardItem } from "@/components/client-dashboard";

export type StepTone = "done" | "client" | "adjust" | "ready" | "missing" | "locked" | "working";
export type ApprovalStep = { label: string; tone: StepTone };

export const isCreativeStage = (item: DashboardItem) => item.reviewVersion >= 100;
export const isProblem = (item: DashboardItem) => item.status === "problema";
// O que mostrar no selo: depois de um pedido, ele acompanha o que a equipe fez.
export const displayStatus = (item: DashboardItem) =>
  approvalDisplay({
    approvalStatus: item.approvalStatus,
    reviewVersion: item.reviewVersion,
    taskStatus: item.status,
    hadRequest: (item.history || []).some(
      (entry) => entry.action !== "approved" && (entry.stage === "creative") === isCreativeStage(item),
    ),
  });
export const isResolvedForClient = (item: DashboardItem) =>
  !isProblem(item) && displayStatus(item) !== "pending" && displayStatus(item) !== "resent";

/** As duas etapas de Planos (texto e material), com as palavras de quem aprova. */
export function clientSteps(item: DashboardItem): [ApprovalStep, ApprovalStep] {
  const display = displayStatus(item);
  const current: ApprovalStep =
    display === "resent"
      ? { label: "Nova versão para você", tone: "client" }
      : display === "pending"
        ? canReviewItem(item)
          ? { label: "Esperando você", tone: "client" }
          : { label: "Em preparo", tone: "working" }
        : display === "changes_requested"
          ? { label: "Em ajuste", tone: "adjust" }
          : display === "rejected"
            ? { label: "Reprovado", tone: "adjust" }
            : { label: display === "adjusted" ? "Ajuste aplicado" : display === "released" ? "Liberado" : "Aprovado", tone: "done" };
  if (isCreativeStage(item)) return [{ label: "Aprovado", tone: "done" }, current];
  const next: ApprovalStep = ["aprovado", "finalizado"].includes(item.status)
    ? { label: "Concluído", tone: "done" }
    : current.tone === "done"
      ? { label: "Em produção", tone: "working" }
      : { label: "Depois do texto", tone: "locked" };
  return [current, next];
}

/** Só a etapa que está valendo agora, para onde cabe uma frase. */
export function currentStep(item: DashboardItem): ApprovalStep {
  const [text, material] = clientSteps(item);
  return text.tone === "done" ? material : text;
}

export type ClientQueue = "pending" | "working" | "resolved";
/** A fila em que o cliente procura o conteúdo. */
export function clientQueue(item: DashboardItem): ClientQueue {
  if (clientSteps(item).some((step) => step.tone === "client")) return "pending";
  return isResolvedForClient(item) ? "resolved" : "working";
}
