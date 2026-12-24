/** Um pacote tem de 1 a 30 conteúdos. */
export const MAX_ITEMS = 30;
export const MAX_THEME = 200;

/** Cada linha escrita é o tema de um conteúdo, na ordem. Linha vazia não conta. */
export function themeLines(text = ""): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** O que impede criar o pacote, dito a quem está montando. */
export function themesProblem(themes: string[], count: number): string | null {
  if (themes.length > MAX_ITEMS) return `São ${themes.length} temas, e o pacote aceita até ${MAX_ITEMS}.`;
  if (themes.length > count)
    return `São ${themes.length} temas para ${count} ${count === 1 ? "conteúdo" : "conteúdos"}.`;
  if (themes.some((theme) => theme.length > MAX_THEME)) return `Cada tema pode ter até ${MAX_THEME} caracteres.`;
  return null;
}
