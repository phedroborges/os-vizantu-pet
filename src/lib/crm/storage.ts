import { randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret } from "../crypto-secrets";
import { todayIso } from "../dates";
import { validDate } from "../finance/calculations";
import { getSupabase } from "../supabase-client";
import { createProject, unwrap } from "../storage";
import { accountHookActive, accountInstance, chatHistory, createAccountHook, hasAccountHook, markChatRead, messageMedia, otherReceiver, removeAccountHooks, sendDirectText, setMessageHook, whatsappLinked, whatsappState } from "../whatsapp/provider";
import { ACTIVITIES, contactTitle } from "./figures";
import type { FormInput } from "./form";
import { historyMessages, KIND_LABEL, previewOf, readAccountMessage, readMessage, type MessageChange, type MessageInput } from "./message";
import { adOrigin, channelInfo, isChannel } from "./origin";
import { normalizePhone, phoneKey, showPhone } from "./phone";
import type { CrmActivity, CrmAd, CrmChat, CrmConsent, CrmContact, CrmData, CrmDeal, CrmDetail, CrmEvent, CrmForm, CrmMessage, CrmStage, CrmTag, WhatsappLink } from "./types";

/** O pedido veio errado: a frase vai para a tela. */
export class CrmInputError extends Error {}
const fail = (message: string): never => { throw new CrmInputError(message); };

type Row = Record<string, unknown>;
const db = () => getSupabase();
const now = () => new Date().toISOString();

// O banco escreve com_sublinhado e a tela lê semSublinhado: a troca é uma só.
function camel<T>(row: Row): T {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value])) as T;
}
const list = <T>(result: { data: unknown; error: { message: string } | null }) => (unwrap(result) as Row[]).map((row) => camel<T>(row));

/** O PostgREST corta em 1000 linhas sem avisar. */
async function every(read: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const page = unwrap(await read(from, from + 999)) as Row[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const DEAL = "*, contact:crm_contacts(*), tags:crm_deal_tags(tag_id), forms:crm_forms(state, step, total, version, created_at), activities:crm_activities(*)";
function toDeal(row: Row): CrmDeal {
  const { contact, tags, forms, activities, ...rest } = row as Row & { contact: Row; tags: { tag_id: string }[]; forms: (Row & { created_at: string })[]; activities: Row[] };
  const form = [...forms].sort((a, b) => b.created_at.localeCompare(a.created_at)).sort((a, b) => Number(b.state === "completo") - Number(a.state === "completo"))[0];
  return { ...camel<CrmDeal>(rest), contact: camel<CrmContact>(contact), tagIds: tags.map((tag) => tag.tag_id), form: form ? camel<NonNullable<CrmDeal["form"]>>(form) : null, activities: activities.map((item) => camel<CrmActivity>(item)) };
}

export async function loadCrm(): Promise<CrmData> {
  const [stages, tags, settings, deals, unread] = await Promise.all([
    db().from("crm_stages").select("*").order("position").order("created_at"),
    db().from("crm_tags").select("*").order("name"),
    db().from("crm_settings").select("lost_reasons, goal_cents").eq("id", 1).maybeSingle(),
    every((from, to) => db().from("crm_deals").select(DEAL).order("created_at", { ascending: false }).order("id").range(from, to)),
    db().from("crm_chats").select("id", { count: "exact", head: true }).gt("unread", 0).eq("archived", false),
  ]);
  const saved = unwrap(settings) as { lost_reasons: string[]; goal_cents: number } | null;
  return { stages: list<CrmStage>(stages), tags: list<CrmTag>(tags), deals: deals.map(toDeal), settings: { lostReasons: saved?.lost_reasons ?? [], goalCents: saved?.goal_cents ?? 0 }, unread: unread.count ?? 0 };
}

export async function loadDeal(id: string): Promise<CrmDetail | null> {
  const row = unwrap(await db().from("crm_deals").select(DEAL).eq("id", id).maybeSingle()) as Row | null;
  if (!row) return null;
  const deal = toDeal(row);
  const [others, forms, events, chat] = await Promise.all([
    db().from("crm_deals").select("id, status, service, created_at").eq("contact_id", deal.contactId).neq("id", id).order("created_at", { ascending: false }),
    db().from("crm_forms").select("*").eq("deal_id", id).order("created_at"),
    db().from("crm_events").select("*").eq("deal_id", id).order("created_at", { ascending: false }).limit(300),
    db().from("crm_chats").select("id").eq("contact_id", deal.contactId).order("last_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
  ]);
  const read = list<CrmForm>(forms);
  const consents = read.length ? list<CrmConsent>(await db().from("crm_consents").select("*").in("form_id", read.map((form) => form.id)).order("received_at", { ascending: false })) : [];
  return { deal, others: list<CrmDetail["others"][number]>(others), forms: read, consents, events: list<CrmEvent>(events), chatId: (unwrap(chat) as { id: string } | null)?.id ?? null };
}

export async function receiveForm(input: FormInput): Promise<void> {
  unwrap(await db().rpc("crm_receive_form", { p: input }));
}

// ---------- O que a pessoa faz na tela ----------

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) || null : null);
const id = (value: unknown, what = "o lead") => (typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value) ? value : fail(`Não foi possível encontrar ${what}.`));
const cents = (value: unknown) => (Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 100_000_000_00 ? Number(value) : fail("Confira o valor."));
const months = (value: unknown) => (value === null || value === undefined || value === "" ? null : Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 120 ? Number(value) : fail("Confira os meses de contrato."));
const day = (value: unknown) => (typeof value === "string" && validDate(value) ? value : fail("Confira a data."));
const texts = (value: unknown, max = 80) => (Array.isArray(value) ? [...new Set(value.flatMap((item) => text(item, max) ?? []))].slice(0, 20) : []);

async function log(dealId: string, kind: string, memberId: string, message = "", data: Row = {}) {
  unwrap(await db().from("crm_events").insert({ deal_id: dealId, kind, text: message, data, member_id: memberId }));
}
async function touch(dealId: string, patch: Row = {}) {
  const rows = unwrap(await db().from("crm_deals").update({ touched_at: now(), updated_at: now(), ...patch }).eq("id", dealId).select("id")) as Row[];
  if (!rows.length) fail("Este lead não existe mais. Recarregue a página.");
}
const readDeal = async (dealId: string) => (await loadDeal(dealId))?.deal ?? fail("Este lead não existe mais. Recarregue a página.");
const readStages = async () => list<CrmStage>(await db().from("crm_stages").select("*").order("position").order("created_at"));

function contactPatch(raw: Row): Row {
  const patch: Row = {};
  const sizes: [string, string, number][] = [["name", "name", 120], ["email", "email", 160], ["business", "business", 120], ["city", "city", 80], ["team", "team", 40], ["revenue", "revenue", 60]];
  for (const [from, to, max] of sizes) if (from in raw) patch[to] = text(raw[from], max);
  if ("name" in patch && !patch.name) fail("Escreva o nome.");
  if (patch.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(patch.email))) fail("Confira o e-mail.");
  if ("instagram" in raw) patch.instagram = text(raw.instagram, 80)?.replace(/^.*instagram\.com\//i, "").replace(/^@/, "").replace(/[/?].*$/, "") || null;
  if ("uf" in raw) patch.uf = text(raw.uf, 2)?.toUpperCase() ?? null;
  if ("businessTypes" in raw) patch.business_types = texts(raw.businessTypes);
  if ("pains" in raw) patch.pains = texts(raw.pains);
  if ("phone" in raw) {
    const phone = text(raw.phone, 30) ? normalizePhone(raw.phone) ?? fail("Confira o WhatsApp: DDD e número.") : null;
    patch.phone = phone;
    patch.phone_key = phone && phoneKey(phone);
  }
  return patch;
}

async function createLead(raw: Row, memberId: string): Promise<{ dealId: string; existed: boolean }> {
  const patch = contactPatch((raw.contact ?? {}) as Row);
  if (!patch.name) fail("Escreva o nome.");
  const chat = raw.chatId ? (unwrap(await db().from("crm_chats").select("*").eq("id", id(raw.chatId, "a conversa")).maybeSingle()) as Row | null) : null;
  if (chat?.phone_key && !patch.phone_key) Object.assign(patch, { phone: chat.phone, phone_key: chat.phone_key });
  const known = patch.phone_key ? (unwrap(await db().from("crm_contacts").select("*").eq("phone_key", patch.phone_key).maybeSingle()) as Row | null) : null;
  let contactId: string;
  if (known) {
    contactId = String(known.id);
    // Só completa o que falta: quem já está cadastrado não perde informação.
    const missing = Object.fromEntries(Object.entries(patch).filter(([key, value]) => value && value !== known[key] && (!known[key] || (Array.isArray(known[key]) && !(known[key] as unknown[]).length))));
    if (Object.keys(missing).length) unwrap(await db().from("crm_contacts").update({ ...missing, updated_at: now() }).eq("id", contactId));
  } else contactId = (unwrap(await db().from("crm_contacts").insert(patch).select("id").single()) as { id: string }).id;
  if (chat) unwrap(await db().from("crm_chats").update({ contact_id: contactId }).eq("id", chat.id));
  else if (patch.phone_key) unwrap(await db().from("crm_chats").update({ contact_id: contactId }).eq("phone_key", patch.phone_key).is("contact_id", null));

  const open = unwrap(await db().from("crm_deals").select("id").eq("contact_id", contactId).eq("status", "aberto").limit(1)) as { id: string }[];
  if (open.length) return { dealId: open[0].id, existed: true };
  const stages = await readStages();
  const stage = stages.find((item) => item.id === raw.stageId) ?? stages[0];
  const channel = isChannel(raw.channel) ? raw.channel : chat ? "whatsapp" : "direto";
  const ad = chat?.ad as CrmAd | null | undefined;
  const deal = unwrap(await db().from("crm_deals").insert({
    contact_id: contactId, stage_id: stage.id, furthest: stage.position, service: text(raw.service, 80), month_cents: cents(raw.monthCents ?? 0), once_cents: cents(raw.onceCents ?? 0), months: months(raw.months),
    channel, paid: channelInfo(channel).paid, origin: ad && channel === "meta_ads" ? adOrigin(ad) : {}, seen_at: now(), created_by: memberId,
  }).select("id").single()) as { id: string };
  await log(deal.id, "criou", memberId, "", { channel, ...(chat ? { chat: true } : {}) });
  if (text(raw.note, 4000)) await log(deal.id, "nota", memberId, text(raw.note, 4000)!);
  return { dealId: deal.id, existed: false };
}

async function saveFunnel(raw: Row) {
  const wanted = (Array.isArray(raw.stages) ? raw.stages : []).map((item: Row) => ({
    id: item.id ? id(item.id, "a etapa") : null, name: text(item.name, 40) ?? fail("Toda etapa precisa de um nome."),
    chance: Number.isInteger(item.chance) && Number(item.chance) >= 0 && Number(item.chance) <= 100 ? Number(item.chance) : fail("A chance vai de 0 a 100."),
    stale_days: item.staleDays === null || item.staleDays === undefined ? null : Number.isInteger(item.staleDays) && Number(item.staleDays) >= 1 && Number(item.staleDays) <= 365 ? Number(item.staleDays) : fail("Os dias parado vão de 1 a 365."),
  }));
  if (wanted.length < 2 || wanted.length > 12) fail("O funil precisa ter de 2 a 12 etapas.");
  const current = await readStages();
  const saved: string[] = [];
  for (const [index, { id: stageId, ...stage }] of wanted.entries()) {
    const values = { ...stage, position: index + 1 };
    saved.push(stageId ?? "");
    if (stageId) unwrap(await db().from("crm_stages").update(values).eq("id", stageId));
    else saved[index] = (unwrap(await db().from("crm_stages").insert(values).select("id").single()) as { id: string }).id;
  }
  // Etapa que saiu: os leads dela vão para a que ficou no lugar.
  for (const gone of current.filter((stage) => !saved.includes(stage.id))) {
    unwrap(await db().from("crm_deals").update({ stage_id: saved[Math.min(Math.max(gone.position - 1, 0), saved.length - 1)], stage_since: now() }).eq("stage_id", gone.id));
    unwrap(await db().from("crm_stages").delete().eq("id", gone.id));
  }
  const reasons = texts(raw.lostReasons, 60);
  if (!reasons.length) fail("Deixe pelo menos um motivo de perda.");
  unwrap(await db().from("crm_settings").update({ lost_reasons: reasons, goal_cents: cents(raw.goalCents ?? 0) }).eq("id", 1));
}

function activityValues(raw: Row): Row {
  return {
    kind: ACTIVITIES.some((item) => item.id === raw.kind) ? raw.kind : fail("Escolha o tipo."), title: text(raw.title, 160) ?? fail("Escreva o que precisa ser feito."),
    due_on: day(raw.dueOn), due_time: raw.dueTime ? (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw.dueTime)) ? raw.dueTime : fail("Confira o horário.")) : null,
  };
}

/** Tudo o que muda o CRM passa por aqui. Devolve o que a tela precisa saber. */
export async function mutateCrm(body: Row, memberId: string): Promise<Row> {
  const stamp = now();
  switch (body.action) {
    case "criar": return createLead(body, memberId);
    case "visto": {
      unwrap(await db().from("crm_deals").update({ seen_at: stamp }).eq("id", id(body.dealId)).is("seen_at", null));
      return {};
    }
    case "mover": {
      const [deal, stages] = [await readDeal(id(body.dealId)), await readStages()];
      const to = stages.find((stage) => stage.id === body.stageId) ?? fail("Esta etapa não existe mais. Recarregue a página.");
      if (deal.status !== "aberto") fail("Reabra o lead antes de mudar a etapa.");
      if (deal.stageId === to.id) return {};
      await touch(deal.id, { stage_id: to.id, stage_since: stamp, furthest: Math.max(deal.furthest, to.position), seen_at: deal.seenAt ?? stamp });
      await log(deal.id, "etapa", memberId, to.name, { from: stages.find((stage) => stage.id === deal.stageId)?.name });
      return {};
    }
    case "ganhar": {
      const deal = await readDeal(id(body.dealId));
      const [month, once] = [cents(body.monthCents ?? 0), cents(body.onceCents ?? 0)];
      if (!month && !once) fail("Informe o valor que foi fechado.");
      const closed = day(body.closedOn);
      if (closed > todayIso()) fail("A data da venda não pode ser depois de hoje.");
      await touch(deal.id, { status: "ganho", month_cents: month, once_cents: once, months: months(body.months), service: text(body.service, 80), closed_at: closed === todayIso() ? stamp : `${closed}T15:00:00.000Z`, lost_reason: null, lost_note: null, lost_auto: false, seen_at: deal.seenAt ?? stamp });
      await log(deal.id, "ganhou", memberId, "", { month, once, months: months(body.months) });
      return {};
    }
    case "perder": {
      const dealId = id(body.dealId);
      const reason = text(body.reason, 60) ?? fail("Escolha o motivo.");
      await touch(dealId, { status: "perdido", lost_reason: reason, lost_note: text(body.note, 600), lost_auto: false, closed_at: stamp, seen_at: stamp });
      await log(dealId, "perdeu", memberId, reason, text(body.note, 600) ? { note: text(body.note, 600) } : {});
      return {};
    }
    case "reabrir": {
      const dealId = id(body.dealId);
      await touch(dealId, { status: "aberto", lost_reason: null, lost_note: null, lost_auto: false, closed_at: null, stage_since: stamp, seen_at: stamp });
      await log(dealId, "reabriu", memberId);
      return {};
    }
    case "editarNegocio": {
      const raw = (body.patch ?? {}) as Row;
      const patch: Row = {};
      if ("service" in raw) patch.service = text(raw.service, 80);
      if ("monthCents" in raw) patch.month_cents = cents(raw.monthCents);
      if ("onceCents" in raw) patch.once_cents = cents(raw.onceCents);
      if ("months" in raw) patch.months = months(raw.months);
      if ("expectedOn" in raw) patch.expected_on = raw.expectedOn ? day(raw.expectedOn) : null;
      if ("channel" in raw) Object.assign(patch, isChannel(raw.channel) ? { channel: raw.channel, paid: channelInfo(raw.channel).paid } : fail("Escolha de onde o lead veio."));
      await touch(id(body.dealId), patch);
      return {};
    }
    case "editarContato": {
      const patch = contactPatch((body.patch ?? {}) as Row);
      const contactId = id(body.contactId);
      if (patch.phone_key && (unwrap(await db().from("crm_contacts").select("id").eq("phone_key", patch.phone_key).neq("id", contactId)) as Row[]).length) fail("Outro lead já usa este WhatsApp.");
      unwrap(await db().from("crm_contacts").update({ ...patch, updated_at: stamp }).eq("id", contactId));
      if (patch.phone_key) unwrap(await db().from("crm_chats").update({ contact_id: contactId }).eq("phone_key", patch.phone_key).is("contact_id", null));
      return {};
    }
    case "etiquetas": {
      const dealId = id(body.dealId);
      const wanted = [...new Set((Array.isArray(body.tagIds) ? body.tagIds : []).map((item) => id(item, "a etiqueta")))];
      unwrap(await db().from("crm_deal_tags").delete().eq("deal_id", dealId));
      if (wanted.length) unwrap(await db().from("crm_deal_tags").insert(wanted.map((tag_id) => ({ deal_id: dealId, tag_id }))));
      return {};
    }
    case "criarEtiqueta": {
      const name = text(body.name, 30) ?? fail("Escreva o nome da etiqueta.");
      const color = ["violet", "green", "amber", "red", "blue", "gray"].includes(String(body.color)) ? body.color : "violet";
      const result = await db().from("crm_tags").insert({ name, color }).select("id").single();
      if (result.error && /duplicate/i.test(result.error.message)) fail("Já existe uma etiqueta com esse nome.");
      return { id: (unwrap(result) as { id: string }).id };
    }
    case "apagarEtiqueta": {
      unwrap(await db().from("crm_tags").delete().eq("id", id(body.tagId, "a etiqueta")));
      return {};
    }
    case "nota": {
      const dealId = id(body.dealId);
      const note = text(body.text, 4000) ?? fail("Escreva a anotação.");
      await touch(dealId);
      await log(dealId, "nota", memberId, note);
      return {};
    }
    case "apagarNota": {
      unwrap(await db().from("crm_events").delete().eq("id", id(body.eventId, "a anotação")).eq("kind", "nota"));
      return {};
    }
    case "atividade": {
      const values = activityValues(body);
      if (body.activityId) unwrap(await db().from("crm_activities").update(values).eq("id", id(body.activityId, "a atividade")));
      else {
        const dealId = id(body.dealId);
        await touch(dealId, { seen_at: stamp });
        unwrap(await db().from("crm_activities").insert({ ...values, deal_id: dealId, created_by: memberId }));
      }
      return {};
    }
    case "concluir": {
      const rows = unwrap(await db().from("crm_activities").update({ done_at: body.done === false ? null : stamp }).eq("id", id(body.activityId, "a atividade")).select("deal_id, title, kind")) as { deal_id: string; title: string; kind: string }[];
      if (!rows.length) fail("Esta atividade não existe mais.");
      if (body.done !== false) {
        await touch(rows[0].deal_id);
        await log(rows[0].deal_id, "fez", memberId, rows[0].title, { kind: rows[0].kind });
      }
      return {};
    }
    case "apagarAtividade": {
      unwrap(await db().from("crm_activities").delete().eq("id", id(body.activityId, "a atividade")));
      return {};
    }
    case "funil": {
      await saveFunnel(body);
      return {};
    }
    case "projeto": {
      const deal = await readDeal(id(body.dealId));
      if (deal.status !== "ganho") fail("Marque a venda como ganha antes de criar o projeto.");
      if (deal.projectId) return { projectId: deal.projectId };
      const { contact } = deal;
      const project = await createProject({ name: contactTitle(contact), client: contact.name, clientCity: [contact.city, contact.uf].filter(Boolean).join("/"), clientInstagram: contact.instagram ?? undefined, setupStep: "dados" });
      await touch(deal.id, { project_id: project.id });
      await log(deal.id, "projeto", memberId, project.name, { projectId: project.id });
      return { projectId: project.id };
    }
    case "apagar": {
      const deal = await readDeal(id(body.dealId));
      unwrap(await db().from("crm_deals").delete().eq("id", deal.id));
      const left = unwrap(await db().from("crm_deals").select("id").eq("contact_id", deal.contactId).limit(1)) as Row[];
      if (!left.length) unwrap(await db().from("crm_contacts").delete().eq("id", deal.contactId));
      return {};
    }
    default: return fail("Pedido desconhecido.");
  }
}

// ---------- Conversas ----------

export async function listChats(): Promise<CrmChat[]> {
  return list<CrmChat>(await db().from("crm_chats").select("id, phone, name, contact_id, last_at, last_text, last_mine, unread, archived, ad").order("last_at", { ascending: false, nullsFirst: false }).limit(500));
}

export async function loadMessages(chatId: string, before?: string): Promise<{ messages: CrmMessage[]; more: boolean }> {
  let query = db().from("crm_messages").select("id, mine, kind, text, media, member_id, sent_at").eq("chat_id", id(chatId, "a conversa")).order("sent_at", { ascending: false }).order("id").limit(81);
  if (before && Number.isFinite(Date.parse(before))) query = query.lt("sent_at", before);
  const rows = list<CrmMessage>(await query);
  return { messages: rows.slice(0, 80).reverse(), more: rows.length > 80 };
}

type ChatRow = { id: string; jid: string; phone: string | null; contact_id: string | null; unread: number };
const readChat = async (chatId: unknown) => (unwrap(await db().from("crm_chats").select("id, jid, phone, contact_id, unread").eq("id", id(chatId, "a conversa")).maybeSingle()) as ChatRow | null) ?? fail("Esta conversa não existe mais.");

/** A conversa do contato, criada vazia se ele nunca escreveu. */
export async function chatFor(contactId: unknown): Promise<string> {
  const contact = unwrap(await db().from("crm_contacts").select("id, name, phone, phone_key").eq("id", id(contactId)).maybeSingle()) as { id: string; name: string; phone: string | null; phone_key: string | null } | null;
  if (!contact) fail("Este lead não existe mais.");
  if (!contact!.phone) fail("Este lead está sem WhatsApp. Complete o número primeiro.");
  const found = unwrap(await db().from("crm_chats").select("id").eq("phone_key", contact!.phone_key).maybeSingle()) as { id: string } | null;
  if (found) {
    unwrap(await db().from("crm_chats").update({ contact_id: contact!.id }).eq("id", found.id));
    return found.id;
  }
  return (unwrap(await db().from("crm_chats").insert({ jid: `${contact!.phone}@s.whatsapp.net`, phone: contact!.phone, phone_key: contact!.phone_key, contact_id: contact!.id }).select("id").single()) as { id: string }).id;
}

async function storeMessage(input: MessageInput): Promise<{ chat_id: string; added: boolean }> {
  return unwrap(await db().rpc("crm_receive_message", { p: input })) as { chat_id: string; added: boolean };
}

/** Quem chama por um anúncio já vira lead, com a origem certa. O serviço repete
 * avisos: a mesma mensagem nunca cria nem anota duas vezes. */
async function leadFromAd(chatId: string, ad: CrmAd, waId: string): Promise<void> {
  const chat = unwrap(await db().from("crm_chats").select("id, name, phone, phone_key, contact_id").eq("id", chatId).single()) as { name: string | null; phone: string | null; phone_key: string | null; contact_id: string | null };
  let contactId = chat.contact_id;
  if (!contactId) {
    contactId = (unwrap(await db().from("crm_contacts").insert({ name: (chat.name ?? "").trim().slice(0, 120) || showPhone(chat.phone) || "Sem nome", phone: chat.phone, phone_key: chat.phone_key }).select("id").single()) as { id: string }).id;
    unwrap(await db().from("crm_chats").update({ contact_id: contactId }).eq("id", chatId));
  }
  const deals = unwrap(await db().from("crm_deals").select("id, status").eq("contact_id", contactId).order("created_at", { ascending: false })) as { id: string; status: string }[];
  if (deals.length) {
    const noted = unwrap(await db().from("crm_events").select("id").in("deal_id", deals.map((deal) => deal.id)).eq("data->>wa_id", waId).limit(1)) as Row[];
    if (noted.length) return;
  }
  // Negócio aberto ou cliente que já comprou: a primeira origem fica, e o clique
  // novo entra no histórico. Só quem estava perdido, ou é novo, abre outro.
  let dealId = (deals.find((deal) => deal.status === "aberto") ?? deals.find((deal) => deal.status === "ganho"))?.id;
  const again = Boolean(dealId);
  if (!dealId) {
    const [stage] = await readStages();
    dealId = (unwrap(await db().from("crm_deals").insert({ contact_id: contactId, stage_id: stage.id, furthest: stage.position, channel: "meta_ads", paid: true, origin: adOrigin(ad) }).select("id").single()) as { id: string }).id;
  }
  unwrap(await db().from("crm_events").insert({ deal_id: dealId, kind: "anuncio", text: ad.title ?? "", data: { channel: "meta_ads", wa_id: waId, ...(again ? { again } : {}) } }));
}
// Uma de cada vez: duas mensagens no mesmo segundo não abrem dois negócios.
let adQueue: Promise<unknown> = Promise.resolve();
const queueAdLead = (chatId: string, ad: CrmAd, waId: string): Promise<void> => {
  const next = adQueue.then(() => leadFromAd(chatId, ad, waId));
  adQueue = next.catch(() => undefined);
  return next;
};
async function changeMessage(change: MessageChange) {
  const patch = change.change === "apagar" ? { kind: "apagada", text: "", media: null } : { text: change.text };
  const rows = unwrap(await db().from("crm_messages").update(patch).eq("wa_id", change.wa_id).select("chat_id, sent_at")) as { chat_id: string; sent_at: string }[];
  // A lista mostra a última mensagem: ela muda junto.
  if (rows.length) unwrap(await db().from("crm_chats").update({ last_text: change.change === "apagar" ? KIND_LABEL.apagada : previewOf("texto", change.text) }).eq("id", rows[0].chat_id).eq("last_at", rows[0].sent_at));
}

export async function mutateChat(chatId: string, body: Row, memberId: string): Promise<Row> {
  const chat = await readChat(chatId);
  switch (body.action) {
    case "enviar": {
      const message = text(body.text, 4000) ?? fail("Escreva a mensagem.");
      if (!whatsappLinked()) fail("O WhatsApp não está ligado neste servidor.");
      const own = "3EB0" + randomBytes(9).toString("hex").toUpperCase();
      const wa_id = await sendDirectText(chat.phone ?? chat.jid, message, own);
      await storeMessage({ jid: chat.jid, ...(chat.phone ? { phone: chat.phone, phone_key: phoneKey(chat.phone) } : {}), wa_id, mine: true, kind: "texto", text: message, preview: previewOf("texto", message), sent_at: now(), member_id: memberId });
      if (chat.contact_id) unwrap(await db().from("crm_deals").update({ seen_at: now() }).eq("contact_id", chat.contact_id).eq("status", "aberto").is("seen_at", null));
      return {};
    }
    case "lida": {
      if (!chat.unread) return {};
      const last = unwrap(await db().from("crm_messages").select("wa_id").eq("chat_id", chat.id).eq("mine", false).order("sent_at", { ascending: false }).limit(Math.min(chat.unread, 30))) as { wa_id: string }[];
      unwrap(await db().from("crm_chats").update({ unread: 0 }).eq("id", chat.id));
      // No celular ela também fica lida. Se o serviço recusar, aqui já está.
      if (last.length && whatsappLinked()) await markChatRead(chat.phone ?? chat.jid, last.map((row) => row.wa_id)).catch((error) => console.warn("[crm] marcar como lida:", error));
      return {};
    }
    case "arquivar": {
      unwrap(await db().from("crm_chats").update({ archived: body.archived !== false, unread: 0 }).eq("id", chat.id));
      return {};
    }
    case "historico": {
      const messages = historyMessages(await chatHistory(chat.phone ?? chat.jid, 90)).map((item) => readMessage(item, true));
      let added = 0;
      for (const message of messages) if (message && !("change" in message) && (await storeMessage({ ...message, jid: chat.jid, ...(chat.phone ? { phone: chat.phone, phone_key: phoneKey(chat.phone) } : {}) })).added) added++;
      return { added };
    }
    default: return fail("Pedido desconhecido.");
  }
}

export async function loadMedia(messageId: string): Promise<{ mime: string; bytes: Buffer; name?: string } | null> {
  const row = unwrap(await db().from("crm_messages").select("wa_id, media, chat:crm_chats(jid)").eq("id", id(messageId, "o arquivo")).maybeSingle()) as { wa_id: string; media: { mime?: string; name?: string } | null; chat: { jid: string } } | null;
  const file = row && (await messageMedia(row.chat.jid, row.wa_id));
  return file ? { ...file, mime: row.media?.mime?.split(";")[0] || file.mime, name: row.media?.name } : null;
}

// ---------- Ligação com o número ----------

type Hook = { hook_secret: string | null; hook_since: string | null; hook_last_at: string | null };
const readHook = async () => (unwrap(await db().from("crm_settings").select("hook_secret, hook_since, hook_last_at").eq("id", 1).maybeSingle()) as Hook | null) ?? { hook_secret: null, hook_since: null, hook_last_at: null };

/** Segredo criado pela Stevo começa assim: a ligação é pelo webhook da conta. */
const byAccount = (secret: string | null) => Boolean(secret?.startsWith("whsec_"));
const plainSecret = (hook: Hook) => (hook.hook_secret ? decryptSecret(hook.hook_secret) : null);

export async function whatsappLink(address: string | null = null): Promise<WhatsappLink> {
  const hook = await readHook();
  const base = { receiving: Boolean(hook.hook_secret), since: hook.hook_since, lastAt: hook.hook_last_at };
  if (!whatsappLinked()) return { ...base, configured: false, online: false, number: null, name: null, taken: false };
  try {
    const shared = hasAccountHook();
    const [state, other, active] = await Promise.all([
      whatsappState(),
      shared ? otherReceiver().catch((error) => { console.warn("[crm] quem mais recebe:", error); return null; }) : null,
      // Sem resposta da conta vale o que está guardado: não é prova de que parou.
      shared && address && byAccount(plainSecret(hook)) ? accountHookActive(address).catch(() => true) : true,
    ]);
    return { ...base, receiving: base.receiving && active, configured: true, online: state.online, number: state.number, name: state.name, taken: !shared && !hook.hook_secret && state.delivered > 0, other };
  } catch (error) {
    return { ...base, configured: true, online: false, number: null, name: null, taken: false, problem: error instanceof Error ? error.message : "O serviço de WhatsApp não respondeu." };
  }
}

/** O segredo vai direto do serviço para o banco, cifrado. Ninguém digita nem vê. */
export async function linkWhatsapp(address: string, replace: boolean): Promise<void> {
  const current = await whatsappLink();
  if (!current.configured) fail("O WhatsApp não está ligado neste servidor.");
  if (current.problem || !current.online) fail("O número da Vizantu está desconectado do serviço de WhatsApp.");
  const save = async (secret: string) => unwrap(await db().from("crm_settings").update({ hook_secret: encryptSecret(secret), hook_since: now(), hook_last_at: null }).eq("id", 1));
  if (hasAccountHook()) {
    try {
      await accountInstance();
      const made = await createAccountHook(address);
      await save(made.secret);
      // Uma ligação anterior nossa sai só depois que a nova está guardada.
      await removeAccountHooks(address, made.id);
    } catch (error) { fail(error instanceof Error ? error.message : "A conta da Stevo não respondeu."); }
    return;
  }
  if (current.taken && !replace) fail("Outro sistema já recebe as mensagens deste número. Ligar aqui desliga o outro.");
  const secret = randomBytes(32).toString("hex");
  const before = await readHook();
  // Guarda antes de ligar: a primeira mensagem pode chegar no mesmo segundo.
  await save(secret);
  try { await setMessageHook(address, secret); }
  catch (error) {
    unwrap(await db().from("crm_settings").update(before).eq("id", 1));
    throw error;
  }
}
export async function unlinkWhatsapp(address: string): Promise<void> {
  const secret = plainSecret(await readHook());
  // Só desliga o que este sistema ligou: o webhook do número pode ser de outro.
  if (byAccount(secret)) await removeAccountHooks(address);
  else if (secret) await setMessageHook(null);
  unwrap(await db().from("crm_settings").update({ hook_secret: null, hook_since: null }).eq("id", 1));
}

export async function hookSecret(): Promise<string | null> {
  return plainSecret(await readHook());
}
export async function receiveHook(event: { event?: unknown; data?: unknown } & Row): Promise<void> {
  let message: MessageInput | MessageChange | null;
  if (typeof event.type === "string" && event.instance) {
    if ((event.instance as Row).id !== (await accountInstance())) return;
    message = readAccountMessage(event.type, event.data);
  } else {
    if (event.event !== "Message" && event.event !== "SendMessage") return;
    const flags = Object.fromEntries(["isStatus", "isReaction", "pollVote"].filter((key) => event[key]).map((key) => [key, event[key]]));
    message = readMessage({ ...(event.data as Row), ...flags });
  }
  if (!message) return;
  if ("change" in message) await changeMessage(message);
  else {
    const { chat_id } = await storeMessage(message);
    if (message.ad && !message.mine) await queueAdLead(chat_id, message.ad, message.wa_id);
  }
  unwrap(await db().from("crm_settings").update({ hook_last_at: now() }).eq("id", 1));
}
