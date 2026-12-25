import { createHash, randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret } from "../crypto-secrets";
import { getSupabase } from "../supabase-client";

// A conta do Google conectada pelo dono. Uma só, para o sistema inteiro.
//
// Pede só leitura: o sistema não consegue apagar nem mudar arquivo. A conta
// enxerga mais do que o projeto precisa, então quem escolhe o drive de cada
// projeto é o dono, e cada leitura confere se o item é daquele drive.

const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const TOKEN = "https://oauth2.googleapis.com/token";

export class DriveError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
const client = () => {
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim(), secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  return id && secret ? { client_id: id, client_secret: secret } : null;
};
export const googleReady = () => client() !== null;
const back = () => `${process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "")}/api/google/callback`;

// Cada rota pode ter a sua cópia deste arquivo; o passe em uso precisa ser um só.
const memory = globalThis as { googlePass?: { value: string; until: number } };

export async function readConnection(): Promise<{ email: string; connectedAt: string; secret: string } | null> {
  const { data, error } = await getSupabase().from("google_connection").select("email, connected_at, refresh_token").eq("id", 1).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { email: data.email, connectedAt: data.connected_at, secret: data.refresh_token } : null;
}

/** O endereço do Google para dar a permissão, com os dois segredos que a volta precisa apresentar. */
export function startConnection() {
  const app = client();
  if (!app) throw new DriveError("Falta o cadastro do sistema no Google.", 409);
  const state = randomBytes(24).toString("base64url"), verifier = randomBytes(48).toString("base64url");
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: app.client_id, redirect_uri: back(), response_type: "code", scope: `openid email ${SCOPE}`,
    access_type: "offline", prompt: "consent", state, code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  })}`;
  return { url, state, verifier };
}

export async function finishConnection(code: string, verifier: string) {
  const app = client();
  if (!app) throw new DriveError("Falta o cadastro do sistema no Google.", 409);
  const response = await fetch(TOKEN, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ ...app, code, code_verifier: verifier, redirect_uri: back(), grant_type: "authorization_code" }),
  });
  if (!response.ok) throw new DriveError("O Google não aceitou a conexão.", 502);
  const answer = await response.json() as { refresh_token?: string; scope?: string; id_token?: string };
  // No Google dá para continuar desmarcando o Drive.
  if (!answer.refresh_token || !answer.scope?.split(" ").includes(SCOPE)) throw new DriveError("Faltou permitir a leitura do Drive.", 403);
  // Veio direto do Google, por conexão segura: não precisa conferir a assinatura.
  const { email = "" } = JSON.parse(Buffer.from(answer.id_token?.split(".")[1] ?? "e30", "base64url").toString("utf8")) as { email?: string };
  const { error } = await getSupabase().from("google_connection").upsert({ id: 1, email, refresh_token: encryptSecret(answer.refresh_token), connected_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  memory.googlePass = undefined;
}

export async function removeConnection() {
  const current = await readConnection();
  if (!current) return;
  const { error } = await getSupabase().from("google_connection").delete().eq("id", 1);
  if (error) throw new Error(error.message);
  memory.googlePass = undefined;
  // Tira a permissão também no Google. Se ele não responder, aqui já desligou.
  try {
    await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", signal: AbortSignal.timeout(8_000), body: new URLSearchParams({ token: decryptSecret(current.secret) }) });
  } catch { /* segue */ }
}

export async function accessToken() {
  const pass = memory.googlePass;
  if (pass && pass.until > Date.now()) return pass.value;
  const app = client(), current = await readConnection();
  if (!app || !current) throw new DriveError("O Google Drive ainda não está ligado ao sistema.", 409);
  const response = await fetch(TOKEN, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ ...app, refresh_token: decryptSecret(current.secret), grant_type: "refresh_token" }),
  });
  if (response.status === 400 || response.status === 401) throw new DriveError("A conexão com o Google caiu. O dono da conta precisa conectar de novo em Configurações, na aba Google Drive.", 409);
  if (!response.ok) throw new DriveError("O Google Drive não respondeu. Tente de novo em alguns segundos.", 502);
  const { access_token, expires_in } = await response.json() as { access_token: string; expires_in: number };
  memory.googlePass = { value: access_token, until: Date.now() + (expires_in - 120) * 1000 };
  return access_token;
}
