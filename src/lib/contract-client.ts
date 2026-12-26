// A ponte entre o cadastro do cliente e o contrato.
//
// Os dados das partes moram num lugar só, a ficha do projeto. Enquanto o
// contrato é rascunho, ele lê a ficha na hora: corrigir o endereço lá já corrige
// aqui. Quando ele é enviado, os dados são gravados dentro dele e param de
// mudar, porque a partir daí existe uma cópia na mão do cliente.

import { CLIENT_FIELDS } from "./client-fields";
import { contractTemplate } from "./contract-templates";
import { derivedFields, missingInputKeys, parseFaixas, renderContract, type ContractFields } from "./contract-render";
import { CONTRACT_FIELD_BY_KEY } from "./contract-templates";
import { documentProblem } from "./documento";
import { formatarReais } from "./numero-extenso";
import type { Contract, ContractStatus, Project, ProjectProfile } from "./types";

type Ficha = Partial<ProjectProfile> | null | undefined;

/** Campo do contrato → campo da ficha. */
export const PARTY_FIELDS = {
  contratante_nome: "razaoSocial",
  contratante_documento: "documento",
  contratante_endereco: "endereco",
  contratante_email: "responsavelEmail",
  contratante_representante: "representanteNome",
  contratante_representante_cpf: "representanteCpf",
} as const satisfies Record<string, keyof ProjectProfile>;
export const isPartyField = (key: string): key is keyof typeof PARTY_FIELDS => Object.hasOwn(PARTY_FIELDS, key);

export function clientFields(profile: Ficha): ContractFields {
  const fields: ContractFields = {};
  for (const [field, source] of Object.entries(PARTY_FIELDS)) {
    const value = profile?.[source]?.trim();
    if (value) fields[field] = value;
  }
  return fields;
}

/** O contrato como ele deve ser lido hoje. Só o rascunho acompanha a ficha. */
export function withClient(contract: Contract, project: Pick<Project, "name"> | undefined, profile: Ficha): Contract {
  if (contract.status !== "rascunho" || !contract.projectId) return contract;
  return { ...contract, fields: { ...contract.fields, marca: contract.fields.marca || project?.name || "", ...clientFields(profile) } };
}

/** O que cada situação permite. Fora do rascunho o texto está travado. */
export const NEXT_STATUS: Record<ContractStatus, ContractStatus[]> = {
  rascunho: ["enviado", "assinado"],
  enviado: ["assinado", "rascunho"],
  assinado: ["encerrado", "rascunho"],
  encerrado: ["assinado"],
};
export const isLocked = (contract: Pick<Contract, "status">) => contract.status !== "rascunho";
/** Assinar é a passagem que inicia as coisas: linha do tempo, Financeiro e Onboarding. */
export const isSigning = (from: ContractStatus, to: ContractStatus) => to === "assinado" && (from === "rascunho" || from === "enviado");

const digits = (value = "") => value.replace(/\D/g, "").length;

/** As chaves que faltam para o contrato poder sair. */
export function contractPending(contract: Contract): string[] {
  const { missing } = renderContract(contract.body, contract.fields, contract.paymentMode, contract.paymentStructure);
  const keys = new Set(missingInputKeys(missing, contract.fields));
  // A qualificação do cliente se monta com o que houver, então um CNPJ sem
  // ninguém assinando passaria em silêncio. Aqui ele aparece.
  if (contract.body.includes("{{contratante_qualificacao}}")) {
    const empty = (key: string) => !contract.fields[key]?.trim();
    for (const key of ["contratante_nome", "contratante_documento", "contratante_endereco"]) if (empty(key)) keys.add(key);
    keys.delete("contratante_email");
    keys.delete("contratante_representante");
    keys.delete("contratante_representante_cpf");
    if (digits(contract.fields.contratante_documento) !== 11) {
      if (empty("contratante_representante")) keys.add("contratante_representante");
      if (empty("contratante_representante_cpf")) keys.add("contratante_representante_cpf");
    }
  }
  for (const key of Object.keys(DOCUMENT_KEYS)) if (documentIssue(contract, key)) keys.add(key);
  return [...keys];
}

const DOCUMENT_KEYS: Record<string, "cpf" | undefined> = { contratante_documento: undefined, contratante_representante_cpf: "cpf" };

/** CPF ou CNPJ preenchido, mas errado: iria assim para dentro do contrato. */
function documentIssue({ body, fields }: Contract, key: string): string {
  if (!["contratante_qualificacao", "contratante_assinatura", key].some((name) => body.includes(`{{${name}}}`))) return "";
  // Pessoa física assina por si: o CPF do representante nem aparece na tela.
  if (key === "contratante_representante_cpf" && digits(fields.contratante_documento) === 11) return "";
  return documentProblem(fields[key] || "", DOCUMENT_KEYS[key]);
}
/** O que falta, do jeito que a pessoa lê: campo vazio ou número errado. */
export const pendingLabel = (contract: Contract, key: string) => (Object.hasOwn(DOCUMENT_KEYS, key) && documentIssue(contract, key) ? `${fieldLabel(key)} (${documentIssue(contract, key).startsWith("Faltam") ? "faltam números" : "número não existe"})` : fieldLabel(key));

/** O mesmo nome que a pessoa vê no campo, para achar o que falta. */
export const fieldLabel = (key: string) => (isPartyField(key) ? CLIENT_FIELDS[PARTY_FIELDS[key]].label : CONTRACT_FIELD_BY_KEY.get(key)?.label || key);

/** Modelos que seguem mês a mês depois do prazo mínimo. */
export const isOpenEnded = (templateId: string) => templateId === "pet_performance" || templateId === "pet_organico";

/** Mensalidade assinada segue valendo depois do prazo, até alguém encerrar. Só projeto fechado acaba sozinho. */
export const keepsGoing = (contract: Pick<Contract, "paymentStructure">) => contract.paymentStructure !== "projeto";

/** Valor combinado depois da assinatura. O texto assinado não muda; a conta do mês, sim. */
export type ValueChange = { from: string; cents: number };
export const valueChanges = (fields: ContractFields): ValueChange[] =>
  (fields.valores_novos || "").split("\n").flatMap((line) => {
    const [, from, cents] = line.match(/^(\d{4}-\d{2}) (\d+)$/) ?? [];
    return from ? [{ from, cents: Number(cents) }] : [];
  });
/** Um valor novo vale daquele mês em diante, no lugar do que já estava marcado para depois. */
export const withValue = (fields: ContractFields, change: ValueChange): ContractFields => ({
  ...fields,
  valores_novos: [...valueChanges(fields).filter((item) => item.from < change.from), change].map((item) => `${item.from} ${item.cents}`).join("\n"),
});
export const valueAt = (fields: ContractFields, month: string) => valueChanges(fields).findLast((item) => item.from <= month);

export type ContractFigures = { value: string; detail: string; total: string; start: string; end: string; months: number };

/** Os números do contrato, prontos para a lista, o resumo e o PDF. */
export function contractFigures(contract: Pick<Contract, "fields" | "paymentMode" | "paymentStructure">): ContractFigures {
  const { fields, paymentMode, paymentStructure } = contract;
  const derived = derivedFields(fields, paymentMode, paymentStructure);
  const months = Number(derived.vigencia_meses) || 0;
  const total = derived.valor_total_formatado ? "R$ " + derived.valor_total_formatado : "";
  const base = { total, start: fields.vigencia_inicio || "", end: derived.vigencia_fim || "", months };
  const time = months ? `${months} ${months === 1 ? "mês" : "meses"}` : "";
  if (paymentStructure === "projeto") {
    const parts = Math.trunc(Number(fields.parcelas)) || 0;
    return { ...base, value: total, detail: parts > 1 ? `em ${parts} parcelas` : "valor fechado" };
  }
  const tiers = paymentStructure === "escalonado" ? parseFaixas(fields.escalonamento) : [];
  if (tiers.length) return { ...base, value: `R$ ${formatarReais(tiers[0].valor)}`, detail: `sobe até R$ ${formatarReais(tiers.at(-1)!.valor)}` };
  return { ...base, value: derived.valor_mensal_formatado ? "R$ " + derived.valor_mensal_formatado : "", detail: ["por mês", time].filter(Boolean).join(", ") };
}

/** O valor cobrado hoje: o do contrato ou o último combinado depois dele. */
export function currentFigures(contract: Pick<Contract, "fields" | "paymentMode" | "paymentStructure">, month: string): Pick<ContractFigures, "value" | "detail"> {
  const now = keepsGoing(contract) ? valueAt(contract.fields, month) : undefined;
  if (!now) return contractFigures(contract);
  return { value: `R$ ${formatarReais(now.cents / 100)}`, detail: `por mês, desde ${now.from.split("-").reverse().join("/")}` };
}

/** O serviço contratado. O contrato feito do zero não tem modelo: vale o começo do nome dele. */
export const contractService = (contract: Pick<Contract, "templateId" | "title">) => (contract.templateId !== "branco" && contractTemplate(contract.templateId)?.label) || contract.title.split(" · ")[0];

/** "Performance · Casa Caramelo": o nome com que um contrato nasce. */
export const contractTitle = (templateId: string, projectName: string) => [contractTemplate(templateId)?.label || "Contrato", projectName].filter(Boolean).join(" · ");
