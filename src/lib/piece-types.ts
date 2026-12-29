import type { Tag } from "./types";

// O tipo de peça: o que a peça é. A lista é fixa e cada demanda tem um só.
// Onde ela vai é o canal; se vai rodar como anúncio é a marcação "É anúncio".
// No banco, os sete são as etiquetas de kind "formato" (ver a migração tipo_de_peca).
export const PIECE_TYPES = [
  { label: "Reels", hint: "Vídeo curto e em pé, de até 90 segundos. Vale para Reels, TikTok e Shorts." },
  { label: "Vídeo longo", hint: "Vídeo com mais de 90 segundos, como aula, entrevista ou vídeo para o YouTube." },
  { label: "Stories", hint: "Peça em pé que some em 24 horas. Pode ser arte parada ou animada." },
  { label: "Carrossel", hint: "Post com duas ou mais telas para arrastar para o lado." },
  { label: "Estático", hint: "Uma arte só, parada. Vale para post do feed, capa de destaque, capa do Facebook, do WhatsApp e do catálogo." },
  { label: "Impresso", hint: "O que sai no papel ou vira peça física, como folder, cartão, placa, bloco e adesivo. O PDF para imprimir também entra aqui." },
  { label: "Apresentação", hint: "Slides para mostrar em reunião, evento ou proposta." },
] as const;

export const NO_PIECE_HINT = "Briefing, reunião e tarefa interna não são peça. Deixe sem tipo.";
export const AD_HINT = "Marque quando a peça vai rodar como anúncio pago. O tipo continua sendo o que ela é, por exemplo um Reels ou um Estático.";

export const pieceHint = (label: string) => PIECE_TYPES.find((type) => type.label === label)?.hint;

/** Na ordem da lista, e não em ordem alfabética: o mais usado vem primeiro. */
export function sortPieceTypes<T extends Pick<Tag, "label">>(tags: T[]): T[] {
  const at = (label: string) => { const index = PIECE_TYPES.findIndex((type) => type.label === label); return index < 0 ? PIECE_TYPES.length : index; };
  return [...tags].sort((a, b) => at(a.label) - at(b.label));
}
