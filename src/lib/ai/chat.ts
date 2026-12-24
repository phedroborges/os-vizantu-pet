// A conversa com a IA: modelos, formato do pedido e da resposta. Não sabe quem
// responde: trocar de modelo ou de empresa não muda nada daqui para cima.

export const AI_MODELS = [
  { value: "claude-sonnet-5-6", label: "Sonnet 5.6", hint: "Para o dia a dia" },
  { value: "claude-opus-5-6", label: "Opus 5.6", hint: "Mais caprichado, gasta mais" },
  { value: "claude-haiku-5-5", label: "Haiku 5.5", hint: "Rápido, para coisa simples" },
] as const;
export const AI_EFFORTS = [
  { value: "low", label: "Baixo", hint: "Responde logo" },
  { value: "medium", label: "Médio", hint: "O equilíbrio" },
  { value: "high", label: "Alto", hint: "Pensa mais antes de responder" },
] as const;
export type AiModel = (typeof AI_MODELS)[number]["value"];
export type AiEffort = (typeof AI_EFFORTS)[number]["value"];
export type AiChoice = { model: AiModel; effort: AiEffort };
export const DEFAULT_CHOICE: AiChoice = { model: "claude-sonnet-5-6", effort: "medium" };
export const choiceLabel = ({ model, effort }: AiChoice) => `${AI_MODELS.find((item) => item.value === model)!.label} ${AI_EFFORTS.find((item) => item.value === effort)!.label}`;
/** O que estava guardado pode ser de uma versão antiga da lista. */
export function parseChoice(value: unknown): AiChoice {
  const { model, effort } = (value ?? {}) as Partial<AiChoice>;
  return { model: AI_MODELS.find((item) => item.value === model)?.value ?? DEFAULT_CHOICE.model, effort: AI_EFFORTS.find((item) => item.value === effort)?.value ?? DEFAULT_CHOICE.effort };
}

export type AiTokens = { input: number; output: number };
export type Opened = { label: string; href: string };
export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  /** De quem se falava. Decide o que da conversa volta para a IA. */
  clientIds: string[];
  opened?: Opened[];
  choice?: AiChoice;
  tokens?: AiTokens;
  stopped?: boolean;
};
export type AiRequest = AiChoice & { context: string; messages: Pick<ChatMessage, "role" | "text">[] };

/** O que volta aos poucos, uma linha por vez. */
export type AiEvent = { type: "text"; text: string } | { type: "done"; tokens?: AiTokens } | { type: "error"; code: AiProblem; message: string };
export type AiProblem = "login" | "limite" | "instalar" | "ocupada" | "falhou";
/** `ready`: dá para perguntar agora. */
export type AiStatus = { ready: boolean; problem?: "login" | "instalar" | "equipe" };

const inside = (text: string) => text.replace(/<(\/?)(sistema|conversa|equipe|voce)>/gi, "($1$2)");

export function buildPrompt({ context, messages }: Pick<AiRequest, "context" | "messages">): string {
  const turns = messages.map((message) => (message.role === "user" ? `<equipe>\n${inside(message.text)}\n</equipe>` : `<voce>\n${inside(message.text)}\n</voce>`));
  return `<sistema>\n${inside(context)}\n</sistema>\n\n<conversa>\n${turns.join("\n")}\n</conversa>\n\nResponda à última mensagem da equipe, sem as marcações.`;
}

const MAX = { context: 120_000, message: 12_000, messages: 40 };

/** Confere o pedido que chega de fora. Texto = erro para mostrar. */
export function parseAiRequest(body: unknown): AiRequest | string {
  const { model, effort, context, messages } = (body ?? {}) as Record<string, unknown>;
  const knownModel = AI_MODELS.find((item) => item.value === model), knownEffort = AI_EFFORTS.find((item) => item.value === effort);
  if (!knownModel || !knownEffort) return "Escolha um modelo da lista.";
  if (typeof context !== "string" || context.length > MAX.context) return "Tem coisa demais aberta para uma pergunta só. Peça uma parte por vez.";
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX.messages) return "Escreva o que você precisa.";
  const clean: AiRequest["messages"] = [];
  for (const item of messages as Record<string, unknown>[]) {
    if ((item?.role !== "user" && item?.role !== "assistant") || typeof item.text !== "string" || !item.text.trim()) return "Não entendi a conversa. Tente de novo.";
    if (item.role === "user" && item.text.length > MAX.message) return "A mensagem ficou grande demais. Divida em duas.";
    clean.push({ role: item.role, text: item.text });
  }
  if (clean.at(-1)!.role !== "user") return "Escreva o que você precisa.";
  return { model: knownModel.value, effort: knownEffort.value, context, messages: clean };
}

/** Lê a resposta que chega em linhas, mesmo cortadas no meio. */
export async function readEvents(response: Response, each: (event: AiEvent) => void): Promise<void> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    rest += value ?? "";
    const lines = rest.split("\n");
    rest = done ? "" : lines.pop()!;
    for (const line of lines) if (line.trim()) each(JSON.parse(line) as AiEvent);
    if (done) return;
  }
}
