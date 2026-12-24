// Uma pergunta do começo ao fim: abre o que o sistema reconheceu, pergunta e, se
// a IA pedir mais alguma coisa, abre e pergunta de novo.

import { networkError, responseError } from "../request-error";
import { readEvents, type AiChoice, type AiProblem, type AiRequest, type AiTokens, type ChatMessage } from "./chat";
import { lobby, open, recent, route, type Office, type Piece } from "./office";

export type Failure = { code: AiProblem; message: string };
export type TurnResult = { text: string; pieces: Piece[]; clientIds: string[]; tokens?: AiTokens; done: boolean; failure?: Failure };

const ASKED = /(?:^|\n)[\s*]*ABRIR:[\s*]*(.+)/;
// Uma ida e, no máximo, dois pedidos dela. Mais que isso é gastar rodando em círculo.
const ROUNDS = 3;

export async function runTurn({ office, messages, choice, send, signal, onOpen, onText }: {
  office: Office;
  /** Termina na pergunta de agora. */
  messages: ChatMessage[];
  choice: AiChoice;
  send: (input: AiRequest, signal: AbortSignal) => Promise<Response>;
  signal: AbortSignal;
  onOpen?: (pieces: Piece[]) => void;
  onText?: (text: string) => void;
}): Promise<TurnResult> {
  const question = messages.at(-1)!.text;
  const before = messages.slice(0, -1).findLast((message) => message.clientIds.length)?.clientIds;
  const found = route(question, office, before);
  const clientIds = [...found.clientIds];
  const pieces: Piece[] = [];
  const add = (keys: string[]) => {
    const fresh = keys.map((key) => open(key, office, question)).filter((piece): piece is Piece => Boolean(piece) && !pieces.some((item) => item.key === piece!.key));
    pieces.push(...fresh);
    for (const piece of fresh) for (const client of office.clients) if (new RegExp(`^(cliente|criar|tarefas)=${client.project.id}(,|$)`).test(piece.key) && !clientIds.includes(client.project.id)) clientIds.push(client.project.id);
    if (fresh.length) onOpen?.(pieces);
    return fresh.length;
  };
  add(found.keys);

  const total: AiTokens = { input: 0, output: 0 };
  let counted = false, note = "";
  const result = (text: string, done: boolean, failure?: Failure): TurnResult => ({ text: text.trim(), pieces, clientIds, tokens: counted ? total : undefined, done, failure });

  for (let round = 1; round <= ROUNDS; round += 1) {
    const { turns, old } = recent(messages, clientIds);
    const context = [
      lobby(office),
      ...pieces.map((piece) => piece.text),
      old.length ? `## De conversas antigas com esta pessoa\n${old.map((message) => message.text).join("\n---\n")}` : "",
      round === ROUNDS ? "Não dá para abrir mais nada nesta pergunta. Responda com o que tem." : note,
    ].filter(Boolean).join("\n\n");
    onText?.("");
    let text = "", done = false, failure: Failure | undefined;
    try {
      const response = await send({ ...choice, context, messages: turns.map((message) => ({ role: message.role, text: message.text })) }, signal);
      if (!response.ok) return result("", false, { code: "falhou", message: await responseError(response, "falar com a IA") });
      await readEvents(response, (event) => {
        if (event.type === "text") {
          text += event.text;
          // Segura o começo até saber se é resposta ou um pedido para abrir algo.
          const start = text.trimStart();
          if (!"ABRIR:".startsWith(start.slice(0, 6))) onText?.(text.trimStart());
        } else if (event.type === "error") failure = event;
        else {
          done = true;
          if (event.tokens) { counted = true; total.input += event.tokens.input; total.output += event.tokens.output; }
        }
      });
    } catch {
      if (!signal.aborted) failure = { code: "falhou", message: networkError("falar com a IA") };
    }
    const asked = text.match(ASKED)?.[1];
    if (signal.aborted) return result(asked ? "" : text, false);
    if (failure || !done) return result(asked ? "" : text, false, failure ?? { code: "falhou", message: "A resposta foi cortada no meio. Tente de novo." });
    if (!asked) return result(text, true);
    if (round === ROUNDS) break;
    if (!add(asked.split(";"))) note = `Você pediu "${asked.trim()}", mas isso não existe ou já está aberto. Responda com o que tem.`;
  }
  return result("", false, { code: "falhou", message: "Não achei no sistema o que faltava para responder. Tente dizer de outro jeito." });
}
