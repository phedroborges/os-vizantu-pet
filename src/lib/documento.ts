// CPF e CNPJ: a máscara enquanto se digita e a conferência dos dígitos. Um
// número errado aqui vai parar dentro de um contrato assinado.

const digits = (value: string) => value.replace(/\D/g, "");

/** 11 dígitos viram CPF; daí em diante, CNPJ. */
export function formatDocument(value: string): string {
  const d = digits(value).slice(0, 14);
  if (d.length <= 11) return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, (all, a, b, at) => (at > 4 ? `.${a}-${b}` : all));
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{0,4})(\d{0,2})$/, (_, a, b, c, e, f) => `${a}.${b}.${c}/${e}${f ? "-" + f : ""}`);
}
export const formatCpf = (value: string) => formatDocument(digits(value).slice(0, 11));

function checkDigits(d: string, size: number, weightsFrom: (length: number) => number[]) {
  if (d.length !== size || /^(\d)\1+$/.test(d)) return false;
  for (const at of [size - 2, size - 1]) {
    const weights = weightsFrom(at);
    const rest = weights.reduce((sum, weight, i) => sum + weight * Number(d[i]), 0) % 11;
    if (Number(d[at]) !== (rest < 2 ? 0 : 11 - rest)) return false;
  }
  return true;
}

export function validDocument(value: string): boolean {
  const d = digits(value);
  if (d.length === 11) return checkDigits(d, 11, (n) => Array.from({ length: n }, (_, i) => n + 1 - i));
  return checkDigits(d, 14, (n) => Array.from({ length: n }, (_, i) => ((n - 1 - i) % 8) + 2));
}

/** O que dizer embaixo do campo. Vazio não é erro: o dado pode chegar depois. */
export function documentProblem(value: string, only?: "cpf"): string {
  const size = digits(value).length;
  if (!size || (validDocument(value) && (only !== "cpf" || size === 11))) return "";
  if (only === "cpf" ? size < 11 : size < 11 || (size > 11 && size < 14)) return "Faltam números.";
  return "Esse número não existe. Confira com o cliente.";
}

/** (62) 99999-9999, com nove ou oito dígitos no fim. */
export function formatPhone(value: string): string {
  const d = digits(value).slice(0, 11);
  if (d.length < 3) return d;
  const cut = d.length > 10 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, cut)}${d.length > cut ? "-" + d.slice(cut) : ""}`;
}
