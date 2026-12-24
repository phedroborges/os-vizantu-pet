// Motivos prontos para o cliente tocar em vez de escrever. Eles viram o começo
// do comentário que a equipe recebe; o texto livre vem depois.

const TEXT = ["Mudar o texto", "Informação errada", "Preço ou condição errada", "Não parece a nossa marca", "Data errada", "Prefiro outro tema"];
const ART = ["Trocar a imagem", "Corrigir o texto da arte", "Informação errada", "Preço ou condição errada", "Cores ou logo", "Não parece a nossa marca"];
const VIDEO = ["Trocar uma cena", "Corrigir a legenda", "Música ou áudio", "Vídeo muito longo", "Informação errada", "Preço ou condição errada"];

export const ALL_REASONS = new Set([...TEXT, ...ART, ...VIDEO]);

export function reviewReasons(creativeStage: boolean, format?: string | null): string[] {
  if (!creativeStage) return TEXT;
  return /v[íi]deo|reel/i.test(format || "") ? VIDEO : ART;
}

export function composeReason(chosen: string[], text: string): string {
  return [chosen.join(", "), text.trim()].filter(Boolean).join(": ");
}
