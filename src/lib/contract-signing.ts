// O que a assinatura começa, e o que desfazer a assinatura desmancha.
//
// O contrato já está salvo quando isto roda. Cada parte é independente: se o
// Financeiro falhar, o marco da linha do tempo continua valendo, e a tela diz
// exatamente o que faltou em vez de fingir que deu tudo certo.

import { contractEntries } from "./finance/calculations";
import { mutateFinance } from "./finance/storage";
import { saveOnboarding, todayInSaoPaulo } from "./onboarding/store";
import { signedChecks, signedMilestone, signedTimeline, type SigningResult } from "./project-setup";
import { createTimelineItem, deleteTimelineItem, listTimeline, updateTimelineItem } from "./timeline/store";
import type { Contract } from "./types";

const reason = (error: unknown) => (error instanceof Error ? error.message : "erro desconhecido");

export async function startSigned(contract: Contract, day: string, actor: string): Promise<SigningResult> {
  const projectId = contract.projectId;
  if (!projectId) return { timeline: false, onboarding: false, entries: 0, warning: "Sem projeto ligado, nada foi iniciado." };
  const input = signedTimeline(contract, day, todayInSaoPaulo());
  const [timeline, onboarding, finance] = await Promise.allSettled([
    listTimeline(projectId).then((items) => {
      const previous = signedMilestone(items, contract);
      return previous ? updateTimelineItem(projectId, previous.id, input) : createTimelineItem(projectId, input, actor);
    }),
    saveOnboarding(projectId, signedChecks(contract)),
    mutateFinance({ action: "importContract", contractId: contract.id, resync: true }, actor),
  ]);
  const failed = [
    timeline.status === "rejected" && `Linha do tempo: ${reason(timeline.reason)}`,
    onboarding.status === "rejected" && `Onboarding: ${reason(onboarding.reason)}`,
    finance.status === "rejected" && `Financeiro: ${reason(finance.reason)}`,
  ].filter(Boolean);
  return {
    timeline: timeline.status === "fulfilled",
    onboarding: onboarding.status === "fulfilled",
    entries: finance.status === "fulfilled" ? contractEntries(contract).entries.length : 0,
    ...(failed.length ? { warning: failed.join(" ") } : {}),
  };
}

/** Os itens do Onboarding ficam marcados: alguém pode ter conferido por fora. */
export async function undoSigned(contract: Contract, actor: string): Promise<string | undefined> {
  const projectId = contract.projectId;
  if (!projectId) return;
  const results = await Promise.allSettled([
    listTimeline(projectId).then((items) => {
      const milestone = signedMilestone(items, contract);
      return milestone ? deleteTimelineItem(projectId, milestone.id) : false;
    }),
    contractEntries(contract).entries.length ? mutateFinance({ action: "removeContract", seriesId: contract.id }, actor) : undefined,
  ]);
  const failed = results.flatMap((result, i) => (result.status === "rejected" ? [`${["Linha do tempo", "Financeiro"][i]}: ${reason(result.reason)}`] : []));
  return failed.join(" ") || undefined;
}
