// Os valores publicados já vêm formatados em pt-BR. Só desenhamos escalas
// comparáveis, deixando textos, unidades diferentes e sinais intactos.
function measure(text: string) {
  const match = text.trim().match(/^(R\$)?\s*(\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?\s*(%)?$/);
  return match
    ? {
        amount: Number((match[2] + (match[3] || "")).replaceAll(".", "").replace(",", ".")),
        unit: (match[1] || "") + (match[4] || ""),
      }
    : null;
}
export function comparison(previous: string | undefined, current: string) {
  const before = previous && measure(previous),
    now = measure(current);
  if (!before || !now || before.unit !== now.unit) return null;
  const max = Math.max(before.amount, now.amount);
  if (!max || !Number.isFinite(max)) return null;
  return [before.amount / max, now.amount / max];
}
