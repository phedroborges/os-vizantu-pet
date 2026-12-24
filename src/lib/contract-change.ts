// As regras de mudança de um contrato, num lugar só. O servidor aplica e a
// prévia simula com esta mesma função.

import { contractPending, fieldLabel, isPartyField, isSigning, NEXT_STATUS } from "./contract-client";
import { buildPaymentClause, PAYMENT_STRUCTURES, replacePaymentClause, type ContractTemplateId, type PaymentMode, type PaymentStructure } from "./contract-templates";
import { CONTRACT_STATUSES, type Contract, type ContractStatus } from "./types";

export type ContractPatch = Partial<Pick<Contract, "title" | "status" | "fields" | "body" | "paymentMode" | "paymentStructure" | "projectId">> & {
  /** Dia em que foi assinado, quando a mudança é a assinatura. */
  signedOn?: string;
  /** Último dia do contrato, quando a mudança é o encerramento. */
  endedOn?: string;
};
export class ContractRuleError extends Error {}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function changeContract(contract: Contract, change: ContractPatch, today: string): { patch: Omit<ContractPatch, "signedOn" | "endedOn">; effect?: "sign" | "undo"; day: string } {
  const { signedOn, endedOn, ...input } = change;
  const patch = Object.fromEntries(["title", "status", "fields", "body", "paymentMode", "paymentStructure", "projectId"].flatMap((key) => (input[key as keyof typeof input] === undefined ? [] : [[key, input[key as keyof typeof input]]]))) as Omit<ContractPatch, "signedOn" | "endedOn">;

  if (patch.status !== undefined && !CONTRACT_STATUSES.some((status) => status.value === patch.status)) throw new ContractRuleError("Situação de contrato inválida.");
  if (patch.paymentStructure !== undefined && !PAYMENT_STRUCTURES.some((item) => item.id === patch.paymentStructure)) throw new ContractRuleError("Estrutura de pagamento inválida.");
  if (patch.paymentMode !== undefined && patch.paymentMode !== "pre" && patch.paymentMode !== "pos") throw new ContractRuleError("Forma de cobrança inválida.");
  if (patch.fields !== undefined && (!patch.fields || typeof patch.fields !== "object" || Array.isArray(patch.fields))) throw new ContractRuleError("Dados do contrato inválidos.");

  const content = (["fields", "body", "paymentMode", "paymentStructure", "projectId"] as const).some((key) => patch[key] !== undefined);
  if (content && contract.status !== "rascunho") throw new ContractRuleError("Este contrato está travado. Volte para rascunho antes de mudar o texto.");

  // Trocar a estrutura (ou o pré/pós) reescreve SÓ a cláusula 3. É a única
  // parte do documento que depende dessa escolha, e reconstruir o contrato
  // inteiro apagaria qualquer ajuste feito nas outras cláusulas.
  if ((patch.paymentStructure !== undefined || patch.paymentMode !== undefined) && patch.body === undefined) {
    const structure = (patch.paymentStructure ?? contract.paymentStructure) as PaymentStructure;
    const mode = (patch.paymentMode ?? contract.paymentMode) as PaymentMode;
    patch.body = replacePaymentClause(contract.body, buildPaymentClause(contract.templateId as ContractTemplateId, structure, mode));
  }
  // Num contrato com projeto, os dados das partes moram na ficha. Guardar uma
  // cópia no rascunho faria o dado apagado lá voltar aqui.
  if (patch.fields && contract.projectId) patch.fields = Object.fromEntries(Object.entries(patch.fields).filter(([key]) => !isPartyField(key)));

  const from = contract.status;
  const to: ContractStatus = patch.status ?? from;
  if (to === from) return { patch, day: today };
  if (!NEXT_STATUS[from].includes(to)) throw new ContractRuleError("Essa mudança de situação não é possível.");
  if (from === "rascunho") {
    const next = { ...contract, ...patch, fields: { ...contract.fields, ...patch.fields } };
    const pending = contractPending(next);
    if (pending.length) throw new ContractRuleError(`Falta preencher: ${pending.map(fieldLabel).join(", ")}.`);
    // Aqui os dados do cliente entram no contrato e param de acompanhar a ficha.
    patch.fields = next.fields;
  }
  if (isSigning(from, to)) {
    if (!(patch.projectId ?? contract.projectId)) throw new ContractRuleError("Ligue o contrato a um projeto antes de marcar como assinado.");
    const day = signedOn && DAY.test(signedOn) ? signedOn : today;
    patch.fields = { ...contract.fields, ...patch.fields, assinado_em: day };
    return { patch, effect: "sign", day };
  }
  // O último dia fica no contrato: é até ele que o valor conta no Financeiro.
  if (to === "encerrado") {
    const day = endedOn && DAY.test(endedOn) ? endedOn : today;
    if (contract.fields.vigencia_inicio && day < contract.fields.vigencia_inicio) throw new ContractRuleError("O último dia não pode ser antes do início do contrato.");
    patch.fields = { ...contract.fields, encerrado_em: day };
  }
  if (from === "encerrado") patch.fields = Object.fromEntries(Object.entries(contract.fields).filter(([key]) => key !== "encerrado_em"));
  if (from === "assinado" && to === "rascunho") return { patch, effect: "undo", day: today };
  return { patch, day: today };
}

/** O contrato depois da mudança, para a tela não esperar o servidor. */
export function applyChange(contract: Contract, change: ContractPatch, today: string): Contract {
  const { patch } = changeContract(contract, change, today);
  const next = { ...contract, ...patch, fields: { ...contract.fields, ...patch.fields } } as Contract;
  if (next.status !== "encerrado") delete next.fields.encerrado_em;
  return next;
}
