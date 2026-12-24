// O novo e o antigo usam o mesmo banco. Enquanto o novo não é liberado, só quem
// está na lista entra, e ele não avisa ninguém: um aviso criado aqui apareceria
// no sistema antigo, na frente da equipe e do cliente.
//
//   VIZANTU_ACESSO=pessoa@empresa.com   só estes e-mails (separe por vírgula)
//   VIZANTU_ACESSO=todos                liberado para a equipe
//
// Em produção, sem a variável ninguém entra: esquecer não pode abrir a porta.

function allowed(): "todos" | string[] {
  const value = process.env.VIZANTU_ACESSO?.trim().toLowerCase();
  if (!value) return process.env.NODE_ENV === "production" ? [] : "todos";
  return value === "todos" ? "todos" : value.split(",").map((email) => email.trim()).filter(Boolean);
}

export function canEnter(email: string | null | undefined): boolean {
  const list = allowed();
  return list === "todos" || (!!email && list.includes(email.trim().toLowerCase()));
}

/** Ainda em teste: nada de avisos, WhatsApp, comunicados nem rotinas. */
export const inTest = (): boolean => allowed() !== "todos";
