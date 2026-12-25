import { createHash, randomBytes } from "node:crypto";

// A conversa com o Google, igual para os três usos: abrir o Drive dos projetos,
// levar a agenda do CRM e entrar no sistema. Cada um pede só a permissão dele.

export type GoogleUse = "drive" | "agenda" | "entrar";
const SCOPE: Record<GoogleUse, string> = {
  // Só leitura: o sistema não consegue apagar nem mudar arquivo.
  drive: "https://www.googleapis.com/auth/drive.readonly",
  // Escreve só nas agendas que o próprio sistema criou. Das outras vê apenas as
  // horas ocupadas, nunca o nome nem os detalhes do compromisso.
  agenda: "https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.freebusy",
  entrar: "",
};
const TOKEN = "https://oauth2.googleapis.com/token";

export class GoogleError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
const client = () => {
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim(), secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  return id && secret ? { client_id: id, client_secret: secret } : null;
};
export const googleReady = () => client() !== null;
function needClient() {
  const app = client();
  if (!app) throw new GoogleError("Falta o cadastro do sistema no Google.", 409);
  return app;
}
export const appUrl = () => process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ?? "";
const back = () => `${appUrl()}/api/google/callback`;

/** O endereço do Google para dar a permissão, com os dois segredos que a volta precisa apresentar. */
export function startGoogle(use: GoogleUse) {
  const app = needClient();
  const state = randomBytes(24).toString("base64url"), verifier = randomBytes(48).toString("base64url");
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: app.client_id, redirect_uri: back(), response_type: "code", scope: `openid email ${SCOPE[use]}`.trim(),
    ...(use === "entrar" ? { prompt: "select_account" } : { access_type: "offline", prompt: "consent" }),
    state, code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  })}`;
  return { url, state, verifier };
}

export type GoogleGrant = { /** Vazio quando o Google não garante que o e-mail é da pessoa. */ email: string; refreshToken: string };
export async function finishGoogle(use: GoogleUse, code: string, verifier: string): Promise<GoogleGrant> {
  const response = await fetch(TOKEN, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ ...needClient(), code, code_verifier: verifier, redirect_uri: back(), grant_type: "authorization_code" }),
  });
  if (!response.ok) throw new GoogleError("O Google não aceitou a conexão.", 502);
  const answer = await response.json() as { refresh_token?: string; scope?: string; id_token?: string };
  // No Google dá para continuar desmarcando a permissão.
  const given = answer.scope?.split(" ") ?? [];
  if (use !== "entrar" && (!answer.refresh_token || !SCOPE[use].split(" ").every((scope) => given.includes(scope)))) throw new GoogleError("Faltou marcar a permissão.", 403);
  // Veio direto do Google, por conexão segura: não precisa conferir a assinatura.
  const person = JSON.parse(Buffer.from(answer.id_token?.split(".")[1] ?? "e30", "base64url").toString("utf8")) as { email?: string; email_verified?: boolean; hd?: string };
  // Conta Google feita com e-mail de outro provedor pode ter trocado de dono. Só
  // vale quando quem cuida do e-mail é o Google: Gmail ou domínio no Workspace.
  const sure = person.email_verified === true && (!!person.hd || /@gmail\.com$/i.test(person.email ?? ""));
  return { email: sure ? person.email! : "", refreshToken: answer.refresh_token ?? "" };
}

export async function renewPass(refreshToken: string): Promise<{ value: string; until: number } | "caiu"> {
  const response = await fetch(TOKEN, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ ...needClient(), refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  // Só isto quer dizer que a pessoa tirou a permissão. O resto é falha nossa ou do Google, e passa.
  if (response.status === 400 && ((await response.json().catch(() => null)) as { error?: string } | null)?.error === "invalid_grant") return "caiu";
  if (!response.ok) throw new GoogleError("O Google não respondeu. Tente de novo em alguns segundos.", 502);
  const { access_token, expires_in } = await response.json() as { access_token: string; expires_in: number };
  return { value: access_token, until: Date.now() + (expires_in - 120) * 1000 };
}

/** Tira a permissão no Google. Ele tira todas as que a conta deu ao sistema, então
 * só chame quando nenhuma outra ligação usa a mesma conta. */
export async function revokeGoogle(refreshToken: string) {
  try {
    await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", signal: AbortSignal.timeout(8_000), body: new URLSearchParams({ token: refreshToken }) });
  } catch { /* Aqui já desligou. */ }
}
