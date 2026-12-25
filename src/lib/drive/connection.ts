import { decryptSecret, encryptSecret } from "../crypto-secrets";
import { GoogleError, renewPass, revokeGoogle, type GoogleGrant } from "../google/oauth";
import { getSupabase } from "../supabase-client";

// A conta do Google que abre os drives, conectada pelo dono. Uma só, para o
// sistema inteiro. Ela enxerga mais do que o projeto precisa, então quem escolhe
// o drive de cada projeto é o dono, e cada leitura confere se o item é daquele drive.

// Cada rota pode ter a sua cópia deste arquivo; o passe em uso precisa ser um só.
const memory = globalThis as { googlePass?: { value: string; until: number } };

export async function readConnection(): Promise<{ email: string; connectedAt: string; secret: string } | null> {
  const { data, error } = await getSupabase().from("google_connection").select("email, connected_at, refresh_token").eq("id", 1).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { email: data.email, connectedAt: data.connected_at, secret: data.refresh_token } : null;
}

export async function saveConnection({ email, refreshToken }: GoogleGrant) {
  const { error } = await getSupabase().from("google_connection").upsert({ id: 1, email, refresh_token: encryptSecret(refreshToken), connected_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  memory.googlePass = undefined;
}

export async function removeConnection() {
  const current = await readConnection();
  if (!current) return;
  const { error } = await getSupabase().from("google_connection").delete().eq("id", 1);
  if (error) throw new Error(error.message);
  memory.googlePass = undefined;
  const { count, error: unread } = await getSupabase().from("google_calendars").select("member_id", { count: "exact", head: true }).eq("email", current.email);
  if (!unread && !count) await revokeGoogle(decryptSecret(current.secret));
}

export async function accessToken() {
  if (memory.googlePass && memory.googlePass.until > Date.now()) return memory.googlePass.value;
  const current = await readConnection();
  if (!current) throw new GoogleError("O Google Drive ainda não está ligado ao sistema.", 409);
  const pass = await renewPass(decryptSecret(current.secret));
  if (pass === "caiu") throw new GoogleError("A conexão com o Google caiu. O dono da conta precisa conectar de novo em Configurações, na aba Integrações.", 409);
  memory.googlePass = pass;
  return pass.value;
}
