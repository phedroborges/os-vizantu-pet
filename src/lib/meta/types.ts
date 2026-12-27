// O que a tela e o servidor sabem sobre a conexão com a Meta. Sem segredo aqui.

export type AdAccount = { id: string; name: string };
/** O que a aba Integrações das Configurações recebe. `linked` é projeto → conta. */
export type MetaState = { ready: boolean; name?: string; connectedAt?: string; expiresAt?: string; problem?: string; accounts?: AdAccount[]; linked?: Record<string, string> };

const DAY = 86_400_000;
/** A Meta não renova sozinha: a tela começa a avisar uma semana antes. */
export function daysLeft(expiresAt: string | undefined, now = Date.now()) {
  return expiresAt ? Math.ceil((Date.parse(expiresAt) - now) / DAY) : Infinity;
}
export const WARN_DAYS = 7;
