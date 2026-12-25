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

/** Manda com o identificador escolhido aqui: o aviso de "mensagem enviada" que o
 * serviço devolve depois traz o mesmo, e ela não entra duas vezes na conversa. */
export async function sendDirectText(number: string, text: string, id: string): Promise<string> {
  const payload = await call("/send/text", { method: "POST", body: { number, text, id } });
  const sent = field(inside(payload, "Info"), "ID") ?? inside(payload, "messageId", "id");
  return typeof sent === "string" ? sent : id;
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
  await call("/instance/connect", { method: "POST", body: url ? { webhookUrl: url, webhookSecret: secret, subscribe: ["MESSAGE", "SEND_MESSAGE"] } : { webhookUrl: "disabled" } });
}

export const chatHistory = (chat: string, days: number): Promise<unknown> => call("/chat/history", { method: "POST", body: { chat, days, batchCount: 50, maxBatches: 4 } }, 60_000);

export const markChatRead = (number: string, id: string[]): Promise<unknown> => call("/message/markread", { method: "POST", body: { number, id } });

/** O arquivo de uma mensagem recebida. O serviço guarda por até 72 horas. */
export async function messageMedia(chat: string, id: string): Promise<{ mime: string; bytes: Buffer } | null> {
  const payload = await call("/message/downloadmedia/by-id", { method: "POST", body: { chat, id } }, 60_000);
  const found = JSON.stringify(payload ?? "").match(/data:([\w.+-]+\/[\w.+-]+)(?:;[\w=".+ -]+)*;base64,([A-Za-z0-9+/=]+)/);
  if (found) return { mime: found[1], bytes: Buffer.from(found[2], "base64") };
  const base64 = inside(payload, "base64", "file");
  return typeof base64 === "string" && base64 ? { mime: String(inside(payload, "mimetype", "mime") ?? "application/octet-stream"), bytes: Buffer.from(base64, "base64") } : null;
}
