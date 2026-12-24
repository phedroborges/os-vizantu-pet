// Os dados do cliente que o contrato usa, com rótulo, máscara e conferência. A
// mesma lista serve ao cadastro do projeto, ao projeto novo e ao contrato.
import { documentProblem, formatCpf, formatDocument, formatPhone } from "./documento";
import type { ProjectProfile } from "./types";

export type ClientFieldKey = keyof ProjectProfile;
export type ClientFieldInfo = { label: string; hint?: string; placeholder?: string; wide?: boolean; numeric?: boolean; type?: "email" | "tel"; format?: (value: string) => string; problem?: (value: string) => string };

export const CLIENT_FIELDS = {
  razaoSocial: { label: "Razão social", hint: "Como está no cartão CNPJ. Se for pessoa física, o nome completo." },
  documento: { label: "CNPJ ou CPF", placeholder: "00.000.000/0000-00", numeric: true, format: formatDocument, problem: documentProblem },
  endereco: { label: "Endereço completo", placeholder: "Rua, número, bairro, cidade, estado e CEP", wide: true },
  representanteNome: { label: "Quem assina o contrato" },
  representanteCpf: { label: "CPF de quem assina", placeholder: "000.000.000-00", numeric: true, format: formatCpf, problem: (value) => documentProblem(value, "cpf") },
  responsavelEmail: { label: "E-mail", type: "email" },
  cidade: { label: "Cidade" },
  segmento: { label: "Segmento" },
  site: { label: "Site" },
  responsavelNome: { label: "Quem decide", hint: "A pessoa que aprova de verdade" },
  responsavelTelefone: { label: "WhatsApp", placeholder: "(00) 00000-0000", type: "tel", format: formatPhone },
} as const satisfies Partial<Record<ClientFieldKey, ClientFieldInfo>>;
export type ClientField = keyof typeof CLIENT_FIELDS;

/** O que entra no contrato, na ordem em que se pergunta ao cliente. */
export const CONTRACT_CLIENT_FIELDS: ClientField[] = ["razaoSocial", "documento", "endereco", "representanteNome", "representanteCpf", "responsavelEmail"];
/** Pessoa física assina por si: com CPF, não se pergunta quem representa. */
export const isPerson = (document = "") => document.replace(/\D/g, "").length === 11;
export const clientFieldsFor = (document?: string) => CONTRACT_CLIENT_FIELDS.filter((key) => !isPerson(document) || (key !== "representanteNome" && key !== "representanteCpf"));
