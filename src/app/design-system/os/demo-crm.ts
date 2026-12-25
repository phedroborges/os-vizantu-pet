// O CRM da prévia, inteiro no navegador. Pessoas, negócios e números de telefone
// são inventados: nenhum existe e nada é enviado.
import { isoDateInSaoPaulo, todayIso } from "@/lib/dates";
import { daysAdd } from "@/lib/finance/calculations";
import { previewOf } from "@/lib/crm/message";
import { channelInfo } from "@/lib/crm/origin";
import { normalizePhone } from "@/lib/crm/phone";
import type { CrmActivity, CrmChat, CrmContact, CrmData, CrmDeal, CrmDetail, CrmEvent, CrmForm, CrmMessage, MessageKind, WhatsappLink } from "@/lib/crm/types";
import type { SendRequest } from "@/lib/send-request";
import { readDemo, writeDemo } from "./demo-store";

type State = { data: CrmData; forms: Record<string, CrmForm[]>; events: Record<string, CrmEvent[]>; chats: CrmChat[]; messages: Record<string, CrmMessage[]>; receiving: boolean };
const KEY = "demo-crm-2-" + todayIso();
let serial = 0;
const uid = () => `demo-${Date.now().toString(36)}-${++serial}`;
const past = (days: number, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000).toISOString();

const STAGES = [["Novo lead", 10, 1], ["Em conversa", 25, 3], ["Reunião marcada", 50, 7], ["Proposta enviada", 70, 4], ["Contrato", 90, 5]] as const;
const TAGS = [["Prioridade", "red"], ["Clínica", "blue"], ["Pediu desconto", "amber"], ["Indicou alguém", "green"]] as const;
const META = (campaign: string, set: string, ad: string) => ({ utm_source: "ig", utm_medium: "paid_social", utm_campaign: campaign, utm_term: set, utm_content: ad });

type Seed = { name: string; business?: string; types?: string[]; city: string; uf: string; stage: number; status?: CrmDeal["status"]; channel: string; origin?: Record<string, string>; month?: number; once?: number; service?: string; days: number; touched?: number; unseen?: boolean; tags?: number[]; step?: [CrmActivity["kind"], string, number, string?]; form?: "completo" | "parcial" | "desistiu"; version?: string; reason?: string; closed?: number; chat?: [boolean, string, number, MessageKind?][]; unread?: number; team?: string; revenue?: string; pains?: string[] };
const SEEDS: Seed[] = [
  { name: "Marina Exemplo", business: "Clínica Pata Azul", types: ["Clínica veterinária"], city: "Mineiros", uf: "GO", stage: 0, channel: "meta_ads", origin: META("Agenda cheia", "Donos de clínica", "Vídeo da recepção"), days: 0.1, unseen: true, form: "completo", version: "completa", team: "6 a 10", revenue: "R$ 50 mil a R$ 100 mil", pains: ["Agenda com buracos", "Depende de indicação"], chat: [[false, "Oi! Preenchi o formulário no site agora.", 0.08]], unread: 1, tags: [1] },
  { name: "Caio Fictício", business: "Hotel Quintal dos Cães", types: ["Hotel", "Creche"], city: "Jataí", uf: "GO", stage: 0, channel: "google_ads", origin: { utm_source: "google", utm_medium: "cpc", utm_campaign: "busca-agencia-pet", utm_term: "agencia para hotel pet" }, days: 0.4, unseen: true, form: "completo", version: "simples" },
  { name: "Rute Modelo", city: "Goiânia", uf: "GO", stage: 0, channel: "meta_ads", origin: META("Agenda cheia", "Donos de pet shop", "Carrossel do caderno"), days: 0.6, unseen: true, form: "parcial", version: "completa" },
  { name: "Téo Amostra", business: "Banho do Téo", types: ["Banho e tosa"], city: "Rio Verde", uf: "GO", stage: 1, channel: "instagram", origin: { utm_source: "instagram", utm_medium: "social", utm_campaign: "institucional", utm_content: "bio" }, days: 6, touched: 5, form: "completo", version: "completa", service: "Performance", month: 1990_00, chat: [[true, "Oi, Téo! Aqui é da Vizantu Pet. Vi que você quer encher a agenda da semana.", 5.3], [false, "Isso, terça e quarta fica quase vazio", 5.2], [false, "", 5.2, "audio"], [true, "Entendi. Posso te ligar amanhã para entender melhor?", 5]] },
  { name: "Lia Simulada", business: "Vet da Praça", types: ["Clínica veterinária"], city: "Anápolis", uf: "GO", stage: 1, channel: "indicacao", days: 3, touched: 0.2, tags: [0, 1], service: "Performance com orgânico", month: 2500_00, step: ["ligacao", "Ligar para entender a operação", 0, "15:30"], chat: [[true, "Lia, consigo te ligar hoje às 15h30?", 0.3], [false, "Consegue sim, te espero", 0.2]], unread: 1 },
  { name: "Otto Exemplo", business: "Ração & Cia do Otto", types: ["Pet shop"], city: "Uberlândia", uf: "MG", stage: 2, channel: "meta_ads", origin: META("Loja que vende todo dia", "Donos de pet shop", "Vídeo do balcão"), days: 9, touched: 1, form: "completo", version: "completa", service: "Performance", month: 1990_00, step: ["reuniao", "Reunião de diagnóstico", 1, "10:00"] },
  { name: "Sofia Teste", business: "Creche Focinho Feliz", types: ["Creche"], city: "Brasília", uf: "DF", stage: 3, channel: "site", origin: { utm_source: "vizantu.pet", utm_medium: "organico", utm_campaign: "marketing-para-creche" }, days: 14, touched: 2, form: "completo", version: "completa", service: "Performance anual", month: 1790_00, tags: [2], step: ["whatsapp", "Perguntar o que achou da proposta", -1] },
  { name: "Davi Modelo", business: "Clínica Bicho Bom", types: ["Clínica veterinária"], city: "Cuiabá", uf: "MT", stage: 4, channel: "google", days: 20, touched: 1, form: "completo", version: "simples", service: "Performance", month: 1990_00, once: 1500_00, tags: [0], step: ["tarefa", "Enviar o contrato", 2] },
  { name: "Nina Fictícia", business: "Spa dos Peludos", types: ["Banho e tosa"], city: "Mineiros", uf: "GO", stage: 4, status: "ganho", closed: 2, channel: "meta_ads", origin: META("Agenda cheia", "Donos de banho e tosa", "Vídeo da recepção"), days: 18, form: "completo", version: "completa", service: "Performance", month: 1990_00, tags: [3] },
  { name: "Ravi Amostra", business: "Pet Center Ravi", types: ["Pet shop"], city: "Catalão", uf: "GO", stage: 4, status: "ganho", closed: 9, channel: "indicacao", days: 30, service: "Performance com orgânico", month: 2500_00 },
  { name: "Bia Simulada", business: "Mundo Animal da Bia", city: "Goiânia", uf: "GO", stage: 3, status: "perdido", reason: "Achou caro", closed: 4, channel: "meta_ads", origin: META("Loja que vende todo dia", "Donos de pet shop", "Vídeo do balcão"), days: 16, form: "completo", version: "completa", service: "Performance", month: 1990_00 },
  { name: "Igor Teste", city: "Trindade", uf: "GO", stage: 0, status: "perdido", reason: "Não era o que procurava", closed: 3, channel: "google_ads", origin: { utm_source: "google", utm_medium: "cpc", utm_campaign: "busca-agencia-pet" }, days: 3, form: "desistiu", version: "completa" },
];

function seed(): State {
  const stages = STAGES.map(([name, chance, staleDays], index) => ({ id: `etapa-${index + 1}`, name, position: index + 1, chance, staleDays }));
  const tags = TAGS.map(([name, color], index) => ({ id: `tag-${index}`, name, color }));
  const state: State = { data: { stages, tags, deals: [], settings: { lostReasons: ["Achou caro", "Parou de responder", "Fechou com outra agência", "Não é o momento", "Não é do nosso perfil", "Não era o que procurava"], goalCents: 6000_00 }, unread: 0 }, forms: {}, events: {}, chats: [], messages: {}, receiving: true };
  SEEDS.forEach((item, index) => {
    const id = `lead-${index}`;
    const createdAt = past(item.days);
    const contact: CrmContact = { id: `contato-${index}`, name: item.name, phone: `55649000000${String(index).padStart(2, "0")}`, email: `${item.name.split(" ")[0].toLowerCase()}@exemplo.com`, instagram: null, business: item.business ?? null, businessTypes: item.types ?? [], city: item.city, uf: item.uf, team: item.team ?? null, revenue: item.revenue ?? null, pains: item.pains ?? [], createdAt };
    const closedAt = item.closed === undefined ? null : past(item.closed);
    const stage = stages[item.stage];
    const { paid } = channelInfo(item.channel);
    const origin = item.origin ?? {};
    const form: CrmForm | null = item.form ? { id: `form-${index}`, version: item.version!, state: item.form, step: item.form === "parcial" ? 3 : item.version === "simples" ? 1 : 8, total: item.version === "simples" ? 1 : 8, stepId: null, channel: item.channel, paid, origin, page: item.version === "simples" ? "https://lps.vizantu.pet/" : "https://lp.vizantu.pet/", createdAt, answers: { nome: item.name, tipo: item.types ?? [], cidade: item.city, uf: item.uf, funcionarios: item.team, problemas: item.pains ?? [], faturamento: item.revenue } } : null;
    const activities: CrmActivity[] = item.step ? [{ id: `passo-${index}`, dealId: id, kind: item.step[0], title: item.step[1], dueOn: item.step[2] < 0 ? isoDateInSaoPaulo(Date.now() + item.step[2] * 86_400_000) : daysAdd(todayIso(), item.step[2]), dueTime: item.step[3] ?? null, doneAt: null }] : [];
    state.data.deals.push({ id, contactId: contact.id, contact, stageId: stage.id, furthest: stage.position, status: item.status ?? "aberto", service: item.service ?? null, monthCents: item.month ?? 0, onceCents: item.once ?? 0, months: item.service ? 3 : null, expectedOn: null, lostReason: item.reason ?? null, lostNote: null, closedAt, stageSince: past(item.touched ?? item.days), touchedAt: past(item.touched ?? item.closed ?? item.days), seenAt: item.unseen ? null : createdAt, channel: item.channel, paid, origin, projectId: null, createdAt, tagIds: (item.tags ?? []).map((tag) => `tag-${tag}`), form: form && { state: form.state, step: form.step, total: form.total, version: form.version }, activities });
    state.forms[id] = form ? [form] : [];
    const event = (kind: string, text: string, createdAt: string, data = {}): CrmEvent => ({ id: uid(), kind, text, data, memberId: kind === "entrou" || kind === "formulario" ? null : "m1", createdAt });
    state.events[id] = [
      ...(item.status === "ganho" ? [event("ganhou", "", closedAt!, { month: item.month, once: item.once ?? 0 })] : item.status === "perdido" ? [event("perdeu", item.reason!, closedAt!, { auto: item.form === "desistiu" })] : []),
      ...(item.stage > 1 ? [event("nota", "Atende duas cidades e já tentou outra agência. Quer começar pelo WhatsApp.", past(item.days * 0.4))] : []),
      ...(item.stage ? [event("etapa", stage.name, past(item.days * 0.5), { from: stages[item.stage - 1].name })] : []),
      ...(item.form === "completo" ? [event("formulario", "", createdAt)] : []),
      event(form ? "entrou" : "criou", "", createdAt, form ? { channel: item.channel, version: form.version } : {}),
    ];
    if (item.chat) addChat(state, `conversa-${index}`, contact.phone, contact.name, contact.id, item.chat, item.unread ?? 0);
  });
  addChat(state, "conversa-nova", "5564900000077", "Gil Exemplo", null, [[false, "Olá, vi o anúncio de vocês e quero saber como funciona", 0.02]], 1, { title: "Agenda cheia", sourceId: "000" });
  addChat(state, "conversa-antiga", "5564900000078", "Fornecedor Modelo", null, [[true, "Obrigado, recebido!", 8]], 0);
  return state;
}
function addChat(state: State, id: string, phone: string | null, name: string, contactId: string | null, lines: [boolean, string, number, MessageKind?][], unread: number, ad: CrmChat["ad"] = null) {
  state.messages[id] = lines.map(([mine, text, days, kind = "texto"], index) => ({ id: `${id}-${index}`, mine, kind, text, media: kind === "audio" ? { seconds: 24, voice: true } : null, memberId: null, sentAt: past(days) }));
  const last = state.messages[id].at(-1)!;
  state.chats.push({ id, phone, name, contactId, lastAt: last.sentAt, lastText: previewOf(last.kind, last.text), lastMine: last.mine, unread, archived: false, ad });
}

const read = (): State => readDemo<State | null>(KEY, null) ?? seed();
export const demoCrm = (): CrmData => { const state = read(); writeDemo(KEY, state); return withUnread(state); };
const withUnread = (state: State): CrmData => ({ ...state.data, unread: state.chats.filter((chat) => chat.unread && !chat.archived).length });

export const crmRequest: SendRequest = async (url, init) => {
  await new Promise((resolve) => window.setTimeout(resolve, 140));
  const state = read();
  const ok = (value: unknown = {}) => { writeDemo(KEY, state); return Response.json(value); };
  const fail = (error: string, status = 400) => Response.json({ error }, { status });
  const post = init?.method === "POST";
  const body = post ? JSON.parse(String(init?.body || "{}")) : {};
  const { pathname } = new URL(url, "http://previa");
  const link = (): WhatsappLink => ({ configured: true, online: true, number: "5564900000099", name: "Vizantu (prévia)", receiving: state.receiving, since: past(10), lastAt: past(0), taken: false });

  if (pathname === "/api/crm/whatsapp") { if (post) state.receiving = body.action !== "desligar"; return ok(link()); }
  if (pathname === "/api/crm/conversas") {
    if (!post) return ok({ chats: [...state.chats].sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? "")) });
    const contact = state.data.deals.find((deal) => deal.contactId === body.contactId)?.contact;
    let chat = state.chats.find((item) => item.contactId === body.contactId);
    if (!chat) { chat = { id: uid(), phone: contact?.phone ?? null, name: contact?.name ?? null, contactId: body.contactId, lastAt: null, lastText: null, lastMine: false, unread: 0, archived: false, ad: null }; state.chats.push(chat); state.messages[chat.id] = []; }
    return ok({ chatId: chat.id });
  }
  const chatId = pathname.match(/^\/api\/crm\/conversas\/(.+)$/)?.[1];
  if (chatId) {
    const chat = state.chats.find((item) => item.id === chatId);
    if (!chat) return fail("Esta conversa não existe mais.", 404);
    if (!post) return ok({ messages: state.messages[chatId], more: false });
    if (body.action === "lida") chat.unread = 0;
    if (body.action === "arquivar") Object.assign(chat, { archived: body.archived, unread: 0 });
    if (body.action === "historico") return ok({ added: 0 });
    if (body.action === "enviar") {
      state.messages[chatId].push({ id: uid(), mine: true, kind: "texto", text: body.text, media: null, memberId: "m1", sentAt: past(0) });
      Object.assign(chat, { lastAt: past(0), lastText: body.text, lastMine: true });
    }
    return ok();
  }
  const { data } = state;
  const dealId = pathname.match(/^\/api\/crm\/([^/]+)$/)?.[1];
  if (dealId) {
    const deal = data.deals.find((item) => item.id === dealId);
    if (!deal) return fail("Este lead não existe mais.", 404);
    const forms = state.forms[dealId] ?? [];
    const detail: CrmDetail = {
      deal, forms, others: data.deals.filter((item) => item.contactId === deal.contactId && item.id !== dealId).map(({ id, status, service, createdAt }) => ({ id, status, service, createdAt })),
      consents: forms.map((form) => ({ id: form.id, text: "Autorizo a Vizantu a falar comigo pelo WhatsApp sobre o meu negócio.", policy: null, policyVersion: "exemplo", acceptedAt: form.createdAt, place: "formulario", page: form.page, browser: null, ip: "203.0.113.10", receivedAt: form.createdAt })),
      events: [...(state.events[dealId] ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), chatId: state.chats.find((chat) => chat.contactId === deal.contactId)?.id ?? null,
    };
    return ok(detail);
  }
  if (!post) return ok(withUnread(state));

  const deal = data.deals.find((item) => item.id === body.dealId) ?? data.deals.find((item) => item.activities.some((step) => step.id === body.activityId));
  const log = (id: string, kind: string, text = "", extra = {}) => { (state.events[id] ??= []).push({ id: uid(), kind, text, data: extra, memberId: "m1", createdAt: past(0) }); };
  const stage = data.stages.find((item) => item.id === body.stageId);
  if (deal && !["visto", "etiquetas"].includes(body.action)) deal.touchedAt = past(0);
  switch (body.action) {
    case "criar": {
      const chat = state.chats.find((item) => item.id === body.chatId);
      const contact: CrmContact = { id: uid(), name: body.contact.name, phone: normalizePhone(body.contact.phone), email: null, instagram: null, business: body.contact.business || null, businessTypes: [], city: null, uf: null, team: null, revenue: null, pains: [], createdAt: past(0) };
      const id = uid();
      const at = stage ?? data.stages[0];
      data.deals.unshift({ id, contactId: contact.id, contact, stageId: at.id, furthest: at.position, status: "aberto", service: body.service || null, monthCents: body.monthCents, onceCents: body.onceCents, months: body.months, expectedOn: null, lostReason: null, lostNote: null, closedAt: null, stageSince: past(0), touchedAt: past(0), seenAt: past(0), channel: body.channel, paid: channelInfo(body.channel).paid, origin: {}, projectId: null, createdAt: past(0), tagIds: [], form: null, activities: [] });
      if (chat) chat.contactId = contact.id;
      log(id, "criou", "", { chat: Boolean(chat) });
      if (body.note) log(id, "nota", body.note);
      return ok({ dealId: id });
    }
    case "visto": deal!.seenAt = past(0); return ok();
    case "mover": log(deal!.id, "etapa", stage!.name, { from: data.stages.find((item) => item.id === deal!.stageId)?.name }); Object.assign(deal!, { stageId: stage!.id, stageSince: past(0), furthest: Math.max(deal!.furthest, stage!.position), seenAt: deal!.seenAt ?? past(0) }); return ok();
    case "ganhar": Object.assign(deal!, { status: "ganho", monthCents: body.monthCents, onceCents: body.onceCents, months: body.months, service: body.service || null, closedAt: `${body.closedOn}T15:00:00.000Z` }); log(deal!.id, "ganhou", "", { month: body.monthCents, once: body.onceCents }); return ok();
    case "perder": Object.assign(deal!, { status: "perdido", lostReason: body.reason, lostNote: body.note || null, closedAt: past(0) }); log(deal!.id, "perdeu", body.reason, { note: body.note }); return ok();
    case "reabrir": Object.assign(deal!, { status: "aberto", lostReason: null, lostNote: null, closedAt: null, stageSince: past(0) }); log(deal!.id, "reabriu"); return ok();
    case "editarNegocio": Object.assign(deal!, body.patch); return ok();
    case "editarContato": for (const item of data.deals) if (item.contactId === body.contactId) Object.assign(item.contact, body.patch, "phone" in body.patch ? { phone: normalizePhone(body.patch.phone) } : {}); return ok();
    case "etiquetas": deal!.tagIds = body.tagIds; return ok();
    case "criarEtiqueta": { const id = uid(); data.tags.push({ id, name: body.name, color: body.color }); return ok({ id }); }
    case "apagarEtiqueta": data.tags = data.tags.filter((tag) => tag.id !== body.tagId); for (const item of data.deals) item.tagIds = item.tagIds.filter((id) => id !== body.tagId); return ok();
    case "nota": log(deal!.id, "nota", body.text); return ok();
    case "apagarNota": for (const id of Object.keys(state.events)) state.events[id] = state.events[id].filter((event) => event.id !== body.eventId); return ok();
    case "atividade": {
      const values = { kind: body.kind, title: body.title, dueOn: body.dueOn, dueTime: body.dueTime };
      const old = deal!.activities.find((item) => item.id === body.activityId);
      if (old) Object.assign(old, values); else deal!.activities.push({ id: uid(), dealId: deal!.id, doneAt: null, ...values });
      return ok();
    }
    case "concluir": { const step = deal!.activities.find((item) => item.id === body.activityId)!; step.doneAt = past(0); log(deal!.id, "fez", step.title, { kind: step.kind }); return ok(); }
    case "apagarAtividade": deal!.activities = deal!.activities.filter((item) => item.id !== body.activityId); return ok();
    case "funil": {
      const next = body.stages.map((item: { id?: string; name: string; chance: number; staleDays: number | null }, index: number) => ({ ...item, id: item.id ?? uid(), position: index + 1 }));
      for (const item of data.deals) if (!next.some((one: { id: string }) => one.id === item.stageId)) item.stageId = next[0].id;
      data.stages = next;
      data.settings = { lostReasons: body.lostReasons.filter(Boolean), goalCents: body.goalCents };
      return ok();
    }
    case "projeto": return fail("Na prévia o projeto não é criado.");
    case "apagar": data.deals = data.deals.filter((item) => item.id !== body.dealId); return ok();
  }
  return fail("Não existe na prévia.", 404);
};
