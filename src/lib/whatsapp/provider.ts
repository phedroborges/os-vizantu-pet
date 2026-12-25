// A única parte do app que conversa com o serviço de WhatsApp.
//
// Hoje o serviço é a Stevo (StevoManager v2). Tudo que é específico dela —
// endereço, cabeçalho, nome dos campos — mora neste arquivo, de propósito:
// trocar de serviço depois é reescrever só aqui, e o resto do app (fila,
// lembretes, comunicados) nem fica sabendo.
//
// As rotas vêm da especificação pública da Stevo:
//   POST /send/text   { number, text }
//   POST /send/media  { number, type, url, caption }
//   GET  /group/list
// O `number` de um grupo é o identificador dele (termina em @g.us).
//
// Sem as duas variáveis de ambiente o app funciona normalmente, só não envia:
// nada entra na fila, e as telas avisam que o WhatsApp não está configurado.

import { inTest } from "../launch";
export type WhatsappGroup = { id: string; name: string };
export type WhatsappMedia = { url: string; type: "image" | "video" | "document" };

const TIMEOUT_MS = 20_000;

function config(): { url: string; key: string } | null {
  const url = process.env.STEVO_API_URL?.trim().replace(/\/+$/, "");
  const key = process.env.STEVO_API_KEY?.trim();
  return url && key ? { url, key } : null;
}

export function whatsappConfigured(): boolean {
  return !inTest() && config() !== null;
}

async function call(path: string, init: { method: "GET" | "POST"; body?: unknown }, timeout = TIMEOUT_MS): Promise<unknown> {
  const settings = config();
  if (!settings) throw new Error("O WhatsApp não está configurado neste servidor.");
  const response = await fetch(`${settings.url}${path}`, {
    method: init.method,
    headers: { apikey: settings.key, "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(timeout),
  });
  const text = await response.text();
  let payload: unknown = text;
  try { payload = text ? JSON.parse(text) : null; } catch { /* resposta que não é JSON fica como texto */ }
  if (!response.ok) {
    const detail = typeof payload === "object" && payload && "message" in payload ? String((payload as { message: unknown }).message) : text.slice(0, 200);
    throw new Error(`O serviço de WhatsApp recusou o envio (${response.status}). ${detail}`.trim());
  }
  return payload;
}

export async function sendWhatsappText(groupId: string, text: string): Promise<void> {
  await call("/send/text", { method: "POST", body: { number: groupId, text } });
}

export async function sendWhatsappMedia(groupId: string, media: WhatsappMedia, caption?: string): Promise<void> {
  await call("/send/media", { method: "POST", body: { number: groupId, type: media.type, url: media.url, caption: caption || undefined } });
}

/** A especificação não descreve o formato da resposta de /group/list, então a
 * leitura aceita as formas comuns: uma lista direta ou dentro de `data` /
 * `groups`, com o identificador em JID/jid/id e o nome em Name/name/subject. */
export function parseWhatsappGroups(payload: unknown): WhatsappGroup[] {
  const container = payload as { data?: unknown; groups?: unknown } | unknown[] | null;
  const list = Array.isArray(container) ? container
    : Array.isArray((container as { data?: unknown })?.data) ? (container as { data: unknown[] }).data
    : Array.isArray((container as { groups?: unknown })?.groups) ? (container as { groups: unknown[] }).groups
    : Array.isArray(((container as { data?: { groups?: unknown } })?.data)?.groups) ? ((container as { data: { groups: unknown[] } }).data.groups)
    : [];
  const pick = (item: Record<string, unknown>, keys: string[]) => keys.map((key) => item[key]).find((value) => typeof value === "string" && value.trim()) as string | undefined;
  return list.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const id = pick(item, ["JID", "jid", "id", "groupJid", "remoteJid"]);
    if (!id) return [];
    return [{ id, name: pick(item, ["Name", "name", "subject", "Subject"]) || id }];
  }).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function listWhatsappGroups(): Promise<WhatsappGroup[]> {
  return parseWhatsappGroups(await call("/group/list", { method: "GET" }));
}

// ---------- A conversa individual, do CRM ----------
//
// Aqui quem manda é a pessoa que clicou em Enviar, uma mensagem para um número.
// Por isso não passa por whatsappConfigured(): aquela trava é para o que o
// sistema dispara sozinho enquanto está em teste.

/** Há um número ligado neste servidor, mesmo em teste. */
export const whatsappLinked = (): boolean => config() !== null;

const field = (value: unknown, name: string): unknown => {
  if (!value || typeof value !== "object") return undefined;
  const key = Object.keys(value).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? (value as Record<string, unknown>)[key] : undefined;
};
/** A resposta vem direto ou dentro de `data`, conforme a rota. */
const inside = (payload: unknown, ...names: string[]): unknown => names.map((name) => field(payload, name) ?? field(field(payload, "data"), name)).find((value) => value !== undefined && value !== null && value !== "");

export type DirectQuote = { messageId: string; participant: string; fromMe: boolean };
type DirectOptions = { id: string; quoted?: DirectQuote };
const sentId = (payload: unknown, id: string): string => {
  const sent = field(inside(payload, "Info"), "ID") ?? inside(payload, "messageId", "id");
  return typeof sent === "string" ? sent : id;
};
/** Manda com o identificador escolhido aqui: o aviso de "mensagem enviada" que o
 * serviço devolve depois traz o mesmo, e ela não entra duas vezes na conversa. */
export async function sendDirectText(number: string, text: string, { id, quoted }: DirectOptions): Promise<string> {
  return sentId(await call("/send/text", { method: "POST", body: { number, text, id, quoted } }), id);
}
/** O serviço só aceita endereço: quem chama guarda o arquivo e passa um link
 * que vence. `audio` sai como mensagem de voz. */
export async function sendDirectMedia(number: string, media: { type: "image" | "video" | "audio" | "document"; url: string; caption?: string; filename?: string }, { id, quoted }: DirectOptions): Promise<string> {
  return sentId(await call("/send/media", { method: "POST", body: { number, ...media, id, quoted } }, 60_000), id);
}
/** Emoji vazio tira a reação. */
export const reactTo = (number: string, id: string, fromMe: boolean, reaction: string, participant?: string): Promise<unknown> => call("/message/react", { method: "POST", body: { number, id, fromMe, participant, reaction: reaction || "remove" } });
export const deleteSent = (chat: string, messageId: string): Promise<unknown> => call("/message/delete", { method: "POST", body: { chat, messageId } });
export const editSent = (chat: string, messageId: string, message: string): Promise<unknown> => call("/message/edit", { method: "POST", body: { chat, messageId, message } });

const MAX_PHOTO = 2_000_000;
/** A foto do perfil, ou nulo para quem não tem ou não mostra. O endereço que
 * volta só é aberto se for mesmo do WhatsApp. */
export async function profilePhoto(number: string): Promise<{ mime: string; bytes: Buffer } | null> {
  const payload = await call("/user/avatar", { method: "POST", body: { number, preview: true } });
  const url = JSON.stringify(payload ?? "").replaceAll("\\u0026", "&").match(/https:\/\/[\w.-]+\.whatsapp\.net\/[^"\\\s]+/)?.[0];
  if (!url) return null;
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error" });
  const mime = response.headers.get("content-type")?.split(";")[0] ?? "";
  if (!response.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) return null;
  const bytes = Buffer.from(await response.arrayBuffer());
  return bytes.length && bytes.length <= MAX_PHOTO ? { mime, bytes } : null;
}

export async function whatsappState(): Promise<{ online: boolean; number: string | null; name: string | null; delivered: number; noHook: number }> {
  const [status, profile, stats] = await Promise.all([
    call("/instance/status", { method: "GET" }),
    call("/instance/profile", { method: "GET" }).catch(() => null),
    call("/instance/webhook-stats", { method: "GET" }).catch(() => null),
  ]);
  const classes = inside(stats, "classes");
  // As entregas ao site de fora, sem contar as filas internas do próprio serviço.
  const delivered = classes && typeof classes === "object" ? Object.entries(classes).filter(([name]) => !/intern|ingest/i.test(name)).reduce((total, [, value]) => total + (Number(field(value, "enqueued")) || 0), 0) : 0;
  const number = inside(profile, "number") ?? String(inside(profile, "jid") ?? inside(status, "jid") ?? "").split(/[:@]/)[0];
  return {
    online: inside(status, "loggedIn") === true || (inside(status, "loggedIn") === undefined && inside(status, "connected") === true),
    number: number ? String(number).replace(/\D/g, "") : null, name: (inside(profile, "profileName") as string) || null,
    delivered, noHook: Number(field(inside(stats, "subscription_skips"), "no_webhook")) || 0,
  };
}

/** Pede ao serviço para avisar este sistema das mensagens. Troca o endereço que estiver salvo lá. */
export async function setMessageHook(url: string | null, secret?: string): Promise<void> {
  await call("/instance/connect", { method: "POST", body: url ? { webhookUrl: url, webhookSecret: secret, subscribe: ["MESSAGE", "SEND_MESSAGE", "READ_RECEIPT"] } : { webhookUrl: "disabled" } });
}

// ---------- O webhook da conta ----------
//
// O webhook do número (acima) só tem um endereço, e outro sistema pode estar
// usando. O da conta é separado e aceita vários: com STEVO_ACCOUNT_KEY o CRM
// recebe por ele e ninguém deixa de receber.

const ACCOUNT_URL = "https://openapi.stevo.chat/v1";
const ACCOUNT_EVENTS = ["message.received", "message.sent", "message.edited", "message.deleted", "message.delivered", "message.read", "message.reaction"];
const accountKey = () => process.env.STEVO_ACCOUNT_KEY?.trim() || null;
export const hasAccountHook = (): boolean => accountKey() !== null;

async function account(path: string, method: "GET" | "POST" | "PATCH" | "DELETE" = "GET", body?: unknown): Promise<unknown> {
  const response = await fetch(`${ACCOUNT_URL}${path}`, {
    method, headers: { Authorization: `Bearer ${accountKey()}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store",
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = String(field(field(payload, "error"), "code") ?? "");
    throw new Error(response.status === 401 ? "A chave da conta da Stevo não foi aceita. Confira STEVO_ACCOUNT_KEY no servidor."
      : /restricted/.test(code) ? "A chave da conta da Stevo está limitada a uma instância. Crie outra sem esse limite."
      : response.status === 403 ? "Falta permissão na chave da conta da Stevo: webhooks:read, webhooks:write e instances:read."
      : `A conta da Stevo recusou o pedido (${response.status} ${code}).`);
  }
  return field(payload, "data");
}
const rows = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

let instance: string | null = null;
/** Qual número da conta é o deste servidor. A conta pode ter outros, e as
 * mensagens deles não são do CRM. */
export async function accountInstance(): Promise<string> {
  if (instance) return instance;
  const key = config()?.key;
  const found = rows(await account("/instances")).find((item) => key && field(item, "token") === key);
  const id = field(found, "id");
  if (typeof id !== "string") throw new Error("O número deste servidor não está na conta da Stevo dessa chave.");
  return (instance = id);
}

const accountHooks = async (url: string) => rows(await account("/webhooks")).filter((item) => field(item, "url") === url);
/** Falso quando a Stevo desligou o aviso por falha seguida, ou alguém apagou no painel. */
export async function accountHookActive(url: string): Promise<boolean> {
  const active = (await accountHooks(url)).filter((item) => field(item, "active") === true);
  // Ligação feita antes de o CRM ler recibo e reação: passa a pedir também.
  for (const item of active) {
    const events = rows(field(item, "events"));
    if (events.length && !events.includes("*") && ACCOUNT_EVENTS.some((event) => !events.includes(event))) await account(`/webhooks/${encodeURIComponent(String(field(item, "id")))}`, "PATCH", { events: ACCOUNT_EVENTS }).catch((error) => console.warn("[crm] avisos do WhatsApp:", error));
  }
  return active.length > 0;
}
export async function removeAccountHooks(url: string, keep?: string): Promise<void> {
  for (const item of await accountHooks(url)) if (field(item, "id") !== keep) await account(`/webhooks/${encodeURIComponent(String(field(item, "id")))}`, "DELETE");
}
/** O segredo só vem nesta resposta. */
export async function createAccountHook(url: string): Promise<{ id: string; secret: string }> {
  const made = await account("/webhooks", "POST", { url, events: ACCOUNT_EVENTS, description: "CRM do Vizantu OS" });
  const [id, secret] = [field(made, "id"), field(made, "secret")];
  if (typeof id !== "string" || typeof secret !== "string") throw new Error("A Stevo não devolveu o segredo do aviso.");
  return { id, secret };
}
/** Só o nome do site que recebe pelo webhook do número: o endereço inteiro pode levar senha. */
export async function otherReceiver(): Promise<string | null> {
  const url = field(await account(`/instances/${encodeURIComponent(await accountInstance())}/webhook`), "url");
  return typeof url === "string" && URL.canParse(url) ? new URL(url).hostname : null;
}

export const chatHistory = (chat: string, days: number): Promise<unknown> => call("/chat/history", { method: "POST", body: { chat, days, batchCount: 50, maxBatches: 4 } }, 60_000);

/** Em grupo, `participant` é quem escreveu: sem ele o serviço não avisa ninguém. */
export const markChatRead = (number: string, id: string[], participant?: string): Promise<unknown> => call("/message/markread", { method: "POST", body: { number, id, participant } });

/** O arquivo de uma mensagem recebida. O serviço guarda por até 72 horas. */
export async function messageMedia(chat: string, id: string): Promise<{ mime: string; bytes: Buffer } | null> {
  return fileIn(await call("/message/downloadmedia/by-id", { method: "POST", body: { chat, id } }, 60_000));
}
/** O mesmo arquivo pela origem dele. É o caminho dos grupos, que o serviço não guarda. */
export const sourceMedia = async (message: unknown) => fileIn(await call("/message/downloadmedia", { method: "POST", body: { message } }, 60_000));

function fileIn(payload: unknown): { mime: string; bytes: Buffer } | null {
  const found = JSON.stringify(payload ?? "").match(/data:([\w.+-]+\/[\w.+-]+)(?:;[\w=".+ -]+)*;base64,([A-Za-z0-9+/=]+)/);
  if (found) return { mime: found[1], bytes: Buffer.from(found[2], "base64") };
  const base64 = inside(payload, "base64", "file");
  return typeof base64 === "string" && base64 ? { mime: String(inside(payload, "mimetype", "mime") ?? "application/octet-stream"), bytes: Buffer.from(base64, "base64") } : null;
}
