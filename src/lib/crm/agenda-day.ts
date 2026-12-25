// O que cabe em um dia do calendário. O dia tem altura fixa: o passo do CRM ocupa um
// cartão e o evento do Google, uma linha. Quando não cabe, o CRM vem antes do evento da
// equipe, e o da equipe antes do pessoal.

export type DayKind = "crm" | "equipe" | "pessoal";
const LINES = [10, 5, 1];

/** Os que aparecem, na ordem em que vieram, e quantos ficaram de fora. */
export function fitDay<T>(list: T[], kindOf: (item: T) => DayKind): { shown: T[]; more: number } {
  const cards = list.filter((item) => kindOf(item) === "crm").slice(0, LINES.length - 1);
  const lines = [...list.filter((item) => kindOf(item) === "equipe"), ...list.filter((item) => kindOf(item) === "pessoal")];
  const room = LINES[cards.length];
  const all = cards.length + lines.length === list.length && lines.length <= room;
  // O "+N" ocupa uma linha.
  const kept = new Set([...cards, ...(all ? lines : lines.slice(0, room - 1))]);
  return { shown: list.filter((item) => kept.has(item)), more: list.length - kept.size };
}
