// A mensagem do WhatsApp do jeito que o serviço entrega, virando a nossa. O
// formato é o do próprio WhatsApp e muda sem aviso: o que não se reconhece é
// ignorado, nunca derruba o recebimento.
import { normalizePhone, phoneKey } from "./phone";
import type { CrmAd, MessageKind, MessageMedia, Quoted } from "./types";

type Bag = Record<string, unknown>;
const bag = (value: unknown): Bag => (value && typeof value === "object" && !Array.isArray(value) ? (value as Bag) : {});
/** O mesmo campo aparece como `ID`, `Id` ou `id` conforme a rota. */
function pick(from: Bag, ...names: string[]): unknown {
  for (const name of names) {
    const key = Object.keys(from).find((item) => item.toLowerCase() === name.toLowerCase());
    if (key && from[key] !== undefined && from[key] !== null) return from[key];
  }
}
const str = (value: unknown, max = 8000) => (typeof value === "string" ? value.replace(/\u0000/g, "").slice(0, max) : "");

/** O que o WhatsApp exige para baixar o arquivo da origem. Fica só no servidor. */
export type MediaSource = Record<string, Record<string, string | number>>;
const SOURCE = ["url", "directPath", "mediaKey", "fileEncSHA256", "fileSHA256", "fileLength", "mimetype"];
/** Mantém o nome de cada campo como veio: o serviço espera de volta igual. */
function sourceOf(name: string, body: Bag): MediaSource | undefined {
  if (!pick(body, "mediaKey") || !pick(body, "directPath", "url")) return undefined;
  return { [name]: Object.fromEntries(Object.entries(body).filter((entry): entry is [string, string | number] => SOURCE.some((field) => field.toLowerCase() === entry[0].toLowerCase()) && (typeof entry[1] === "number" || (typeof entry[1] === "string" && entry[1].length <= 2000)))) };
}

export type MessageInput = {
  /** `lid` é o código interno da pessoa, quando ele vem ao lado do número. */
  jid: string; lid?: string; phone?: string; phone_key?: string; name?: string; wa_id: string; mine: boolean; kind: MessageKind; text: string; preview: string;
  media?: MessageMedia & { source?: MediaSource }; ad?: CrmAd; quoted?: Quoted; file_path?: string; sent_at: string; past?: boolean; member_id?: string;
  /** Conversa de grupo, e quem escreveu nela. */
  group?: boolean; author?: { jid: string; name?: string; phone?: string };
};
export type MessageChange =
  | { change: "apagar" | "editar"; wa_id: string; text: string }
  | { change: "reagir"; wa_id: string; emoji: string; mine: boolean; author?: string }
  | { change: "recibo"; wa_ids: string[]; receipt: "entregue" | "lida" };

export const KIND_LABEL: Record<MessageKind, string> = { texto: "Mensagem", imagem: "Foto", video: "Vídeo", audio: "Áudio", documento: "Documento", figurinha: "Figurinha", contato: "Contato", local: "Localização", outro: "Mensagem que só abre no celular", apagada: "Mensagem apagada", nota: "Nota interna" };
export const previewOf = (kind: MessageKind, text: string) => (kind === "texto" ? text : text ? `${KIND_LABEL[kind]}: ${text}` : KIND_LABEL[kind]).replace(/\s+/g, " ").slice(0, 160);

const MEDIA: [string, MessageKind][] = [["imageMessage", "imagem"], ["videoMessage", "video"], ["ptvMessage", "video"], ["audioMessage", "audio"], ["documentMessage", "documento"], ["stickerMessage", "figurinha"], ["contactMessage", "contato"], ["contactsArrayMessage", "contato"], ["locationMessage", "local"], ["liveLocationMessage", "local"]];
const WRAPPERS = ["ephemeralMessage", "viewOnceMessage", "viewOnceMessageV2", "viewOnceMessageV2Extension", "documentWithCaptionMessage", "editedMessage"];

function unwrapMessage(message: Bag): Bag {
  for (let depth = 0; depth < 4; depth++) {
    const inner = WRAPPERS.map((name) => bag(bag(pick(message, name)).message)).find((item) => Object.keys(item).length);
    if (!inner) break;
    message = inner;
  }
  return message;
}

/** Mensagem automática de empresa (com botões ou lista), enquete e evento: o que
 * dá para ler é o texto. */
function companyText(message: Bag): string {
  const of = (name: string) => bag(pick(message, name));
  const template = of("templateMessage");
  const inside = [bag(pick(bag(pick(of("highlyStructuredMessage"), "hydratedHsm")), "hydratedTemplate")), bag(pick(template, "hydratedTemplate")), bag(pick(bag(pick(template, "format")), "hydratedFourRowTemplate", "hydratedTemplate"))];
  const body = (from: Bag) => str(pick(bag(pick(from, "body")), "text"));
  const poll = ["pollCreationMessage", "pollCreationMessageV2", "pollCreationMessageV3", "pollCreationMessageV5", "pollCreationMessageV6"].map((name) => str(pick(of(name), "name"))).find(Boolean);
  return inside.map((item) => str(pick(item, "hydratedContentText"))).find(Boolean)
    || body(of("interactiveMessage")) || body(bag(pick(bag(pick(template, "format")), "interactiveMessageTemplate"))) || body(of("interactiveResponseMessage"))
    || str(pick(of("buttonsMessage"), "contentText")) || str(pick(of("listMessage"), "description", "title")) || (poll ? `Enquete: ${poll}` : "") || str(pick(of("eventMessage"), "name"));
}

/** A mensagem que está sendo respondida, só o bastante para mostrar em cima. */
function quotedOf(info: Bag): Quoted | undefined {
  const wa_id = str(pick(info, "stanzaId"), 120);
  const message = bag(pick(info, "quotedMessage"));
  if (!wa_id || !Object.keys(message).length) return undefined;
  const inner = content(unwrapMessage(message), false);
  const author = person(str(pick(info, "participant"), 100));
  return inner ? { wa_id, kind: inner.kind, text: inner.text.slice(0, 300), ...(author ? { author } : {}) } : undefined;
}

function content(message: Bag, deep = true): Pick<MessageInput, "kind" | "text" | "media" | "ad" | "quoted"> | null {
  const extended = bag(pick(message, "extendedTextMessage"));
  const plain = str(pick(message, "conversation")) || str(pick(extended, "text"));
  const found = MEDIA.map(([name, kind]) => ({ name, kind, body: bag(pick(message, name)), has: pick(message, name) !== undefined })).find((item) => item.has);
  const source = found ? found.body : extended;
  const info = bag(pick(source, "contextInfo"));
  const reply = bag(pick(info, "externalAdReply"));
  const clid = str(pick(reply, "ctwaClid"), 300);
  // A Meta marca o clique em mais de um lugar, e nem sempre em todos. Uma prévia
  // de link comum também vem em externalAdReply: sozinha, não prova anúncio.
  const entry = str(pick(info, "entryPointConversionSource"), 80);
  const fromAd = Boolean(clid) || str(pick(reply, "sourceType")) === "ad" || /^ctwa_ad/i.test(entry) || /^fb_ads/i.test(str(pick(info, "conversionSource"), 80));
  const ad = fromAd ? { ...clean({ title: str(pick(reply, "title"), 200), body: str(pick(reply, "body"), 400), url: str(pick(reply, "sourceURL"), 500), sourceId: str(pick(reply, "sourceID"), 80), clid, app: str(pick(reply, "sourceApp"), 40) || str(pick(info, "entryPointConversionApp"), 40) }) } : undefined;
  const quoted = deep ? quotedOf(info) : undefined;
  if (plain && !found) return { kind: "texto", text: plain, ad, quoted };
  if (found) {
    const { name, kind, body } = found;
    const seconds = Number(pick(body, "seconds"));
    const size = Number(pick(body, "fileLength"));
    const media = clean({ size: Number.isFinite(size) && size > 0 ? size : undefined, mime: str(pick(body, "mimetype"), 100), name: str(pick(body, "fileName", "title"), 200), seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : undefined, voice: pick(body, "PTT") === true || undefined, source: sourceOf(name, body) });
    return { kind, text: str(pick(body, "caption")) || (kind === "contato" ? str(pick(body, "displayName"), 200) : kind === "local" ? str(pick(body, "name", "address"), 200) : ""), media: Object.keys(media).length ? media : undefined, ad, quoted };
  }
  const answer = str(pick(bag(pick(message, "buttonsResponseMessage")), "selectedDisplayText")) || str(pick(bag(pick(message, "listResponseMessage")), "title")) || str(pick(bag(pick(message, "templateButtonReplyMessage")), "selectedDisplayText"));
  if (answer) return { kind: "texto", text: answer };
  const company = companyText(message);
  if (company) return { kind: "texto", text: company };
  const known = Object.keys(message).filter((key) => !/^(messageContextInfo|senderKeyDistributionMessage|reactionMessage|encReactionMessage|protocolMessage|pollUpdateMessage|keepInChatMessage|pinInChatMessage|albumMessage)$/i.test(key) && message[key]);
  // Só o nome do tipo vai para o registro, nunca o conteúdo: é como se descobre o que falta ler.
  if (known.length) console.info("[crm] tipo de mensagem sem leitura:", known.join(", "));
  return known.length ? { kind: "outro", text: "" } : null;
}
function clean<T extends Bag>(value: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && item !== "")) as { [K in keyof T]?: Exclude<T[K], undefined> };
}

/** 5564999990000:12@s.whatsapp.net é o aparelho 12 da mesma pessoa. */
const person = (jid: string) => jid.replace(/:\d+(?=@)/, "").replace(/@c\.us$/, "@s.whatsapp.net");
const PERSON = /^\d+@(s\.whatsapp\.net|lid)$/;
const GROUP = /^[\d-]+@g\.us$/;
export const isGroupJid = (jid: string) => GROUP.test(jid);
const phoneOf = (jid: string) => (/^\d+@s\.whatsapp\.net$/.test(jid) ? normalizePhone("+" + jid.split("@")[0]) : null);
function when(value: unknown): string | null {
  const number = Number(typeof value === "object" ? pick(bag(value), "low") : value);
  const date = Number.isFinite(number) && number > 0 ? new Date(number < 1e12 ? number * 1000 : number) : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Lê uma mensagem, no formato do aviso ({ Info, Message }) ou no do histórico
 * ({ key, message, messageTimestamp }). Nulo = não é conversa de pessoa nem de grupo. */
export function readMessage(raw: unknown, past = false): MessageInput | MessageChange | null {
  const data = bag(raw);
  const info = Object.keys(bag(pick(data, "Info"))).length ? bag(pick(data, "Info")) : bag(pick(data, "key"));
  const flat = Object.keys(info).length ? info : data;
  const chat = person(str(pick(flat, "Chat", "remoteJid", "chatJid"), 100));
  const group = GROUP.test(chat);
  if (!group && (!PERSON.test(chat) || pick(flat, "IsGroup") === true)) return null;
  for (const flag of ["isStatus", "isReaction", "pollVote"]) if (pick(data, flag) && pick(data, flag) !== "false") return null;
  const mine = pick(flat, "IsFromMe", "fromMe") === true;
  const wa_id = str(pick(flat, "ID"), 120);
  const message = bag(pick(data, "Message"));
  const protocol = bag(pick(message, "protocolMessage"));
  const target = str(pick(bag(pick(protocol, "key")), "ID"), 120);
  if (target) {
    const edited = bag(pick(protocol, "editedMessage"));
    const next = Object.keys(edited).length ? content(unwrapMessage(edited)) : null;
    if (next) return { change: "editar", wa_id: target, text: next.text };
    const type = pick(protocol, "type");
    return type === undefined || type === 0 || type === "REVOKE" ? { change: "apagar", wa_id: target, text: "" } : null;
  }
  const body = content(unwrapMessage(message));
  const sent_at = when(pick(flat, "Timestamp") ?? pick(data, "messageTimestamp", "Timestamp"));
  if (!wa_id || !body || !sent_at) return null;
  if (group) {
    // O grupo não é uma pessoa: o nome que vem no aviso é de quem escreveu, e
    // anúncio repassado ali dentro não é um lead chegando.
    const from = person(str(pick(flat, "Sender", "participant") ?? pick(data, "participant"), 100));
    return {
      jid: chat, group: true, wa_id, mine, ...body, ad: undefined, sent_at, ...(past ? { past: true } : {}),
      ...(mine ? { preview: previewOf(body.kind, body.text) } : written(from, person(str(pick(flat, "SenderAlt", "participantAlt", "participantPn"), 100)), str(pick(flat, "PushName") ?? pick(data, "pushName"), 120), body)),
    };
  }
  // Contato que chega pelo código interno (@lid): o número vem ao lado.
  // Também acontece o contrário: o número na frente e o código ao lado.
  const other = person(str(pick(flat, ...(mine ? ["RecipientAlt", "remoteJidAlt"] : ["SenderAlt", "remoteJidAlt", "senderPn"])), 100));
  const phone = phoneOf(chat) ?? phoneOf(other);
  const lid = [chat, other].find((jid) => /^\d+@lid$/.test(jid));
  return {
    jid: chat, ...(lid ? { lid } : {}), ...(phone ? { phone, phone_key: phoneKey(phone) } : {}), name: mine ? undefined : str(pick(flat, "PushName") ?? pick(data, "pushName"), 120).trim() || undefined,
    wa_id, mine, ...body, preview: previewOf(body.kind, body.text), sent_at, ...(past ? { past: true } : {}),
  };
}

/** Quem escreveu no grupo, e a prévia da lista já com o nome da pessoa na frente. */
function written(jid: string, other: string, push: string, { kind, text }: Pick<MessageInput, "kind" | "text">): Pick<MessageInput, "author" | "preview"> {
  const name = push.trim();
  const phone = phoneOf(jid) ?? phoneOf(other);
  const preview = previewOf(kind, text);
  return { ...(PERSON.test(jid) ? { author: { jid, ...(name ? { name } : {}), ...(phone ? { phone } : {}) } } : {}), preview: (name ? `${name.split(/\s+/)[0]}: ${preview}` : preview).slice(0, 160) };
}

const FLAT_KIND: Record<string, MessageKind> = { text: "texto", image: "imagem", video: "video", audio: "audio", voice: "audio", ptt: "audio", document: "documento", sticker: "figurinha", contact: "contato", location: "local" };
/** O aviso da conta ({ type, data }). O evento original vem em `raw`, que é o
 * mais completo (anúncio, duração, número de quem chega por @lid). Sem ele,
 * valem os campos resumidos. */
export function readAccountMessage(type: unknown, raw: unknown): MessageInput | MessageChange | null {
  const data = bag(raw);
  const inGroup = pick(data, "is_group") === true || GROUP.test(str(pick(data, "chat"), 100));
  const target = str(pick(data, "target_message_id"), 120);
  if (type === "message.deleted") return target ? { change: "apagar", wa_id: target, text: "" } : null;
  if (type === "message.edited") return target && str(pick(data, "text")) ? { change: "editar", wa_id: target, text: str(pick(data, "text")) } : null;
  if (type === "message.delivered" || type === "message.read") return receipts(pick(data, "message_ids"), type === "message.read" && !inGroup);
  // No grupo cada pessoa tem a sua reação. Texto vazio é reação tirada.
  if (type === "message.reaction") return target ? { change: "reagir", wa_id: target, emoji: str(pick(data, "reaction"), 16), mine: pick(data, "from_me") === true, ...(inGroup ? { author: person(str(pick(data, "from"), 100)) || "them" } : {}) } : null;
  if (type !== "message.received" && type !== "message.sent") return null;
  const outer = bag(pick(data, "raw"));
  const inner = bag(pick(outer, "data"));
  const flags = Object.fromEntries(["isStatus", "isReaction", "pollVote"].map((flag) => [flag, pick(outer, flag)]).filter(([, value]) => value));
  for (const original of [outer, inner]) if (Object.keys(bag(pick(original, "Info"))).length) return readMessage({ ...original, ...flags });
  const chat = str(pick(data, "chat"), 100);
  const jid = person(/^\d+$/.test(chat) ? `${chat}@s.whatsapp.net` : chat);
  const wa_id = str(pick(data, "message_id"), 120);
  const sent_at = when(pick(data, "timestamp"));
  const group = GROUP.test(jid);
  if ((!group && (inGroup || !PERSON.test(jid))) || !wa_id || !sent_at || pick(data, "type") === "reaction") return null;
  const mine = type === "message.sent";
  const kind = FLAT_KIND[str(pick(data, "type"), 40)] ?? "outro";
  const text = kind === "outro" ? "" : str(pick(data, "text"));
  if (group) return { jid, group: true, wa_id, mine, kind, text, sent_at, ...(mine ? { preview: previewOf(kind, text) } : written(person(str(pick(data, "from"), 100)), "", str(pick(data, "push_name"), 120), { kind, text })) };
  const phone = phoneOf(jid);
  return { jid, ...(phone ? { phone, phone_key: phoneKey(phone) } : {}), name: mine ? undefined : str(pick(data, "push_name"), 120).trim() || undefined, wa_id, mine, kind, text, preview: previewOf(kind, text), sent_at };
}

const receipts = (ids: unknown, read: boolean): MessageChange | null => {
  const wa_ids = (Array.isArray(ids) ? ids : []).flatMap((item) => str(item, 120) || []).slice(0, 200);
  return wa_ids.length ? { change: "recibo", wa_ids, receipt: read ? "lida" : "entregue" } : null;
};
/** O recibo que chega pelo webhook do número. No grupo, uma pessoa ler não quer
 * dizer que todas leram: fica como entregue. Leitura feita no nosso próprio
 * aparelho não diz nada sobre quem recebeu. */
export function readReceipt(state: unknown, raw: unknown): MessageChange | null {
  const data = bag(raw);
  return state === "Delivered" || state === "Read" ? receipts(pick(data, "MessageIDs"), state === "Read" && pick(data, "IsGroup") !== true) : null;
}

/** A resposta do histórico não tem formato publicado: procura a primeira lista
 * que pareça de mensagens. */
export function historyMessages(payload: unknown, depth = 0): unknown[] {
  if (Array.isArray(payload)) return payload.some((item) => pick(bag(item), "Info", "key", "Message") !== undefined) ? payload : [];
  if (depth > 4 || !payload || typeof payload !== "object") return [];
  for (const value of Object.values(payload)) {
    const found = historyMessages(value, depth + 1);
    if (found.length) return found;
  }
  return [];
}
