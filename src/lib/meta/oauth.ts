import { createHmac, randomBytes } from "node:crypto";
import { appUrl } from "../google/oauth";

// A conversa com a Meta. O dono entra uma vez com o Facebook e o sistema só lê
// anúncios: não cria, não muda e não pausa nada.

export const GRAPH = "https://graph.facebook.com/v27.0/";
const SCOPE = "ads_read";
/** Quando a Meta não diz o prazo, vale o normal da chave longa. */
const LONG = 60 * 86_400;

export class MetaError extends Error {
  constructor(message: string, readonly status: number, /** O código do erro na Meta. */ readonly code?: number) { super(message); }
}
const client = () => {
  const id = process.env.META_APP_ID?.trim(), secret = process.env.META_APP_SECRET?.trim();
  return id && secret ? { client_id: id, client_secret: secret } : null;
};
export const metaReady = () => client() !== null && appUrl() !== "";
function needClient() {
  const app = client();
  if (!app) throw new MetaError("Falta o cadastro do sistema na Meta.", 409);
  return app;
}
const back = () => `${appUrl()}/api/meta/callback`;

export function startMeta() {
  const state = randomBytes(24).toString("base64url");
  // Sem o rerequest, quem recusou uma vez nunca mais vê a permissão.
  const url = `https://www.facebook.com/v27.0/dialog/oauth?${new URLSearchParams({ client_id: needClient().client_id, redirect_uri: back(), response_type: "code", scope: SCOPE, auth_type: "rerequest", state })}`;
  return { url, state };
}

/** Uma leitura na Meta. A chave vai no cabeçalho, nunca no endereço. */
export async function graph<T>(path: string, params: Record<string, string>, token: string, wait = 20_000): Promise<T> {
  const app = client();
  const query = new URLSearchParams({ ...params, ...(app ? { appsecret_proof: createHmac("sha256", app.client_secret).update(token).digest("hex") } : {}) });
  const response = await fetch(`${GRAPH}${path}?${query}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(wait) });
  if (response.ok) return response.json() as Promise<T>;
  const { error } = (await response.json().catch(() => ({}))) as { error?: { code?: number; error_subcode?: number; message?: string } };
  const code = error?.code;
  if (code === 190) throw new MetaError("A conexão com a Meta caiu. O dono da conta precisa conectar de novo em Configurações, na aba Integrações.", 409, code);
  if (code !== undefined && ([4, 17, 32, 613].includes(code) || (code >= 80000 && code < 80015))) throw new MetaError("A Meta pediu uma pausa nas consultas. Tente de novo em alguns minutos.", 429, code);
  if (code === 10 || code === 200 || error?.error_subcode === 33) throw new MetaError("A conta do Facebook conectada não tem acesso a esta conta de anúncios.", 403, code);
  console.error("[meta]", path, response.status, code, error?.message);
  throw new MetaError("A Meta não respondeu. Tente de novo em alguns minutos.", 502, code);
}

export type MetaGrant = { name: string; token: string; expiresAt: string };
export async function finishMeta(code: string): Promise<MetaGrant> {
  const app = needClient();
  // POST: a chave do sistema não passa pelo endereço, que fica em registro.
  const trade = async (extra: Record<string, string>) => {
    const response = await fetch(`${GRAPH}oauth/access_token`, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000), body: new URLSearchParams({ ...app, ...extra }) });
    if (!response.ok) throw new MetaError("A Meta não aceitou a conexão.", 502);
    return await response.json() as { access_token: string; expires_in?: number };
  };
  const short = await trade({ redirect_uri: back(), code });
  const long = await trade({ grant_type: "fb_exchange_token", fb_exchange_token: short.access_token });
  const [person, given] = await Promise.all([
    graph<{ name?: string }>("me", { fields: "name" }, long.access_token),
    graph<{ data: { permission: string; status: string }[] }>("me/permissions", {}, long.access_token),
  ]);
  // No Facebook dá para continuar desmarcando a permissão.
  if (!given.data.some((item) => item.permission === SCOPE && item.status === "granted")) throw new MetaError("Faltou permitir a leitura dos anúncios.", 403);
  return { name: person.name ?? "", token: long.access_token, expiresAt: new Date(Date.now() + (long.expires_in || LONG) * 1000).toISOString() };
}
