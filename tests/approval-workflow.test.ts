import { describe, expect, it } from "vitest";
import { canReviewItem, approvalRound, approvalStage, derivePlanStage, formatRequiresCapture, needsCapture, nextApprovalReviewVersion, planStageLabel, settleApproval, summarizeApprovalRound, taskStatusAfterClientDecision } from "../src/lib/approval-workflow";

describe("finalizado é absoluto", () => {
  it("conta como criativo aprovado o que foi finalizado sem resposta do cliente", () => {
    expect(settleApproval({ status: "pending", reviewVersion: 100 }, "finalizado")).toEqual({ status: "approved", reviewVersion: 100 });
    // Mesmo que o texto nunca tenha sido aprovado, ou tenha ficado em ajuste.
    expect(settleApproval({ status: "pending", reviewVersion: 1 }, "finalizado")).toEqual({ status: "approved", reviewVersion: 100 });
    expect(settleApproval({ status: "changes_requested", reviewVersion: 2 }, "finalizado")).toEqual({ status: "approved", reviewVersion: 100 });
  });

  it("não mexe no que ainda não foi finalizado", () => {
    const pendente = { status: "pending" as const, reviewVersion: 100 };
    expect(settleApproval(pendente, "aprovado")).toBe(pendente);
    expect(settleApproval(pendente, "para_aprovacao")).toBe(pendente);
  });

  it("um plano com tudo finalizado fecha como aprovado", () => {
    const approvals = [{ status: "pending" as const, reviewVersion: 1 }, { status: "pending" as const, reviewVersion: 100 }].map((approval) => settleApproval(approval, "finalizado"));
    expect(derivePlanStage({ hasClientLink: true, approvals, taskCount: 2 })).toBe("aprovado");
    expect(summarizeApprovalRound(approvals, "creative")).toMatchObject({ total: 2, reviewed: 2, approved: 2, fullyReviewed: true });
  });
});

describe("fluxo de aprovação em duas etapas", () => {
  it("separa versões de texto e criativo em rodadas legíveis", () => {
    expect(approvalStage(2)).toBe("copy");
    expect(approvalRound(2)).toBe(2);
    expect(approvalStage(101)).toBe("creative");
    expect(approvalRound(101)).toBe(2);
  });

  it("considera qualquer decisão como conteúdo revisado", () => {
    const summary = summarizeApprovalRound([
      { status: "approved", reviewVersion: 1 },
      { status: "changes_requested", reviewVersion: 1 },
      { status: "rejected", reviewVersion: 1 },
      { status: "pending", reviewVersion: 1 },
    ], "copy");
    expect(summary.reviewedRate).toBe(75);
    expect(summary.approvalRate).toBe(25);
    expect(summary.fullyReviewed).toBe(false);
  });

  it("marca 100% revisado mesmo quando nem tudo foi aprovado", () => {
    const summary = summarizeApprovalRound([
      { status: "approved", reviewVersion: 1 },
      { status: "changes_requested", reviewVersion: 1 },
      { status: "rejected", reviewVersion: 1 },
    ], "copy");
    expect(summary.reviewedRate).toBe(100);
    expect(summary.approvalRate).toBe(33);
    expect(summary.fullyReviewed).toBe(true);
  });

  it("mantém texto e criativo coerentes com o status interno", () => {
    expect(taskStatusAfterClientDecision("copy", "approved", false)).toBe("pronto_para_criacao");
    expect(taskStatusAfterClientDecision("copy", "approved", true)).toBe("aguardando_captacao");
    expect(taskStatusAfterClientDecision("copy", "changes_requested")).toBe("ajuste");
    expect(taskStatusAfterClientDecision("copy", "rejected")).toBe("problema");
    expect(taskStatusAfterClientDecision("creative", "approved")).toBe("aprovado");
    expect(taskStatusAfterClientDecision("creative", "changes_requested")).toBe("ajuste");
    expect(taskStatusAfterClientDecision("creative", "rejected")).toBe("problema");
  });

  it("manda somente formatos de vídeo para captação", () => {
    expect(formatRequiresCapture(["Vídeo"])).toBe(true);
    expect(formatRequiresCapture(["Reels"])).toBe(true);
    expect(formatRequiresCapture(["Carrossel"])).toBe(false);
    expect(formatRequiresCapture(["Estático", "Impresso"])).toBe(false);
    expect(formatRequiresCapture(["Stories"])).toBe(false);
  });

  it("abre a primeira rodada de texto ao enviar pelo status", () => {
    expect(nextApprovalReviewVersion(undefined, "aprovacao_copy", false)).toBe(1);
  });

  it("reabre uma nova rodada de texto após ajuste ou reprovação", () => {
    expect(nextApprovalReviewVersion({ status: "changes_requested", reviewVersion: 1 }, "aprovacao_copy", true)).toBe(2);
    expect(nextApprovalReviewVersion({ status: "rejected", reviewVersion: 2 }, "aprovacao_copy", false)).toBe(3);
  });

  it("só inicia a criação quando o status e o link estão prontos", () => {
    expect(nextApprovalReviewVersion({ status: "approved", reviewVersion: 1 }, "para_aprovacao", false)).toBeUndefined();
    expect(nextApprovalReviewVersion({ status: "approved", reviewVersion: 1 }, "para_aprovacao", true)).toBe(100);
  });

  it("libera cada criativo sem depender de uma decisão anterior de texto", () => {
    for (const current of [undefined, ...(["pending", "approved", "changes_requested", "rejected"] as const).map((status) => ({ status, reviewVersion: 1 }))]) {
      expect(nextApprovalReviewVersion(current, "para_aprovacao", true)).toBe(100);
      expect(nextApprovalReviewVersion(current, "para_aprovacao", false)).toBeUndefined();
      expect(nextApprovalReviewVersion(current, "pronto_para_criacao", true)).toBeUndefined();
    }
  });

  it("não duplica uma rodada pendente quando o conteúdo é salvo novamente", () => {
    expect(nextApprovalReviewVersion({ status: "pending", reviewVersion: 100 }, "para_aprovacao", true)).toBeUndefined();
  });

  it("só permite responder a etapa disponível e ainda não decidida", () => {
    const item = { status: "para_aprovacao", materialLink: "https://example.com/creative", reviewVersion: 100, approvalStatus: "pending" as const };
    expect(canReviewItem(item)).toBe(true);
    expect(canReviewItem({ ...item, materialLink: "  " })).toBe(false);
    expect(canReviewItem({ ...item, status: "ajuste" })).toBe(false);
    expect(canReviewItem({ ...item, approvalStatus: "approved" })).toBe(false);
    expect(canReviewItem({ ...item, reviewVersion: 1 })).toBe(false);
    expect(canReviewItem({ ...item, reviewVersion: 1, status: "aprovacao_copy" })).toBe(true);
  });

  it("reabre uma nova rodada de criativo com o link do material", () => {
    expect(nextApprovalReviewVersion({ status: "changes_requested", reviewVersion: 100 }, "para_aprovacao", true)).toBe(101);
    expect(nextApprovalReviewVersion({ status: "rejected", reviewVersion: 101 }, "para_aprovacao", false)).toBeUndefined();
  });
});

describe("etapa derivada do plano", () => {
  const creative = (status: "pending" | "approved" | "changes_requested" | "rejected") => ({ status, reviewVersion: 100 });
  const copy = (status: "pending" | "approved") => ({ status, reviewVersion: 1 });

  it("fica em rascunho enquanto não existe link de aprovação", () => {
    expect(derivePlanStage({ hasClientLink: false, approvals: [], taskCount: 0 })).toBe("rascunho");
    expect(derivePlanStage({ hasClientLink: false, approvals: [], taskCount: 14 })).toBe("rascunho");
  });

  it("vira ativo assim que o link de aprovação existe, mesmo sem nada enviado", () => {
    expect(derivePlanStage({ hasClientLink: true, approvals: [], taskCount: 20 })).toBe("ativo");
  });

  it("segue ativo durante as rodadas de aprovação", () => {
    expect(derivePlanStage({ hasClientLink: true, approvals: [copy("approved"), copy("approved")], taskCount: 2 })).toBe("ativo");
    expect(derivePlanStage({ hasClientLink: true, approvals: [creative("pending"), creative("approved")], taskCount: 2 })).toBe("ativo");
  });

  it("fecha em aprovado quando o cliente aprova todos os criativos", () => {
    expect(derivePlanStage({ hasClientLink: true, approvals: [creative("approved"), creative("approved")], taskCount: 2 })).toBe("aprovado");
  });

  it("não fecha com criativo reprovado nem com item de fora da rodada", () => {
    expect(derivePlanStage({ hasClientLink: true, approvals: [creative("approved"), creative("rejected")], taskCount: 2 })).toBe("ativo");
    expect(derivePlanStage({ hasClientLink: true, approvals: [creative("approved")], taskCount: 3 })).toBe("ativo");
  });

  it("traduz as etapas pro português", () => {
    expect(planStageLabel("ativo")).toBe("Ativo");
    expect(planStageLabel("aprovado")).toBe("Aprovado");
  });
});

it("o tipo do pacote decide se o texto aprovado ainda espera captação", () => {
  expect(needsCapture(["Reels"], "capture")).toBe(true);
  expect(needsCapture(["Reels"], "creation")).toBe(false);
  expect(needsCapture(["Carrossel"], "capture")).toBe(false);
  expect(needsCapture(["Reels"])).toBe(true);
});
