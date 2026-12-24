// As conexões de IA, no formato que a tela e o servidor dividem.
import { KnowledgeInputError } from "./model";

export type AiProvider = "claude" | "chatgpt" | "gemini" | "outra";
export const AI_PROVIDERS: { value: AiProvider; label: string }[] = [
  { value: "claude", label: "Claude" },
  { value: "chatgpt", label: "ChatGPT" },
  { value: "gemini", label: "Gemini" },
  { value: "outra", label: "Outra IA" },
];

export type AiConnection = {
  id: string;
  name: string;
  provider: AiProvider;
  memberId: string;
  /** Os últimos caracteres da chave, para reconhecer qual é. */
  keyHint: string;
  canSuggest: boolean;
  /** Permite criar, editar, comentar e apagar demandas (conforme o cargo da pessoa). */
  canWrite: boolean;
  active: boolean;
  createdAt: string;
  lastUsedAt?: string;
};
export type AiAction =
  | "listou"
  | "leu"
  | "buscou"
  | "sugeriu"
  | "criou"
  | "editou"
  | "apagou"
  | "comentou"
  | "financeiro"
  | "prompt";
export type AiAccess = { id: string; connectionId: string; action: AiAction; detail: string; projectId?: string; createdAt: string };

export const MCP_PATH = "/api/ia/mcp";

export function parseConnection(body: Record<string, unknown>): { name: string; provider: AiProvider; memberId: string; canSuggest: boolean; canWrite: boolean } {
  const provider = AI_PROVIDERS.find((item) => item.value === body.provider);
  if (!provider) throw new KnowledgeInputError("Escolha qual IA vai ser ligada.");
  if (typeof body.memberId !== "string" || !body.memberId) throw new KnowledgeInputError("Escolha quem vai usar.");
  const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  return {
    name: name || provider.label,
    provider: provider.value,
    memberId: body.memberId,
    canSuggest: body.canSuggest !== false,
    canWrite: body.canWrite !== false,
  };
}

export function parseConnectionPatch(body: Record<string, unknown>): { active?: boolean; canSuggest?: boolean; canWrite?: boolean } {
  const patch: ReturnType<typeof parseConnectionPatch> = {};
  if (typeof body.active === "boolean") patch.active = body.active;
  if (typeof body.canSuggest === "boolean") patch.canSuggest = body.canSuggest;
  if (typeof body.canWrite === "boolean") patch.canWrite = body.canWrite;
  if (!Object.keys(patch).length) throw new KnowledgeInputError("Nada para mudar.");
  return patch;
}
