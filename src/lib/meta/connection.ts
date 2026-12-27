import { decryptSecret, encryptSecret } from "../crypto-secrets";
import { getSupabase } from "../supabase-client";
import { MetaError, type MetaGrant } from "./oauth";

// A conta da Meta conectada pelo dono. Uma só, para o sistema inteiro. Ela enxerga
// as contas de vários clientes, então quem escolhe a de cada projeto é o dono.

export async function readMetaConnection(): Promise<{ name: string; connectedAt: string; expiresAt: string; secret: string } | null> {
  const { data, error } = await getSupabase().from("meta_connection").select("name, connected_at, expires_at, access_token").eq("id", 1).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { name: data.name, connectedAt: data.connected_at, expiresAt: data.expires_at, secret: data.access_token } : null;
}

export async function saveMetaConnection({ name, token, expiresAt }: MetaGrant) {
  const { error } = await getSupabase().from("meta_connection").upsert({ id: 1, name, access_token: encryptSecret(token), expires_at: expiresAt, connected_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

/** Só apaga daqui. Tirar a permissão no Facebook derrubaria junto o Postiz, que usa o mesmo cadastro na Meta. */
export async function removeMetaConnection() {
  const { error } = await getSupabase().from("meta_connection").delete().eq("id", 1);
  if (error) throw new Error(error.message);
}

export async function metaToken() {
  const current = await readMetaConnection();
  if (!current) throw new MetaError("A Meta ainda não está ligada ao sistema.", 409);
  if (Date.parse(current.expiresAt) <= Date.now()) throw new MetaError("A conexão com a Meta venceu. O dono da conta precisa conectar de novo em Configurações, na aba Integrações.", 409);
  return decryptSecret(current.secret);
}
