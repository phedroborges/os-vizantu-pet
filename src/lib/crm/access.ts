import { getSupabase } from "../supabase-client";
import { unwrap } from "../storage";
import { CrmInputError } from "./storage";
import type { CrmChat, CrmReply, WhatsappLink } from "./types";
import { attends, seesAll, type Viewer } from "./visible";

// A mesma regra de visible.ts, conferida no banco antes de abrir ou mudar algo.

type Row = Record<string, unknown>;
const db = () => getSupabase();
const refuse = (message = "Este atendimento é de outra pessoa."): never => { throw new CrmInputError(message); };
const isId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
const toOwned = (rows: unknown) => (rows as { contact_id: string; owner_id: string | null; status: string }[]).map((row) => ({ contactId: row.contact_id, ownerId: row.owner_id, status: row.status }));
const dealsOf = async (contactIds: string[]) => toOwned(unwrap(await db().from("crm_deals").select("contact_id, owner_id, status").in("contact_id", contactIds)));

export async function checkContact(viewer: Viewer, contactId: unknown): Promise<void> {
  if (seesAll(viewer.role)) return;
  if (!isId(contactId) || !attends(await dealsOf([contactId]), viewer.id)) refuse();
}
/** Conversa sem lead e grupo ficam com o dono. */
export async function checkChat(viewer: Viewer, chatId: unknown): Promise<void> {
  if (seesAll(viewer.role)) return;
  const chat = isId(chatId) ? (unwrap(await db().from("crm_chats").select("contact_id, is_group").eq("id", chatId).maybeSingle()) as { contact_id: string | null; is_group: boolean } | null) : null;
  if (!chat || chat.is_group) refuse();
  await checkContact(viewer, chat!.contact_id);
}
export async function checkMessage(viewer: Viewer, messageId: unknown): Promise<void> {
  if (seesAll(viewer.role)) return;
  const row = isId(messageId) ? (unwrap(await db().from("crm_messages").select("chat_id").eq("id", messageId).maybeSingle()) as { chat_id: string } | null) : null;
  await checkChat(viewer, row?.chat_id);
}
async function checkDeals(viewer: Viewer, ids: unknown[]): Promise<void> {
  if (!ids.length || ids.length > 200 || !ids.every(isId)) refuse();
  const wanted = [...new Set(ids as string[])];
  const mine = unwrap(await db().from("crm_deals").select("id").eq("owner_id", viewer.id).in("id", wanted)) as Row[];
  if (mine.length !== wanted.length) refuse();
}

export async function visibleChats(viewer: Viewer, all: { chats: CrmChat[]; replies: CrmReply[] }): Promise<typeof all> {
  if (seesAll(viewer.role)) return all;
  const ids = [...new Set((unwrap(await db().from("crm_deals").select("contact_id").eq("owner_id", viewer.id).order("created_at", { ascending: false }).limit(1000)) as { contact_id: string }[]).map((row) => row.contact_id))];
  const parts: Promise<ReturnType<typeof toOwned>>[] = [];
  for (let at = 0; at < ids.length; at += 100) parts.push(dealsOf(ids.slice(at, at + 100)));
  const byContact = Map.groupBy((await Promise.all(parts)).flat(), (deal) => deal.contactId);
  return { ...all, chats: all.chats.filter((chat) => !chat.isGroup && chat.contactId && attends(byContact.get(chat.contactId) ?? [], viewer.id)) };
}
export const visibleLink = (viewer: Viewer, link: WhatsappLink): WhatsappLink => (seesAll(viewer.role) ? link : { ...link, other: null });

/** O que quem atende pode fazer, e onde está o lead de que o pedido fala. O que
 * não está aqui (importar, apagar, passar para outra pessoa, mexer no funil, nas
 * etiquetas e nas respostas prontas) é do dono. */
const ALLOWED: Record<string, "dealId" | "dealIds" | "activityId" | "eventId" | "contactId"> = {
  ligacao: "dealId", visto: "dealId", mover: "dealId", ganhar: "dealId", perder: "dealId", reabrir: "dealId", editarNegocio: "dealId", etiquetas: "dealId", etiquetar: "dealId",
  nota: "dealId", atividade: "dealId", concluir: "activityId", apagarAtividade: "activityId", editarNota: "eventId", apagarNota: "eventId", editarContato: "contactId", lote: "dealIds",
};
const BULK = ["mover", "etiquetar", "perder"];
/** Confere o pedido antes de ele mudar o CRM. Devolve o pedido que vale. */
export async function checkCrm(viewer: Viewer, body: Row): Promise<Row> {
  if (seesAll(viewer.role)) return body;
  // Todo mundo cria etiqueta e resposta pronta. Mudar a que já existe muda para os outros.
  if ((body.action === "salvarEtiqueta" && !body.tagId) || (body.action === "resposta" && !body.replyId)) return body;
  if (body.action === "criar") {
    if (body.chatId) await checkChat(viewer, body.chatId);
    return { ...body, ownerId: viewer.id };
  }
  const key = Object.hasOwn(ALLOWED, String(body.action)) ? ALLOWED[String(body.action)] : refuse("Só o dono pode fazer isso no CRM.");
  if (body.action === "lote" && !BULK.includes(String((body.each as Row | undefined)?.action))) refuse("Só o dono pode fazer isso no CRM.");
  // Mudar um passo que já existe vale pelo passo, não pelo lead que veio junto.
  const at = body.action === "atividade" && body.activityId ? "activityId" : key;
  if (at === "contactId") await checkContact(viewer, body.contactId);
  else if (at === "dealIds") await checkDeals(viewer, Array.isArray(body.dealIds) ? body.dealIds : []);
  else if (at === "dealId") await checkDeals(viewer, [body.dealId]);
  else {
    const row = isId(body[at]) ? (unwrap(await db().from(at === "activityId" ? "crm_activities" : "crm_events").select("deal_id").eq("id", body[at]).maybeSingle()) as { deal_id: string } | null) : null;
    await checkDeals(viewer, [row?.deal_id]);
  }
  return body;
}
/** O WhatsApp digitado já é de um lead de outra pessoa? */
export async function checkNewLead(viewer: Viewer, phoneKey: string | null): Promise<void> {
  if (seesAll(viewer.role) || !phoneKey) return;
  const known = unwrap(await db().from("crm_contacts").select("id").eq("phone_key", phoneKey)) as { id: string }[];
  if (!known.length) return;
  const deals = await dealsOf(known.map((row) => row.id));
  if (deals.length && !attends(deals, viewer.id)) refuse("Este WhatsApp já é de um atendimento de outra pessoa. Peça ao dono para passar para você.");
}
