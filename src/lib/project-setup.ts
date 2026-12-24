// O começo de um projeto: dados, serviço, contrato, informações e pronto.
//
// O projeto existe desde o primeiro passo. `setupStep` guarda onde a pessoa
// parou, para continuar outro dia, e vira nulo quando o ambiente está pronto.

import { contractFigures } from "./contract-client";
import { contractTemplate, isPetTemplate } from "./contract-templates";
import type { OnboardingPatch } from "./onboarding/checklist";
import type { TimelineInput, TimelineItem } from "./timeline/model";
import type { Contract, ProjectProfile, SetupStep } from "./types";

export const SETUP_STEPS: { id: SetupStep; label: string }[] = [
  { id: "dados", label: "Dados" },
  { id: "servico", label: "Serviço" },
  { id: "contrato", label: "Contrato" },
  { id: "projeto", label: "Projeto" },
];
export const isSetupStep = (value: unknown): value is SetupStep => SETUP_STEPS.some((step) => step.id === value);
/** Serviço e contrato são do dono: quem não escreve contrato pula os dois. */
export const setupSteps = (canContract: boolean) => SETUP_STEPS.filter((step) => canContract || (step.id !== "servico" && step.id !== "contrato"));

const milestone = (title: string, startsOn: string, detail: string, today: string): TimelineInput => ({
  kind: "marco", title, detail, startsOn, endsOn: null, saidOn: today, status: "vigente", sourceId: null, sourceLabel: "Registro automático do Vizantu OS",
});

export const STARTED = "Projeto criado no Vizantu OS";

/** O que o começo do projeto escreve na linha do tempo. */
export function startTimeline(profile: Partial<ProjectProfile> | null | undefined, contract: Contract | undefined, today: string): TimelineInput[] {
  const service = contract ? contractTemplate(contract.templateId)?.label || contract.title : "";
  const items = [milestone(STARTED, today, service ? `Serviço escolhido: ${service}.` : "", today)];
  const goal = profile?.desejo?.trim();
  if (goal) items.push({ kind: "objetivo", title: goal.split("\n")[0].slice(0, 300), detail: goal.includes("\n") ? goal : "", startsOn: contract?.fields.vigencia_inicio || today, endsOn: null, saidOn: today, status: "vigente", sourceId: null, sourceLabel: "Cadastro do projeto" });
  return items;
}

export function startChecks(profile: Partial<ProjectProfile> | null | undefined, team: string[]): OnboardingPatch {
  const checks: Record<string, boolean> = {};
  if (team.length) checks["base.responsavel"] = true;
  if (profile?.responsavelNome?.trim() && profile.responsavelTelefone?.trim()) checks["base.contato"] = true;
  if (profile?.desejo?.trim()) checks["base.objetivo"] = true;
  return { checks };
}

export const SIGNED = "Contrato assinado";
const signedDetail = (contract: Contract) => {
  const { value, detail } = contractFigures(contract);
  return contract.title + (value ? `: ${value} ${detail}.` : ".");
};
export const signedTimeline = (contract: Contract, day: string, today: string) => milestone(SIGNED, day, signedDetail(contract), today);
/** O marco deste contrato, se ele já foi escrito. */
export const signedMilestone = (items: TimelineItem[], contract: Contract) => items.find((item) => item.kind === "marco" && item.title === SIGNED && item.detail.startsWith(contract.title));

/** O contrato assinado responde estes itens do Onboarding sozinho. */
export function signedChecks(contract: Contract): OnboardingPatch {
  return { checks: { "base.escopo": true, "base.verba": true, ...(isPetTemplate(contract.templateId) ? { "base.lgpd": true } : {}) } };
}

/** O que mostrar depois de assinar: cada coisa que começou, ou por que não. */
export type SigningResult = { timeline: boolean; onboarding: boolean; entries: number; warning?: string; note?: string };
