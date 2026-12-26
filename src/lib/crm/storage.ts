import { randomBytes, randomUUID } from "node:crypto";
import { decryptSecret, encryptSecret } from "../crypto-secrets";
import { todayIso } from "../dates";
import { validDate } from "../finance/calculations";
import { getSupabase } from "../supabase-client";
import { createProject, unwrap } from "../storage";
import { accountHookActive, accountInstance, chatHistory, createAccountHook, deleteSent, editSent, hasAccountHook, listWhatsappGroups, markChatRead, messageMedia, otherReceiver, profilePhoto, reactTo, removeAccountHooks, sendDirectMedia, sendDirectText, sourceMedia, setMessageHook, whatsappLinked, whatsappState, type DirectQuote } from "../whatsapp/provider";
import { ACTIVITIES, contactTitle, funnelLabel, isReactivation } from "./figures";
import type { FormInput } from "./form";
import { isColor, isStageIcon, isTagIcon } from "./looks";
import { historyMessages, isGroupJid, KIND_LABEL, previewOf, readAccountMessage, readMessage, readReceipt, type MediaSource, type MessageChange, type MessageInput } from "./message";
import { adOrigin, channelInfo, isChannel, siteChannel } from "./origin";
import { normalizePhone, phoneKey, showPhone } from "./phone";
import type { CrmActivity, CrmAd, CrmChat, CrmConsent, CrmContact, CrmData, CrmDeal, CrmDetail, CrmEvent, CrmForm, CrmFunnel, CrmMessage, CrmReply, CrmScheduled, CrmStage, CrmTag, MessageKind, Quoted, WhatsappLink } from "./types";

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

const isFunnel = (value: unknown): value is CrmFunnel => value === "aquisicao" || value === "recorrencia";
const funnelOf = (value: unknown): CrmFunnel => (isFunnel(value) ? value : "aquisicao");
const stagesOf = (stages: CrmStage[], funnel: CrmFunnel) => stages.filter((item) => item.funnel === funnel);
const reactivationStage = (stages: CrmStage[]) => {
  const acq = stagesOf(stages, "aquisicao");
  return acq.find(isReactivation) ?? acq[0];
};

const DEAL = "*, contact:crm_contacts(*), tags:crm_deal_tags(tag_id), forms:crm_forms(state, step, total, version, created_at), activities:crm_activities(*)";
const DEAL_CHAT = "id, contact_id, unread, last_at, last_text, last_mine, photo_at";
function toDeal(row: Row, chat?: Row): CrmDeal {
  const { contact, tags, forms, activities, ...rest } = row as Row & { contact: Row; tags: { tag_id: string }[]; forms: (Row & { created_at: string })[]; activities: Row[] };
  const form = [...forms].sort((a, b) => b.created_at.localeCompare(a.created_at)).sort((a, b) => Number(b.state === "completo") - Number(a.state === "completo"))[0];
  const deal = camel<CrmDeal>(rest);
  // Vale também para quem entrou antes desta regra.
  return { ...deal, channel: form ? siteChannel(deal.channel) : deal.channel, funnel: funnelOf(rest.funnel), contact: camel<CrmContact>(contact), tagIds: tags.map((tag) => tag.tag_id), chat: chat ? camel<NonNullable<CrmDeal["chat"]>>(chat) : null, form: form ? camel<NonNullable<CrmDeal["form"]>>(form) : null, activities: activities.map((item) => camel<CrmActivity>(item)) };
}

const SCHEDULED = "id, chat_id, text, send_at, state, unless_reply, problem, member_id";
export async function loadCrm(): Promise<CrmData> {
  const [stages, tags, settings, deals, unread, chats, scheduled] = await Promise.all([
    db().from("crm_stages").select("*").order("funnel").order("position").order("created_at"),
    db().from("crm_tags").select("*").order("name"),
    db().from("crm_settings").select("lost_reasons, goal_cents, default_owner_id").eq("id", 1).maybeSingle(),
    every((from, to) => db().from("crm_deals").select(DEAL).order("created_at", { ascending: false }).order("id").range(from, to)),
    // Grupo tem a contagem dele, dentro de Conversas: não se mistura com lead esperando.
    db().from("crm_chats").select("id", { count: "exact", head: true }).gt("unread", 0).eq("archived", false).eq("is_group", false),
    every((from, to) => db().from("crm_chats").select(DEAL_CHAT).not("contact_id", "is", null).order("last_at", { ascending: true, nullsFirst: true }).order("id").range(from, to)),
    db().from("crm_scheduled").select(SCHEDULED).in("state", ["agendada", "falhou"]).order("send_at").limit(500),
  ]);
  const saved = unwrap(settings) as { lost_reasons: string[]; goal_cents: number; default_owner_id: string | null } | null;
  // Em ordem: se a pessoa tem duas conversas, vale a mais recente.
  const chatOf = new Map(chats.map((chat) => [chat.contact_id, chat]));
  const normalizedStages = list<CrmStage>(stages).map((item) => ({ ...item, funnel: funnelOf(item.funnel) }));
  return { stages: normalizedStages, tags: list<CrmTag>(tags), deals: deals.map((row) => toDeal(row, chatOf.get(row.contact_id))), settings: { lostReasons: saved?.lost_reasons ?? [], goalCents: saved?.goal_cents ?? 0, defaultOwnerId: saved?.default_owner_id ?? null }, unread: unread.count ?? 0, scheduled: list<CrmScheduled>(scheduled) };
}

export async function loadDeal(id: string): Promise<CrmDetail | null> {
  const row = unwrap(await db().from("crm_deals").select(DEAL).eq("id", id).maybeSingle()) as Row | null;
  if (!row) return null;
  const contactId = String(row.contact_id);
  const [others, forms, events, chatRow] = await Promise.all([
    db().from("crm_deals").select("id, owner_id, funnel, status, service, created_at").eq("contact_id", contactId).neq("id", id).order("created_at", { ascending: false }),
    db().from("crm_forms").select("*").eq("deal_id", id).order("created_at"),
    db().from("crm_events").select("*").eq("deal_id", id).order("created_at", { ascending: false }).limit(300),
    db().from("crm_chats").select(DEAL_CHAT).eq("contact_id", contactId).order("last_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
  ]);
  const deal = toDeal(row, (unwrap(chatRow) as Row | null) ?? undefined);
  const read = list<CrmForm>(forms).map((form) => ({ ...form, channel: siteChannel(form.channel) }));
  const consents = read.length ? list<CrmConsent>(await db().from("crm_consents").select("*").in("form_id", read.map((form) => form.id)).order("received_at", { ascending: false })) : [];
  return { deal, others: list<CrmDetail["others"][number]>(others).map((item) => ({ ...item, funnel: funnelOf(item.funnel) })), forms: read, consents, events: list<CrmEvent>(events), chatId: deal.chat?.id ?? null };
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
const readStages = async () => list<CrmStage>(await db().from("crm_stages").select("*").order("funnel").order("position").order("created_at")).map((item) => ({ ...item, funnel: funnelOf(item.funnel) }));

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

async function createLead(raw: Row, memberId: string): Promise<{ dealId: string; contactId: string; existed: boolean }> {
  const patch = contactPatch((raw.contact ?? {}) as Row);
  if (!patch.name) fail("Escreva o nome.");
  // Antes de gravar qualquer coisa: a recusa não pode deixar um contato solto.
  const cameOn = raw.imported && raw.createdOn ? day(raw.createdOn) : null;
  if (cameOn && cameOn > todayIso()) fail("A data de entrada não pode ser depois de hoje.");
  const chat = raw.chatId ? (unwrap(await db().from("crm_chats").select("*").eq("id", id(raw.chatId, "a conversa")).maybeSingle()) as Row | null) : null;
  if (chat?.phone_key && !patch.phone_key) Object.assign(patch, { phone: chat.phone, phone_key: chat.phone_key });
  const search = patch.phone_key ? { column: "phone_key", value: patch.phone_key } : raw.imported && patch.email ? { column: "email", value: patch.email } : null;
  const known = search ? (unwrap(await db().from("crm_contacts").select("*").eq(search.column, search.value).order("created_at").limit(1).maybeSingle()) as Row | null) : null;
  let contactId: string;
  if (known) {
    contactId = String(known.id);
    // Só completa o que falta: quem já está cadastrado não perde informação.
    const missing = Object.fromEntries(Object.entries(patch).filter(([key, value]) => value && value !== known[key] && (!known[key] || (Array.isArray(known[key]) && !(known[key] as unknown[]).length))));
    if (Object.keys(missing).length) unwrap(await db().from("crm_contacts").update({ ...missing, updated_at: now() }).eq("id", contactId));
  } else contactId = (unwrap(await db().from("crm_contacts").insert(patch).select("id").single()) as { id: string }).id;
  if (chat) unwrap(await db().from("crm_chats").update({ contact_id: contactId }).eq("id", chat.id));
  else if (patch.phone_key) unwrap(await db().from("crm_chats").update({ contact_id: contactId }).eq("phone_key", patch.phone_key).is("contact_id", null));

  const stages = await readStages();
  const picked = stages.find((item) => item.id === raw.stageId);
  const targetFunnel: CrmFunnel = picked?.funnel ?? funnelOf(raw.funnel);
  const stage = picked ?? stagesOf(stages, targetFunnel)[0] ?? stages[0];
  // Uma pessoa fica em um funil por vez. E planilha não abre negócio novo para
  // quem já passou por aqui: só completa.
  const before = unwrap(await db().from("crm_deals").select("id, status").eq("contact_id", contactId)) as { id: string; status: string }[];
  const same = before.find((item) => item.status === "aberto") ?? (raw.imported ? before[0] : undefined);
  if (same) return { dealId: same.id, contactId, existed: true };
  const channel = isChannel(raw.channel) ? raw.channel : chat ? "whatsapp" : "direto";
  const ad = chat?.ad as CrmAd | null | undefined;
  const arrived = cameOn ? `${cameOn}T12:00:00.000Z` : now();
  const status = raw.imported && (raw.status === "ganho" || raw.status === "perdido") ? raw.status : "aberto";
  const deal = unwrap(await db().from("crm_deals").insert({
    contact_id: contactId, funnel: stage.funnel, stage_id: stage.id, furthest: stage.position, service: text(raw.service, 80), month_cents: cents(raw.monthCents ?? 0), once_cents: cents(raw.onceCents ?? 0), months: months(raw.months),
    channel, paid: channelInfo(channel).paid, origin: ad && channel === "meta_ads" ? adOrigin(ad) : {}, seen_at: now(), created_by: memberId, owner_id: raw.ownerId ? id(raw.ownerId, "o responsável") : memberId, created_at: arrived, status, closed_at: status === "aberto" ? null : arrived,
  }).select("id").single()) as { id: string };
  await log(deal.id, "criou", memberId, "", { channel, ...(chat ? { chat: true } : {}), ...(raw.imported ? { imported: true } : {}) });
  const tagIds = [...new Set((Array.isArray(raw.tagIds) ? raw.tagIds : []).map((item) => id(item, "a etiqueta")))];
  if (tagIds.length) unwrap(await db().from("crm_deal_tags").insert(tagIds.map((tag_id) => ({ deal_id: deal.id, tag_id }))));
  if (text(raw.note, 4000)) await log(deal.id, "nota", memberId, text(raw.note, 4000)!);
  // Cliente que veio na planilha já começa no Pós-venda.
  const after = status === "ganho" ? stagesOf(stages, "recorrencia")[0] : undefined;
  if (after) await openNextDeal(await readDeal(deal.id), after, memberId, now(), { onceCents: 0, note: "Cliente ativo · Pós-venda" });
  return { dealId: deal.id, contactId, existed: false };
}

/** A planilha chega aos poucos. Uma linha com problema não derruba as outras. */
async function importLeads(raw: Row, memberId: string) {
  const rows = Array.isArray(raw.rows) ? (raw.rows as Row[]) : [];
  if (!rows.length || rows.length > 100) fail("Envie até 100 linhas por vez.");
  const result = { created: 0, existed: 0, problems: [] as { line: number; text: string }[] };
  for (const row of rows) {
    try { result[(await createLead({ ...row, chatId: undefined, imported: true }, memberId)).existed ? "existed" : "created"]++; }
    catch (error) {
      if (!(error instanceof CrmInputError)) console.error("[crm] importar linha:", error);
      result.problems.push({ line: Number(row.line) || 0, text: error instanceof CrmInputError ? error.message : "Não foi possível guardar esta linha." });
    }
  }
  return result;
}

async function saveFunnel(raw: Row) {
  const funnel: CrmFunnel = funnelOf(raw.funnel);
  const wanted = (Array.isArray(raw.stages) ? raw.stages : []).map((item: Row) => ({
    id: item.id ? id(item.id, "a etapa") : null, name: text(item.name, 40) ?? fail("Toda etapa precisa de um nome."),
    chance: Number.isInteger(item.chance) && Number(item.chance) >= 0 && Number(item.chance) <= 100 ? Number(item.chance) : fail("A chance vai de 0 a 100."),
    stale_days: item.staleDays === null || item.staleDays === undefined ? null : Number.isInteger(item.staleDays) && Number(item.staleDays) >= 1 && Number(item.staleDays) <= 365 ? Number(item.staleDays) : fail("Os dias parado vão de 1 a 365."),
    color: isColor(item.color) ? item.color : "violet", icon: isStageIcon(item.icon) ? item.icon : "etapa",
  }));
  if (wanted.length < 2 || wanted.length > 12) fail("O funil precisa ter de 2 a 12 etapas.");
  const current = stagesOf(await readStages(), funnel);
  const saved: string[] = [];
  for (const [index, { id: stageId, ...stage }] of wanted.entries()) {
    const values = { ...stage, funnel, position: index + 1 };
    saved.push(stageId ?? "");
    if (stageId) unwrap(await db().from("crm_stages").update(values).eq("id", stageId).eq("funnel", funnel));
    else saved[index] = (unwrap(await db().from("crm_stages").insert(values).select("id").single()) as { id: string }).id;
  }
  // Etapa que saiu: os leads dela vão para a que ficou no lugar, no mesmo funil.
  for (const gone of current.filter((stage) => !saved.includes(stage.id))) {
    unwrap(await db().from("crm_deals").update({ stage_id: saved[Math.min(Math.max(gone.position - 1, 0), saved.length - 1)], stage_since: now() }).eq("stage_id", gone.id));
    unwrap(await db().from("crm_stages").delete().eq("id", gone.id));
  }
  if ("lostReasons" in raw) {
    const reasons = texts(raw.lostReasons, 60);
    if (!reasons.length) fail("Deixe pelo menos um motivo de perda.");
    unwrap(await db().from("crm_settings").update({ lost_reasons: reasons, goal_cents: cents(raw.goalCents ?? 0), ...("defaultOwnerId" in raw ? { default_owner_id: raw.defaultOwnerId ? id(raw.defaultOwnerId, "o responsável") : null } : {}) }).eq("id", 1));
  }
}

/** Abre o próximo negócio automático na troca de funil ou recomeço de ciclo. */
async function openNextDeal(source: CrmDeal, target: CrmStage, memberId: string, stamp: string, values: { service?: string | null; monthCents?: number; onceCents?: number; months?: number | null; channel?: string; note: string; extra?: Row }): Promise<string> {
  const existing = unwrap(await db().from("crm_deals").select("id").eq("contact_id", source.contactId).eq("funnel", target.funnel).eq("status", "aberto").limit(1)) as { id: string }[];
  if (existing.length) return existing[0].id;
  const created = unwrap(await db().from("crm_deals").insert({
    contact_id: source.contactId,
    funnel: target.funnel,
    stage_id: target.id,
    furthest: target.position,
    status: "aberto",
    service: values.service !== undefined ? values.service : source.service,
    month_cents: values.monthCents !== undefined ? values.monthCents : source.monthCents,
    once_cents: values.onceCents !== undefined ? values.onceCents : source.onceCents,
    months: values.months !== undefined ? values.months : source.months,
    channel: values.channel ?? source.channel,
    paid: values.channel ? false : source.paid,
    origin: values.channel ? {} : source.origin,
    project_id: source.projectId,
    owner_id: source.ownerId ?? memberId,
    created_by: memberId,
    seen_at: stamp,
    stage_since: stamp,
    touched_at: stamp,
  }).select("id").single()) as { id: string };
  if (source.tagIds.length) {
    unwrap(await db().from("crm_deal_tags").upsert(source.tagIds.map((tag_id) => ({ deal_id: created.id, tag_id })), { ignoreDuplicates: true }));
  }
  await log(created.id, "entrou", memberId, values.note, { funnel: target.funnel, fromDealId: source.id, ...values.extra });
  return created.id;
}

/** Desfaz a ida automática para o outro funil. Se lá já aconteceu alguma coisa,
 * não apaga nada: avisa onde a pessoa está. */
async function undoNextDeal(source: CrmDeal) {
  const open = unwrap(await db().from("crm_deals").select("id, funnel").eq("contact_id", source.contactId).eq("status", "aberto").neq("id", source.id)) as { id: string; funnel: string }[];
  for (const other of open) {
    const events = unwrap(await db().from("crm_events").select("kind, data").eq("deal_id", other.id).limit(2)) as { kind: string; data: Row | null }[];
    const steps = unwrap(await db().from("crm_activities").select("id").eq("deal_id", other.id).limit(1)) as Row[];
    if (events.length !== 1 || events[0].data?.fromDealId !== source.id || steps.length) fail(`Esta pessoa já está em aberto na ${funnelLabel(funnelOf(other.funnel))}. Continue por lá.`);
  }
  for (const other of open) unwrap(await db().from("crm_deals").delete().eq("id", other.id));
}

function activityValues(raw: Row): Row {
  return {
    kind: ACTIVITIES.some((item) => item.id === raw.kind) ? raw.kind : fail("Escolha o tipo."), title: text(raw.title, 160) ?? fail("Escreva o que precisa ser feito."),
    due_on: day(raw.dueOn), due_time: raw.dueTime ? (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw.dueTime)) ? raw.dueTime : fail("Confira o horário.")) : null,
  };
}

/** Tudo o que muda o CRM passa por aqui. Devolve o que a tela precisa saber. */
export async function mutateCrm(body: Row, memberId: string, /** Colunas que o servidor calculou, nunca o que veio da tela. */ extra: Row = {}): Promise<Row> {
  const stamp = now();
  switch (body.action) {
    case "criar": return createLead({ ...body, imported: undefined }, memberId);
    case "importar": return importLeads(body, memberId);
    case "lote": {
      // O mesmo pedido para vários leads. Só o que faz sentido em conjunto.
      const each = (body.each ?? {}) as Row;
      const ids = [...new Set((Array.isArray(body.dealIds) ? body.dealIds : []).map((item) => id(item)))];
      if (!["mover", "responsavel", "etiquetar", "perder", "apagar"].includes(String(each.action))) fail("Pedido desconhecido.");
      if (!ids.length || ids.length > 200) fail("Escolha de 1 a 200 leads.");
      // Venda feita não vira perda no meio de uma seleção: para isso, uma por uma.
      const open = each.action === "perder" ? new Set((unwrap(await db().from("crm_deals").select("id").eq("status", "aberto").in("id", ids)) as { id: string }[]).map((row) => row.id)) : null;
      const chosen = open ? ids.filter((dealId) => open.has(dealId)) : ids;
      let skipped = ids.length - chosen.length;
      for (const dealId of chosen) await mutateCrm({ ...each, dealId }, memberId).catch((error) => { if (!(error instanceof CrmInputError)) throw error; skipped++; });
      return { skipped };
    }
    case "responsavel": {
      const owner = body.ownerId ? id(body.ownerId, "o responsável") : null;
      const dealId = id(body.dealId);
      const rows = unwrap(await db().from("crm_deals").update({ owner_id: owner, updated_at: stamp }).eq("id", dealId).select("id")) as Row[];
      if (!rows.length) fail("Este lead não existe mais. Recarregue a página.");
      await log(dealId, "responsavel", memberId, "", { ownerId: owner });
      return {};
    }
    case "ligacao": {
      const dealId = id(body.dealId);
      const result = ["atendeu", "nao", "depois"].includes(String(body.result)) ? String(body.result) : fail("Escolha como foi a ligação.");
      await touch(dealId, { seen_at: stamp });
      await log(dealId, "ligacao", memberId, text(body.note, 4000) ?? "", { result });
      return {};
    }
    case "visto": {
      unwrap(await db().from("crm_deals").update({ seen_at: stamp }).eq("id", id(body.dealId)).is("seen_at", null));
      return {};
    }
    case "mover": {
      const [deal, stages] = [await readDeal(id(body.dealId)), await readStages()];
      const to = stages.find((stage) => stage.id === body.stageId) ?? fail("Esta etapa não existe mais. Recarregue a página.");
      if (deal.status !== "aberto") fail("Reabra o lead antes de mudar a etapa.");
      if (deal.stageId === to.id) return {};
      // Trocar de funil é vender ou perder: arrastar pularia a venda e os resultados.
      if (deal.funnel !== to.funnel) fail(deal.funnel === "aquisicao" ? "Para ir para a Recorrência, marque como vendido." : "Para voltar para a Aquisição, marque que perdeu o cliente.");
      await touch(deal.id, { stage_id: to.id, stage_since: stamp, furthest: Math.max(deal.furthest, to.position), seen_at: deal.seenAt ?? stamp });
      await log(deal.id, "etapa", memberId, to.name, { from: stages.find((stage) => stage.id === deal.stageId)?.name });
      return {};
    }
    case "ganhar": {
      const [deal, stages] = [await readDeal(id(body.dealId)), await readStages()];
      const [month, once] = [cents(body.monthCents ?? 0), cents(body.onceCents ?? 0)];
      if (!month && !once) fail("Informe o valor que foi fechado.");
      const closed = day(body.closedOn);
      if (closed > todayIso()) fail("A data da venda não pode ser depois de hoje.");
      const service = text(body.service, 80);
      const contractMonths = months(body.months);
      const recompra = deal.funnel === "recorrencia";
      await touch(deal.id, { status: "ganho", month_cents: month, once_cents: once, months: contractMonths, service, closed_at: closed === todayIso() ? stamp : `${closed}T15:00:00.000Z`, lost_reason: null, lost_note: null, lost_auto: false, seen_at: deal.seenAt ?? stamp });
      await log(deal.id, "ganhou", memberId, recompra ? "Recompra / nova venda" : "", { month, once, months: contractMonths, funnel: deal.funnel, ...(recompra ? { recompra: true } : {}) });
      // Tanto na 1ª venda (Aquisição) quanto numa recompra (Recorrência), o
      // cliente passa/volta automaticamente para Pós-venda na Recorrência.
      const posVenda = stagesOf(stages, "recorrencia")[0];
      const nextDealId = posVenda
        ? await openNextDeal(deal, posVenda, memberId, stamp, {
            // O avulso já foi pago: não entra na previsão do próximo ciclo.
            service, monthCents: month, onceCents: 0, months: contractMonths,
            note: recompra ? "Voltou para Pós-venda após nova venda" : "Passou para Recorrência após venda fechada",
            extra: { recompra },
          })
        : null;
      return { ...(nextDealId ? { nextDealId, nextFunnel: "recorrencia", nextStageName: posVenda?.name } : {}) };
    }
    case "perder": {
      const [deal, stages] = [await readDeal(id(body.dealId)), await readStages()];
      const reason = text(body.reason, 60) ?? fail("Escolha o motivo.");
      const note = text(body.note, 600);
      await touch(deal.id, { status: "perdido", lost_reason: reason, lost_note: note, lost_auto: false, closed_at: stamp, seen_at: stamp });
      await log(deal.id, "perdeu", memberId, reason, { funnel: deal.funnel, ...(note ? { note } : {}) });
      // Perda na Recorrência (saída de cliente): volta automaticamente para a
      // etapa de Reativação no funil de Aquisição.
      if (deal.funnel === "recorrencia") {
        const reactivate = reactivationStage(stages);
        const nextDealId = reactivate
          ? await openNextDeal(deal, reactivate, memberId, stamp, {
              channel: "reativacao", note: `Saiu da Recorrência (${reason}) · em Reativação`,
              extra: { reativacao: true, reason },
            })
          : null;
        return { ...(nextDealId ? { nextDealId, nextFunnel: "aquisicao", nextStageName: reactivate?.name } : {}) };
      }
      return {};
    }
    case "reabrir": {
      const dealId = id(body.dealId);
      const deal = await readDeal(dealId);
      if (deal.status === "aberto") return {};
      await undoNextDeal(deal);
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
    case "etiquetar": {
      const link = { deal_id: id(body.dealId), tag_id: id(body.tagId, "a etiqueta") };
      if (body.on === false) unwrap(await db().from("crm_deal_tags").delete().match(link));
      else unwrap(await db().from("crm_deal_tags").upsert(link, { ignoreDuplicates: true }));
      return {};
    }
    case "salvarEtiqueta": {
      const name = text(body.name, 30) ?? fail("Escreva o nome da etiqueta.");
      const values = { name, color: isColor(body.color) ? body.color : "violet", icon: isTagIcon(body.icon) ? body.icon : "etiqueta" };
      const result = body.tagId ? await db().from("crm_tags").update(values).eq("id", id(body.tagId, "a etiqueta")).select("id").single() : await db().from("crm_tags").insert(values).select("id").single();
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
    case "editarNota": {
      unwrap(await db().from("crm_events").update({ text: text(body.text, 4000) ?? fail("Escreva a anotação.") }).eq("id", id(body.eventId, "a anotação")).eq("kind", "nota"));
      return {};
    }
    case "apagarNota": {
      unwrap(await db().from("crm_events").delete().eq("id", id(body.eventId, "a anotação")).eq("kind", "nota"));
      return {};
    }
    case "atividade": {
      const values = { ...activityValues(body), ...extra };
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
    case "resposta": {
      const values = { title: text(body.title, 40) ?? fail("Dê um nome para a resposta."), text: text(body.text, 4000) ?? fail("Escreva a resposta.") };
      if (body.replyId) unwrap(await db().from("crm_replies").update(values).eq("id", id(body.replyId, "a resposta")));
      else unwrap(await db().from("crm_replies").insert(values));
      return {};
    }
    case "apagarResposta": {
      unwrap(await db().from("crm_replies").delete().eq("id", id(body.replyId, "a resposta")));
      return {};
    }
    case "funil": {
      await saveFunnel(body);
      return {};
    }
    case "projeto": {
      const deal = await readDeal(id(body.dealId));
      if (deal.status !== "ganho" && deal.funnel !== "recorrencia") fail("Marque a venda como ganha antes de criar o projeto.");
      if (deal.projectId) return { projectId: deal.projectId };
      const { contact } = deal;
      const project = await createProject({ name: contactTitle(contact), client: contact.name, clientCity: [contact.city, contact.uf].filter(Boolean).join("/"), clientInstagram: contact.instagram ?? undefined, setupStep: "dados" });
      await touch(deal.id, { project_id: project.id });
      unwrap(await db().from("crm_deals").update({ project_id: project.id }).eq("contact_id", deal.contactId).is("project_id", null));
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

const CHAT = "id, phone, name, contact_id, last_at, last_text, last_mine, unread, archived, pinned, ad, photo_at, is_group, jid";
export async function listChats(): Promise<{ chats: CrmChat[]; replies: CrmReply[] }> {
  const [chats, replies, waiting, clients] = await Promise.all([
    db().from("crm_chats").select(CHAT).order("last_at", { ascending: false, nullsFirst: false }).limit(1000),
    db().from("crm_replies").select("id, title, text").order("title"),
    db().from("crm_scheduled").select("chat_id").eq("state", "agendada").limit(1000),
    db().from("project_communication").select("whatsapp_group_id, project:projects(id, name)").not("whatsapp_group_id", "is", null),
  ]);
  const scheduled = new Map<string, number>();
  for (const { chat_id } of unwrap(waiting) as { chat_id: string }[]) scheduled.set(chat_id, (scheduled.get(chat_id) ?? 0) + 1);
  // O grupo de cada cliente é o mesmo que recebe os avisos de aprovação.
  const clientOf = new Map((unwrap(clients) as unknown as { whatsapp_group_id: string; project: { id: string; name: string } | null }[]).map((row) => [row.whatsapp_group_id, row.project]));
  const read = list<CrmChat & { jid?: string }>(chats);
  // Grupo que apareceu por uma mensagem ainda não tem nome: ele chega na próxima leitura.
  if (read.some((chat) => chat.isGroup && !chat.name)) void syncGroups().catch((error) => console.warn("[crm] nomes dos grupos:", error));
  return { chats: read.map(({ jid, ...chat }) => ({ ...chat, scheduled: scheduled.get(chat.id) ?? 0, ...(chat.isGroup ? { client: clientOf.get(jid!) ?? null } : {}) })), replies: list<CrmReply>(replies) };
}

let groupsAt = 0;
/** Traz a lista de grupos do número, com o nome atual de cada um. Quem saiu do
 * grupo continua vendo a conversa que já estava guardada. */
export async function syncGroups(): Promise<{ groups: number }> {
  if (!whatsappLinked() || Date.now() - groupsAt < 60_000) return { groups: 0 };
  groupsAt = Date.now();
  try {
    const groups = (await listWhatsappGroups()).filter((group) => isGroupJid(group.id));
    if (groups.length) unwrap(await db().from("crm_chats").upsert(groups.map((group) => ({ jid: group.id, is_group: true, name: group.name === group.id ? null : group.name.slice(0, 200) })), { onConflict: "jid" }));
    return { groups: groups.length };
  } catch (error) {
    groupsAt = 0;
    throw error;
  }
}

const MESSAGE = "id, wa_id, mine, kind, text, media, member_id, sent_at, quoted, reactions, receipt, edited, author_jid, author_name, author_phone";
/** O conteúdo de quoted e reactions vai como está: a troca de nomes é só na linha. */
export async function loadMessages(chatId: string, { before, search, files }: { before?: string; search?: string; files?: boolean } = {}): Promise<{ messages: CrmMessage[]; more: boolean; scheduled: CrmScheduled[] }> {
  let query = db().from("crm_messages").select(MESSAGE).eq("chat_id", id(chatId, "a conversa")).order("sent_at", { ascending: false }).order("id").limit(81);
  if (before && Number.isFinite(Date.parse(before))) query = query.lt("sent_at", before);
  // % e _ são coringas do banco: aqui valem como letra.
  if (search) query = query.ilike("text", `%${search.slice(0, 100).replace(/[\\%_]/g, "\\$&")}%`);
  if (files) query = query.in("kind", ["imagem", "video", "documento"]);
  const waiting = before || search || files ? null : db().from("crm_scheduled").select(SCHEDULED).eq("chat_id", chatId).in("state", ["agendada", "enviando", "falhou"]).order("send_at");
  const [rows, scheduled] = await Promise.all([query, waiting]);
  const read = list<CrmMessage & { media: { source?: unknown } | null }>(rows);
  // A chave do arquivo não sai do servidor.
  for (const message of read) if (message.media) delete message.media.source;
  return { messages: read.slice(0, 80).reverse(), more: read.length > 80, scheduled: scheduled ? list<CrmScheduled>(scheduled) : [] };
}

type ChatRow = { id: string; jid: string; phone: string | null; contact_id: string | null; is_group: boolean; unread: number };
const readChat = async (chatId: unknown) => (unwrap(await db().from("crm_chats").select("id, jid, phone, contact_id, is_group, unread").eq("id", id(chatId, "a conversa")).maybeSingle()) as ChatRow | null) ?? fail("Esta conversa não existe mais.");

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

async function storeMessage(input: MessageInput): Promise<{ chat_id: string; added: boolean; id: string | null }> {
  return unwrap(await db().rpc("crm_receive_message", { p: input })) as { chat_id: string; added: boolean; id: string | null };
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
  // Negócio aberto, em qualquer funil: a primeira origem fica, e o clique novo
  // entra no histórico. Quem não tem nada em aberto abre outro negócio, e quem
  // já foi cliente entra direto em Reativação.
  let dealId = deals.find((deal) => deal.status === "aberto")?.id;
  const again = Boolean(dealId);
  if (!dealId) {
    const stages = await readStages();
    const stage = (deals.some((deal) => deal.status === "ganho") ? reactivationStage(stages) : stagesOf(stages, "aquisicao")[0]) ?? stages[0];
    dealId = (unwrap(await db().from("crm_deals").insert({ contact_id: contactId, funnel: "aquisicao", stage_id: stage.id, furthest: stage.position, channel: "meta_ads", paid: true, origin: adOrigin(ad) }).select("id").single()) as { id: string }).id;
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
  if (change.change === "recibo") {
    // Lida não volta a ser só entregue: os avisos chegam fora de ordem.
    let query = db().from("crm_messages").update({ receipt: change.receipt }).in("wa_id", change.wa_ids).eq("mine", true);
    if (change.receipt === "entregue") query = query.is("receipt", null);
    unwrap(await query);
    return;
  }
  if (change.change === "reagir") return setReaction(change.wa_id, change.mine ? "me" : change.author ?? "them", change.emoji);
  const patch = change.change === "apagar" ? { kind: "apagada", text: "", media: null, file_path: null } : { text: change.text, edited: true };
  const old = unwrap(await db().from("crm_messages").select("file_path").eq("wa_id", change.wa_id).maybeSingle()) as { file_path: string | null } | null;
  const rows = unwrap(await db().from("crm_messages").update(patch).eq("wa_id", change.wa_id).select("chat_id, sent_at")) as { chat_id: string; sent_at: string }[];
  if (change.change === "apagar" && old?.file_path) await db().storage.from(BUCKET).remove([old.file_path]);
  // A lista mostra a última mensagem: ela muda junto.
  if (rows.length) unwrap(await db().from("crm_chats").update({ last_text: change.change === "apagar" ? KIND_LABEL.apagada : previewOf("texto", change.text) }).eq("id", rows[0].chat_id).eq("last_at", rows[0].sent_at));
}
async function setReaction(waId: string, who: string, emoji: string) {
  const row = unwrap(await db().from("crm_messages").select("reactions").eq("wa_id", waId).maybeSingle()) as { reactions: Record<string, string> } | null;
  if (!row) return;
  const rest = Object.fromEntries(Object.entries(row.reactions).filter(([key]) => key !== who));
  unwrap(await db().from("crm_messages").update({ reactions: emoji ? { ...rest, [who]: emoji } : rest }).eq("wa_id", waId));
}

const ownId = () => "3EB0" + randomBytes(9).toString("hex").toUpperCase();
type Target = Pick<ChatRow, "id" | "jid" | "phone" | "contact_id" | "is_group">;
const numberOf = (chat: Target) => chat.phone ?? chat.jid;
const identity = (chat: Target) => ({ jid: chat.jid, ...(chat.is_group ? { group: true } : {}), ...(chat.phone ? { phone: chat.phone, phone_key: phoneKey(chat.phone) } : {}) });
const needLink = () => { if (!whatsappLinked()) fail("O WhatsApp não está ligado neste servidor."); };
const readOwn = async (chat: Target, messageId: unknown) => (unwrap(await db().from("crm_messages").select("id, wa_id, mine, kind, text, sent_at, author_jid").eq("id", id(messageId, "a mensagem")).eq("chat_id", chat.id).maybeSingle()) as { id: string; wa_id: string; mine: boolean; kind: MessageKind; text: string; sent_at: string; author_jid: string | null } | null) ?? fail("Esta mensagem não existe mais.");

let ownNumber: string | null = null;
/** A mensagem que está sendo respondida, para o WhatsApp e para a nossa tela. */
async function quoteOf(chat: Target, messageId: unknown): Promise<{ direct: DirectQuote; quoted: Quoted } | null> {
  if (!messageId) return null;
  const row = await readOwn(chat, messageId);
  if (row.kind === "nota" || row.kind === "apagada") fail("Esta mensagem não pode ser respondida.");
  if (row.mine) ownNumber ??= (await whatsappState()).number;
  return { direct: { messageId: row.wa_id, participant: row.mine ? `${ownNumber}@s.whatsapp.net` : row.author_jid ?? chat.jid, fromMe: row.mine }, quoted: { wa_id: row.wa_id, kind: row.kind, text: row.text.slice(0, 300), ...(row.author_jid ? { author: row.author_jid } : {}) } };
}
async function sendText(chat: Target, message: string, memberId: string | null, replyTo?: unknown): Promise<void> {
  const quote = await quoteOf(chat, replyTo);
  const wa_id = await sendDirectText(numberOf(chat), message, { id: ownId(), quoted: quote?.direct });
  await storeMessage({ ...identity(chat), wa_id, mine: true, kind: "texto", text: message, preview: previewOf("texto", message), sent_at: now(), member_id: memberId ?? undefined, quoted: quote?.quoted });
  await seen(chat);
}
/** Quem respondeu já viu o lead. */
const seen = async (chat: Target) => { if (chat.contact_id) unwrap(await db().from("crm_deals").update({ seen_at: now() }).eq("contact_id", chat.contact_id).eq("status", "aberto").is("seen_at", null)); };

const BUCKET = "crm-midia";
const MAX_FILE = 25 * 1024 * 1024;
// Grupo manda muito vídeo: o pesado só é guardado se alguém abrir, em até 72 horas.
const KEEP_GROUP = 5 * 1024 * 1024;
const SENDS: [RegExp, "image" | "video" | "audio", MessageKind, number][] = [[/^image\/(jpeg|png)$/, "image", "imagem", 16], [/^video\/(mp4|3gpp)$/, "video", "video", 16], [/^audio\/[\w.+-]+$/, "audio", "audio", 16]];
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "application/pdf": "pdf" };
const pathFor = (chatId: string, mime: string, name = "") => `${chatId}/${randomUUID()}.${EXTENSIONS[mime] ?? (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase() || "bin")}`;
async function keep(path: string, bytes: Buffer, mime: string): Promise<void> {
  const { error } = await db().storage.from(BUCKET).upload(path, bytes, { contentType: mime });
  if (error) throw new Error(`Não foi possível guardar o arquivo: ${error.message}`);
}

/** Manda foto, vídeo, áudio ou documento. `voice` é o que foi gravado aqui. */
export async function sendFile(chatId: string, file: File, options: { caption?: string; replyTo?: string; seconds?: number; voice?: boolean }, memberId: string): Promise<Row> {
  const chat = await readChat(chatId);
  needLink();
  if (!file.size) fail("O arquivo está vazio.");
  if (file.size > MAX_FILE) fail("O arquivo passa de 25 MB. Mande um link.");
  const mime = file.type.split(";")[0].toLowerCase() || "application/octet-stream";
  const known = SENDS.find(([type, , , max]) => type.test(mime) && file.size <= max * 1024 * 1024);
  const [type, kind] = known ? [known[1], known[2]] : (["document", "documento"] as const);
  const name = file.name.replace(/[\\/\u0000-\u001f]/g, " ").trim().slice(0, 200) || "arquivo";
  const caption = type === "audio" ? undefined : text(options.caption, 1000) ?? undefined;
  const quote = await quoteOf(chat, options.replyTo);
  const path = pathFor(chat.id, mime, name);
  await keep(path, Buffer.from(await file.arrayBuffer()), mime);
  try {
    // O serviço busca o arquivo por este endereço, que vence em dez minutos.
    const { data, error } = await db().storage.from(BUCKET).createSignedUrl(path, 600);
    if (error || !data) throw new Error("Não foi possível preparar o arquivo.");
    const wa_id = await sendDirectMedia(numberOf(chat), { type, url: data.signedUrl, caption, filename: type === "document" ? name : undefined }, { id: ownId(), quoted: quote?.direct });
    const seconds = Number.isFinite(options.seconds) && options.seconds! > 0 ? Math.round(options.seconds!) : undefined;
    await storeMessage({ ...identity(chat), wa_id, mine: true, kind, text: caption ?? "", preview: previewOf(kind, caption ?? ""), media: { mime, size: file.size, ...(type === "document" ? { name } : {}), ...(seconds ? { seconds } : {}), ...(options.voice ? { voice: true } : {}) }, sent_at: now(), member_id: memberId, quoted: quote?.quoted, file_path: path });
  } catch (error) {
    await db().storage.from(BUCKET).remove([path]);
    throw error;
  }
  await seen(chat);
  return {};
}

const scheduleTime = (value: unknown): string => {
  const at = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(at)) return fail("Confira o dia e a hora.");
  if (at < Date.now() + 30_000) return fail("Escolha um horário que ainda não passou.");
  return at > Date.now() + 366 * 86_400_000 ? fail("Agende para no máximo um ano.") : new Date(at).toISOString();
};

export async function mutateChat(chatId: string, body: Row, memberId: string): Promise<Row> {
  const chat = await readChat(chatId);
  switch (body.action) {
    case "enviar": {
      const message = text(body.text, 4000) ?? fail("Escreva a mensagem.");
      needLink();
      await sendText(chat, message, memberId, body.replyTo);
      return {};
    }
    // Só a equipe vê. Não encosta no serviço nem na última mensagem da lista.
    case "nota": {
      unwrap(await db().from("crm_messages").insert({ chat_id: chat.id, wa_id: `nota-${randomUUID()}`, mine: true, kind: "nota", text: text(body.text, 4000) ?? fail("Escreva a nota."), member_id: memberId, sent_at: now() }));
      return {};
    }
    case "apagarNota": {
      unwrap(await db().from("crm_messages").delete().eq("id", id(body.messageId, "a nota")).eq("chat_id", chat.id).eq("kind", "nota"));
      return {};
    }
    case "reagir": {
      const row = await readOwn(chat, body.messageId);
      const emoji = text(body.emoji, 16) ?? "";
      needLink();
      await reactTo(numberOf(chat), row.wa_id, row.mine, emoji, chat.is_group && !row.mine ? row.author_jid ?? undefined : undefined);
      await setReaction(row.wa_id, "me", emoji);
      return {};
    }
    case "editar": {
      const row = await readOwn(chat, body.messageId);
      const message = text(body.text, 4000) ?? fail("Escreva a mensagem.");
      if (!row.mine || row.kind !== "texto") fail("Só dá para corrigir texto enviado por você.");
      if (Date.now() - Date.parse(row.sent_at) > 15 * 60_000) fail("O WhatsApp só deixa corrigir até 15 minutos depois do envio.");
      needLink();
      await editSent(numberOf(chat), row.wa_id, message);
      await changeMessage({ change: "editar", wa_id: row.wa_id, text: message });
      return {};
    }
    case "apagar": {
      const row = await readOwn(chat, body.messageId);
      if (!row.mine) fail("Só dá para apagar o que foi enviado por você.");
      needLink();
      await deleteSent(numberOf(chat), row.wa_id);
      await changeMessage({ change: "apagar", wa_id: row.wa_id, text: "" });
      return {};
    }
    case "agendar": {
      const values = { text: text(body.text, 4000) ?? fail("Escreva a mensagem."), send_at: scheduleTime(body.sendAt), unless_reply: body.unlessReply !== false, state: "agendada", problem: null, updated_at: now() };
      if (body.scheduledId) {
        const rows = unwrap(await db().from("crm_scheduled").update(values).eq("id", id(body.scheduledId, "a mensagem")).eq("chat_id", chat.id).in("state", ["agendada", "falhou"]).select("id")) as Row[];
        if (!rows.length) fail("Esta mensagem já saiu.");
      } else unwrap(await db().from("crm_scheduled").insert({ ...values, chat_id: chat.id, member_id: memberId }));
      return {};
    }
    case "cancelarAgendada": {
      const rows = unwrap(await db().from("crm_scheduled").update({ state: "cancelada", updated_at: now() }).eq("id", id(body.scheduledId, "a mensagem")).eq("chat_id", chat.id).in("state", ["agendada", "falhou"]).select("id")) as Row[];
      if (!rows.length) fail("Esta mensagem já saiu.");
      return {};
    }
    case "lida": {
      if (!chat.unread) return {};
      const last = unwrap(await db().from("crm_messages").select("wa_id, author_jid").eq("chat_id", chat.id).eq("mine", false).order("sent_at", { ascending: false }).limit(Math.min(chat.unread, 30))) as { wa_id: string; author_jid: string | null }[];
      unwrap(await db().from("crm_chats").update({ unread: 0 }).eq("id", chat.id));
      // No celular ela também fica lida. Se o serviço recusar, aqui já está.
      // No grupo o aviso vai por autor.
      const byAuthor = new Map<string | undefined, string[]>();
      for (const row of last) { const author = chat.is_group ? row.author_jid ?? undefined : undefined; byAuthor.set(author, [...(byAuthor.get(author) ?? []), row.wa_id]); }
      if (whatsappLinked()) await Promise.all([...byAuthor].map(([author, ids]) => markChatRead(numberOf(chat), ids, author))).catch((error) => console.warn("[crm] marcar como lida:", error));
      return {};
    }
    case "naoLida": {
      unwrap(await db().from("crm_chats").update({ unread: 1 }).eq("id", chat.id).eq("unread", 0));
      return {};
    }
    case "fixar": {
      if (chat.is_group) fail("Só dá para fixar conversa de pessoa.");
      unwrap(await db().from("crm_chats").update({ pinned: body.pinned !== false }).eq("id", chat.id));
      return {};
    }
    case "arquivar": {
      unwrap(await db().from("crm_chats").update({ archived: body.archived !== false, unread: 0 }).eq("id", chat.id));
      return {};
    }
    case "historico": {
      const messages = historyMessages(await chatHistory(numberOf(chat), 90)).map((item) => readMessage(item, true));
      let added = 0;
      for (const message of messages) if (message && !("change" in message) && (await storeMessage({ ...message, ...identity(chat) })).added) added++;
      return { added };
    }
    default: return fail("Pedido desconhecido.");
  }
}

// ---------- O que saiu na hora marcada ----------

const LATE_MS = 6 * 3_600_000;
/** Manda o que venceu. Cada mensagem é tomada antes de sair: dois servidores no
 * ar ao mesmo tempo, na troca de versão, não mandam a mesma duas vezes. */
export async function sendDue(): Promise<void> {
  if (!whatsappLinked()) return;
  const end = (row: string, state: string, problem: string | null = null) => db().from("crm_scheduled").update({ state, problem, updated_at: now() }).eq("id", row).eq("state", "enviando").then(unwrap);
  // Caiu no meio do envio: não dá para saber se saiu, então não repete sozinha.
  unwrap(await db().from("crm_scheduled").update({ state: "falhou", problem: "O envio foi interrompido. Confira no celular se ela saiu.", updated_at: now() }).eq("state", "enviando").lt("updated_at", new Date(Date.now() - 300_000).toISOString()));
  const due = unwrap(await db().from("crm_scheduled").select("id").eq("state", "agendada").lte("send_at", now()).order("send_at").limit(10)) as { id: string }[];
  for (const { id: rowId } of due) {
    const taken = unwrap(await db().from("crm_scheduled").update({ state: "enviando", updated_at: now() }).eq("id", rowId).eq("state", "agendada").select("text, send_at, member_id, chat:crm_chats(id, jid, phone, contact_id, is_group)")) as unknown as { text: string; send_at: string; member_id: string | null; chat: Target }[];
    if (!taken.length) continue;
    const [row] = taken;
    if (Date.now() - Date.parse(row.send_at) > LATE_MS) { await end(rowId, "falhou", "O sistema estava fora do ar na hora marcada."); continue; }
    try {
      await sendText(row.chat, row.text, row.member_id);
      await end(rowId, "enviada");
    } catch (error) {
      console.error("[crm] mensagem agendada:", error);
      await end(rowId, "falhou", "O WhatsApp não aceitou o envio.");
    }
  }
}
let ticking = false;
export function scheduleCrmMessages(): void {
  setInterval(() => {
    if (ticking) return;
    ticking = true;
    sendDue().catch((error) => console.error("[crm] agendadas:", error)).finally(() => { ticking = false; });
  }, 20_000).unref();
}

// ---------- Arquivos ----------

type FileRow = { id: string; chat_id: string; wa_id: string; file_path: string | null; media: { mime?: string; name?: string; size?: number; source?: MediaSource } | null; chat: { jid: string } };
/** O arquivo de uma mensagem: o que está guardado aqui ou, na primeira vez, o do
 * serviço, que some em até 72 horas. */
export async function loadMedia(messageId: string): Promise<{ mime: string; bytes: Buffer; name?: string } | null> {
  const row = unwrap(await db().from("crm_messages").select("id, chat_id, wa_id, file_path, media, chat:crm_chats(jid)").eq("id", id(messageId, "o arquivo")).maybeSingle()) as unknown as FileRow | null;
  if (!row) return null;
  const mime = row.media?.mime?.split(";")[0];
  if (row.file_path) {
    const { data, error } = await db().storage.from(BUCKET).download(row.file_path);
    if (error || !data) return null;
    return { mime: mime || data.type, bytes: Buffer.from(await data.arrayBuffer()), name: row.media?.name };
  }
  if (row.wa_id.startsWith("nota-")) return null;
  const source = row.media?.source;
  const file = (await messageMedia(row.chat.jid, row.wa_id).catch((error) => { if (!source) throw error; return null; })) ?? (source ? await sourceMedia(source) : null);
  if (!file) return null;
  const found = { bytes: file.bytes, mime: mime || file.mime, name: row.media?.name };
  if (file.bytes.length <= MAX_FILE) {
    const path = pathFor(row.chat_id, found.mime, found.name);
    // Guardar é um favor para a próxima vez: se falhar, o arquivo abre igual.
    await keep(path, file.bytes, found.mime).then(async () => {
      const saved = unwrap(await db().from("crm_messages").update({ file_path: path }).eq("id", row.id).is("file_path", null).neq("kind", "apagada").select("id")) as Row[];
      if (!saved.length) await db().storage.from(BUCKET).remove([path]);
    }).catch((error) => console.warn("[crm] guardar arquivo:", error));
  }
  return found;
}
// Um de cada vez, para uma enxurrada de fotos não travar o servidor.
let fileQueue: Promise<unknown> = Promise.resolve();
const keepLater = (messageId: string) => { fileQueue = fileQueue.then(() => loadMedia(messageId)).catch((error) => console.warn("[crm] arquivo da mensagem:", error)); };

const PHOTO_MS = 7 * 86_400_000;
let photoQueue: Promise<unknown> = Promise.resolve();
let photosWaiting = 0;
/** A foto do contato. Nulo = não tem, não mostra, ou ainda não dá para saber. */
export async function chatPhoto(chatId: string): Promise<{ mime: string; bytes: Buffer } | "depois" | null> {
  const read = async () => unwrap(await db().from("crm_chats").select("id, jid, phone, photo_path, photo_at").eq("id", id(chatId, "a conversa")).maybeSingle()) as { id: string; jid: string; phone: string | null; photo_path: string | null; photo_at: string | null } | null;
  const chat = await read();
  if (!chat) return null;
  const stored = async (path: string | null) => {
    const file = path ? (await db().storage.from(BUCKET).download(path)).data : null;
    return file ? { mime: file.type || "image/jpeg", bytes: Buffer.from(await file.arrayBuffer()) } : null;
  };
  if (chat.photo_at && Date.now() - Date.parse(chat.photo_at) < PHOTO_MS) return stored(chat.photo_path);
  if (!whatsappLinked() || photosWaiting >= 12) return (await stored(chat.photo_path)) ?? "depois";
  photosWaiting++;
  const next = photoQueue.then(async () => {
    const photo = await profilePhoto(chat.phone ?? chat.jid).catch(() => null);
    const path = photo ? `fotos/${chat.id}` : null;
    if (photo) {
      const { error } = await db().storage.from(BUCKET).upload(path!, photo.bytes, { contentType: photo.mime, upsert: true });
      if (error) throw new Error(error.message);
    }
    unwrap(await db().from("crm_chats").update({ photo_at: now(), photo_path: path ?? chat.photo_path }).eq("id", chat.id));
    return photo ?? (await stored(chat.photo_path));
  }).finally(() => { photosWaiting--; });
  photoQueue = next.catch(() => undefined);
  return next;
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
    if (event.event !== "Message" && event.event !== "SendMessage" && event.event !== "Receipt") return;
    const flags = Object.fromEntries(["isStatus", "isReaction", "pollVote"].filter((key) => event[key]).map((key) => [key, event[key]]));
    message = event.event === "Receipt" ? readReceipt(event.state, event.data) : readMessage({ ...(event.data as Row), ...flags });
  }
  if (!message) return;
  if ("change" in message) await changeMessage(message);
  else {
    const { chat_id, id: added } = await storeMessage(message);
    if (added && ["imagem", "video", "audio", "documento", "figurinha"].includes(message.kind) && (message.media?.size ?? 0) <= (message.group ? KEEP_GROUP : MAX_FILE)) keepLater(added);
    if (message.ad && !message.mine) await queueAdLead(chat_id, message.ad, message.wa_id);
  }
  unwrap(await db().from("crm_settings").update({ hook_last_at: now() }).eq("id", 1));
}
