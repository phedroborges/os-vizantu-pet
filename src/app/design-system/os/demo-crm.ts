// O CRM da prévia, inteiro no navegador. Pessoas, negócios e números de telefone
// são inventados: nenhum existe e nada é enviado.
import { isoDateInSaoPaulo, todayIso } from "@/lib/dates";
import { addDays } from "@/lib/plan-schedule";
import { contactTitle, funnelLabel, openActivities } from "@/lib/crm/figures";
import { previewOf } from "@/lib/crm/message";
import { channelInfo } from "@/lib/crm/origin";
import { normalizePhone } from "@/lib/crm/phone";
import type { CrmActivity, CrmChat, CrmContact, CrmData, CrmDeal, CrmDetail, CrmEvent, CrmForm, CrmFunnel, CrmMessage, CrmStage, MessageKind, WhatsappLink } from "@/lib/crm/types";
import type { CrmReply, CrmScheduled } from "@/lib/crm/types";
import type { CrmFiles, CrmMember } from "@/components/crm-context";
import type { SendRequest } from "@/lib/send-request";
import { USUARIO } from "../previa/mock";
import { demoAgenda, demoMeet, demoShare } from "./demo-agenda";
import { DEMO_AUDIO, DEMO_IMAGE, DEMO_VIDEO, demoFace } from "./demo-media";
import { readDemo, writeDemo } from "./demo-store";

type State = { data: CrmData; forms: Record<string, CrmForm[]>; events: Record<string, CrmEvent[]>; chats: CrmChat[]; messages: Record<string, CrmMessage[]>; replies: CrmReply[]; receiving: boolean };
const KEY = "demo-crm-7-" + todayIso();
let serial = 0;
const uid = () => `demo-${Date.now().toString(36)}-${++serial}`;
const past = (days: number, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000).toISOString();

export const DEMO_MEMBERS: CrmMember[] = [{ id: "m1", name: USUARIO.name, active: true, role: USUARIO.role }, { id: "m2", name: "Bruna Exemplo", active: true, role: "gestor" }, { id: "m3", name: "Leo Modelo", active: true, role: "social_media" }];

const ACQ_STAGES = [
  ["Novo lead", 10, 1, "violet", "entrada"],
  ["Reativação", 20, 5, "orange", "espera"],
  ["Em conversa", 25, 3, "blue", "conversa"],
  ["Reunião marcada", 50, 7, "teal", "reuniao"],
  ["Proposta enviada", 70, 4, "amber", "proposta"],
  ["Contrato", 90, 5, "green", "contrato"],
] as const;
const REC_STAGES = [
  ["Pós-venda", 30, 7, "green", "foguete"],
  ["Relacionamento", 45, 15, "teal", "conversa"],
  ["Oferta de novos produtos", 65, 7, "violet", "proposta"],
  ["Possível recompra", 85, 5, "amber", "negociacao"],
] as const;
const TAGS = [["Urgente", "red", "raio"], ["Clínica", "teal", "saude"], ["Pediu desconto", "amber", "dinheiro"], ["Indicou alguém", "pink", "coracao"], ["Decisor", "violet", "coroa"]] as const;
const META = (campaign: string, set: string, ad: string) => ({ utm_source: "ig", utm_medium: "paid_social", utm_campaign: campaign, utm_term: set, utm_content: ad });

type Line = [mine: boolean, text: string, days: number, kind?: MessageKind, more?: Partial<CrmMessage> & { answers?: number }];
type Seed = { name: string; business?: string; types?: string[]; city: string; uf: string; funnel?: CrmFunnel; stage: number; status?: CrmDeal["status"]; channel: string; origin?: Record<string, string>; month?: number; once?: number; service?: string; days: number; touched?: number; unseen?: boolean; tags?: number[]; step?: [CrmActivity["kind"], string, number, string?]; form?: "completo" | "parcial" | "desistiu"; version?: string; reason?: string; closed?: number; chat?: Line[]; owner?: string | null; closes?: number; unread?: number; team?: string; revenue?: string; pains?: string[] };
const SEEDS: Seed[] = [
  { name: "Marina Exemplo", business: "Clínica Pata Azul", types: ["Clínica"], city: "Mineiros", uf: "GO", stage: 0, channel: "meta_ads", origin: META("Agenda cheia", "Donos de clínica", "Vídeo da recepção"), days: 0.1, unseen: true, form: "completo", version: "completa", team: "4 a 10", revenue: "R$ 80 mil a R$ 150 mil", pains: ["Horário vazio na agenda", "Não sei de onde vem o cliente"], owner: null, chat: [[false, "Oi! Preenchi o formulário no site agora.", 0.08]], unread: 1, tags: [1] },
  { name: "Caio Fictício", business: "Hotel Quintal dos Cães", types: ["Hotel pet", "Creche"], city: "Jataí", uf: "GO", stage: 0, channel: "google_ads", origin: { utm_source: "google", utm_medium: "cpc", utm_campaign: "busca-agencia-pet", utm_term: "agencia para hotel pet" }, days: 0.4, unseen: true, form: "completo", version: "simples" },
  { name: "Rute Modelo", city: "Goiânia", uf: "GO", stage: 1, channel: "indicacao", days: 45, touched: 4, service: "Performance", month: 1990_00, step: ["whatsapp", "Retomar contato para reativação", 0] },
  { name: "Téo Amostra", business: "Banho do Téo", types: ["Banho e tosa"], city: "Rio Verde", uf: "GO", stage: 2, channel: "instagram", origin: { utm_source: "instagram", utm_medium: "social", utm_campaign: "institucional", utm_content: "bio" }, days: 6, touched: 5, form: "completo", version: "completa", service: "Performance", month: 1990_00, chat: [[true, "Oi, Téo! Aqui é da Vizantu Pet. Vi que você quer encher a agenda da semana.", 5.3], [false, "Isso, terça e quarta fica quase vazio", 5.2], [false, "", 5.19, "audio"], [true, "Entendi. Posso te ligar amanhã para entender melhor?", 5]] },
  { name: "Lia Simulada", business: "Vet da Praça", types: ["Clínica"], city: "Anápolis", uf: "GO", stage: 2, channel: "indicacao", days: 3, touched: 0.2, tags: [0, 1], service: "Performance com orgânico", month: 2500_00, step: ["ligacao", "Ligar para entender a operação", 0, "15:30"], chat: [
    [false, "Bom dia! A Marta do Pet da Vila me passou o contato de vocês", 2.9], [true, "Bom dia, Lia! Que bom que a Marta indicou 😊", 2.88, "texto", { reactions: { them: "❤️" } }], [true, "Me conta: o que mais trava hoje na clínica?", 2.87],
    [false, "", 2.8, "audio"], [false, "Essa é a nossa fachada, reformamos mês passado", 2.7, "imagem"], [true, "Ficou *linda*! Dá para usar essa foto no Google.", 2.69, "texto", { answers: 4, receipt: "lida" }],
    [true, "Quer começar pequena, sem mexer no preço da consulta. Quem decide é ela e o marido.", 2.5, "nota"], [false, "", 1.2, "video"], [true, "Apresentação Vizantu Pet", 1.1, "documento"], [false, "Vou ver com calma hoje à noite", 1],
    [true, "Lia, consigo te ligar hoje às 15h30?", 0.05], [false, "Consegue sim, te espero", 0.03, "texto", { answers: 10 }],
  ], unread: 1, owner: "m2", team: "4 a 10", pains: ["Cliente que não volta (recompra)"], closes: 9 },
  { name: "Otto Exemplo", business: "Ração & Cia do Otto", types: ["Pet shop"], city: "Uberlândia", uf: "MG", stage: 3, channel: "meta_ads", origin: META("Loja que vende todo dia", "Donos de pet shop", "Vídeo do balcão"), days: 9, touched: 1, form: "completo", version: "completa", service: "Performance", month: 1990_00, step: ["reuniao", "Reunião de diagnóstico", 1, "10:00"], owner: "m2", chat: [[false, "Boa tarde, vocês atendem Uberlândia?", 3], [true, "Atendemos o Brasil todo, Otto!", 2.9], [false, "👏👏", 2.8]] },
  { name: "Sofia Teste", business: "Creche Focinho Feliz", types: ["Creche"], city: "Brasília", uf: "DF", stage: 4, channel: "site", origin: { pagina_entrada: "https://lp.vizantu.pet/" }, days: 14, touched: 2, form: "completo", version: "completa", service: "Performance anual", month: 1790_00, tags: [2], step: ["whatsapp", "Perguntar o que achou da proposta", -1], owner: "m3", closes: 3, chat: [[true, "Sofia, te mandei a proposta agora. Qualquer dúvida me chama!", 4], [false, "Recebi, vou olhar com meu sócio", 3.9]] },
  { name: "Davi Modelo", business: "Clínica Bicho Bom", types: ["Clínica"], city: "Cuiabá", uf: "MT", stage: 5, channel: "google", days: 20, touched: 1, form: "completo", version: "simples", service: "Performance", month: 1990_00, once: 1500_00, tags: [0], step: ["tarefa", "Enviar o contrato", 2], closes: 5 },
  { name: "Clara Exemplo", business: "Pet da Clara", types: ["Pet shop", "Banho e tosa"], city: "Mineiros", uf: "GO", funnel: "recorrencia", stage: 0, channel: "indicacao", days: 25, touched: 1, service: "Performance com orgânico", month: 2500_00, step: ["whatsapp", "Fazer check-in de pós-venda", 1] },
  { name: "Nina Fictícia", business: "Spa dos Peludos", types: ["Banho e tosa"], city: "Mineiros", uf: "GO", stage: 5, status: "ganho", closed: 2, channel: "meta_ads", origin: META("Agenda cheia", "Donos de banho e tosa", "Vídeo da recepção"), days: 18, form: "completo", version: "completa", service: "Performance", month: 1990_00, tags: [3] },
  { name: "Nina Fictícia", business: "Spa dos Peludos", types: ["Banho e tosa"], city: "Mineiros", uf: "GO", funnel: "recorrencia", stage: 1, channel: "meta_ads", days: 2, touched: 1, service: "Performance", month: 1990_00, step: ["reuniao", "Apresentar resultados do mês", 4] },
  { name: "Ravi Amostra", business: "Pet Center Ravi", types: ["Pet shop"], city: "Catalão", uf: "GO", stage: 5, status: "ganho", closed: 9, channel: "indicacao", days: 30, service: "Performance com orgânico", month: 2500_00 },
  { name: "Ravi Amostra", business: "Pet Center Ravi", types: ["Pet shop"], city: "Catalão", uf: "GO", funnel: "recorrencia", stage: 2, channel: "indicacao", days: 9, touched: 2, service: "Performance com orgânico", month: 2500_00, step: ["reuniao", "Apresentar novo serviço/upgrade", 2] },
  { name: "Bia Simulada", business: "Mundo Animal da Bia", city: "Goiânia", uf: "GO", stage: 4, status: "perdido", reason: "Achou caro", closed: 4, channel: "meta_ads", origin: META("Loja que vende todo dia", "Donos de pet shop", "Vídeo do balcão"), days: 16, form: "completo", version: "completa", service: "Performance", month: 1990_00 },
  { name: "Igor Teste", city: "Trindade", uf: "GO", stage: 0, status: "perdido", reason: "Não era o que procurava", closed: 3, channel: "google_ads", origin: { utm_source: "google", utm_medium: "cpc", utm_campaign: "busca-agencia-pet" }, days: 3, form: "desistiu", version: "completa" },
];

function seed(): State {
  const acqStages: CrmStage[] = ACQ_STAGES.map(([name, chance, staleDays, color, icon], index) => ({ id: `etapa-a-${index + 1}`, funnel: "aquisicao", name, position: index + 1, chance, staleDays, color, icon }));
  const recStages: CrmStage[] = REC_STAGES.map(([name, chance, staleDays, color, icon], index) => ({ id: `etapa-r-${index + 1}`, funnel: "recorrencia", name, position: index + 1, chance, staleDays, color, icon }));
  const stages = [...acqStages, ...recStages];
  const tags = TAGS.map(([name, color, icon], index) => ({ id: `tag-${index}`, name, color, icon }));
  const state: State = { data: { stages, tags, deals: [], settings: { lostReasons: ["Achou caro", "Parou de responder", "Fechou com outra agência", "Não é o momento", "Não é do nosso perfil", "Não era o que procurava"], goalCents: 6000_00, defaultOwnerId: "m1" }, unread: 0, scheduled: [] }, forms: {}, events: {}, chats: [], messages: {}, replies: [{ id: "pronta-1", title: "Primeiro contato", text: "Oi, {nome}! Aqui é da Vizantu Pet. Vi que você quer trazer mais clientes para {negocio}. Posso te fazer três perguntas rápidas?" }, { id: "pronta-2", title: "Marcar reunião", text: "Perfeito, {nome}! Tenho amanhã às 10h ou às 15h. Qual fica melhor?" }, { id: "pronta-3", title: "Retomar", text: "Oi, {nome}, tudo bem? Conseguiu olhar o que te mandei?" }], receiving: true };
  const contacts = new Map<string, CrmContact>();
  SEEDS.forEach((item, index) => {
    const id = `lead-${index}`;
    const createdAt = past(item.days);
    const contactKey = item.name.toLowerCase();
    const contact: CrmContact = contacts.get(contactKey) ?? { id: `contato-${index}`, name: item.name, phone: `55649000000${String(index).padStart(2, "0")}`, email: `${item.name.split(" ")[0].toLowerCase()}@exemplo.com`, instagram: null, business: item.business ?? null, businessTypes: item.types ?? [], city: item.city, uf: item.uf, team: item.team ?? null, revenue: item.revenue ?? null, pains: item.pains ?? [], createdAt };
    contacts.set(contactKey, contact);
    const closedAt = item.closed === undefined ? null : past(item.closed);
    const funnel: CrmFunnel = item.funnel ?? "aquisicao";
    const pool = funnel === "recorrencia" ? recStages : acqStages;
    const stage = pool[item.stage] ?? pool[0];
    const { paid } = channelInfo(item.channel);
    const origin = item.origin ?? {};
    const form: CrmForm | null = item.form ? { id: `form-${index}`, version: item.version!, state: item.form, step: item.form === "parcial" ? 3 : item.version === "simples" ? 1 : 8, total: item.version === "simples" ? 1 : 8, stepId: null, channel: item.channel, paid, origin, page: item.version === "simples" ? "https://lps.vizantu.pet/" : "https://lp.vizantu.pet/", createdAt, answers: { nome: item.name, whatsapp: contact.phone, email: item.form === "completo" && item.version === "completa" ? contact.email : undefined, negocio: item.business, tipo: item.types ?? [], cidade: item.city, uf: item.uf, funcionarios: item.team, problemas: item.pains ?? [], faturamento: item.revenue, ciente: item.form === "completo" && item.version === "completa" ? "Entendi, quero conversar" : undefined } } : null;
    const activities: CrmActivity[] = item.step ? [{ id: `passo-${index}`, dealId: id, kind: item.step[0], title: item.step[1], dueOn: item.step[2] < 0 ? isoDateInSaoPaulo(Date.now() + item.step[2] * 86_400_000) : addDays(todayIso(), item.step[2]), dueTime: item.step[3] ?? null, doneAt: null, ...(item.step[0] === "reuniao" && item.step[3] ? { minutes: 60, guests: [], googleEventId: `reuniao-${index}`, googleMemberId: "m1", meetUrl: demoMeet(`reuniao-${index}`) } : {}) }] : [];
    state.data.deals.push({ id, contactId: contact.id, contact, funnel, stageId: stage.id, furthest: stage.position, status: item.status ?? "aberto", service: item.service ?? null, monthCents: item.month ?? 0, onceCents: item.once ?? 0, months: item.service ? 3 : null, ownerId: item.owner === undefined ? "m1" : item.owner, expectedOn: item.closes ? addDays(todayIso(), item.closes) : null, chat: null, lostReason: item.reason ?? null, lostNote: null, closedAt, stageSince: past(item.touched ?? item.days), touchedAt: past(item.touched ?? item.closed ?? item.days), seenAt: item.unseen ? null : createdAt, channel: item.channel, paid, origin, projectId: null, createdAt, tagIds: (item.tags ?? []).map((tag) => `tag-${tag}`), form: form && { state: form.state, step: form.step, total: form.total, version: form.version }, activities });
    state.forms[id] = form ? [form] : [];
    const event = (kind: string, text: string, createdAt: string, data = {}): CrmEvent => ({ id: uid(), kind, text, data, memberId: kind === "entrou" || kind === "formulario" ? null : "m1", createdAt });
    state.events[id] = [
      ...(item.status === "ganho" ? [event("ganhou", "", closedAt!, { month: item.month, once: item.once ?? 0, funnel })] : item.status === "perdido" ? [event("perdeu", item.reason!, closedAt!, { auto: item.form === "desistiu", funnel })] : []),
      ...(item.stage > 1 && funnel === "aquisicao" ? [event("nota", "Atende duas cidades e já tentou outra agência. Quer começar pelo WhatsApp.", past(item.days * 0.4))] : []),
      ...(item.stage && pool[item.stage - 1] ? [event("etapa", stage.name, past(item.days * 0.5), { from: pool[item.stage - 1].name })] : []),
      ...(item.form === "completo" ? [event("formulario", "", createdAt, { form_id: form!.id })] : []),
      event(funnel === "recorrencia" ? "entrou" : form ? "entrou" : "criou", funnel === "recorrencia" ? "Passou para Recorrência após venda fechada" : "", createdAt, funnel === "recorrencia" ? { funnel: "recorrencia" } : form ? { form_id: form.id, channel: item.channel, version: form.version } : {}),
    ];
    if (item.chat) addChat(state, `conversa-${index}`, contact.phone, contact.name, contact.id, item.chat, item.unread ?? 0);
  });
  addChat(state, "conversa-nova", "5564900000077", "Gil Exemplo", null, [[false, "Olá, vi o anúncio de vocês e quero saber como funciona", 0.02]], 1, { title: "Agenda cheia", sourceId: "000" });
  addChat(state, "conversa-antiga", "5564900000078", "Fornecedor Modelo", null, [[true, "Obrigado, recebido!", 8]], 0);
  const [clara, joao, bruna] = [{ jid: "100000000000001@lid", name: "Clara Exemplo", phone: "5564900000081" }, { jid: "100000000000002@lid", name: "João Fictício", phone: "5564900000082" }, { jid: "5564900000083@s.whatsapp.net", name: "Bruna Exemplo", phone: "5564900000083" }];
  const by = ({ jid, name, phone }: typeof clara) => ({ authorJid: jid, authorName: name, authorPhone: phone });
  addChat(state, "grupo-clara", null, "Pet da Clara + Vizantu", null, [
    [true, "Bom dia, pessoal! Os posts de *janeiro* estão prontos para aprovar", 1.2], [false, "Bom dia! Vou olhar agora", 1.15, "texto", { ...by(clara), reactions: { me: "👍" } }], [false, "O do banho ficou lindo", 1.14, "texto", by(clara)],
    [false, "", 1.1, "imagem", by(joao)], [false, "Pode usar essa foto da fachada nova no lugar da antiga?", 1.09, "texto", by(joao)], [true, "Pode sim, já vou trocar", 1.05, "texto", { answers: 4, reactions: { [clara.jid]: "❤️", [joao.jid]: "❤️", [bruna.jid]: "🙏" } }],
    [false, "", 0.2, "audio", by(clara)], [false, "@100000000000001 perfeito, aprovado por mim", 0.1, "texto", { ...by(joao), answers: 6 }], [false, "Aprovado também! Podem publicar", 0.02, "texto", by(clara)],
  ], 2);
  addChat(state, "grupo-spa", null, "Spa dos Peludos | Aprovações", null, [[true, "Tem material novo esperando a aprovação de vocês", 2.1], [false, "Aprovado!", 2, "texto", { ...by(bruna), authorName: null }]], 0);
  addChat(state, "grupo-parceiros", null, "Parceiros do pet em Goiás", null, [[false, "Alguém indica fornecedor de embalagem?", 0.5, "texto", by(bruna)]], 5);
  state.messages["grupo-novo"] = [];
  state.chats.push({ id: "grupo-novo", phone: null, name: "Pet Center Ravi + Vizantu", contactId: null, lastAt: null, lastText: null, lastMine: false, unread: 0, archived: false, pinned: false, ad: null, photoAt: null });
  const clients: Record<string, string> = { "grupo-clara": "Pet da Clara", "grupo-spa": "Spa dos Peludos", "grupo-novo": "Pet Center Ravi" };
  for (const chat of state.chats) if (chat.id.startsWith("grupo-")) Object.assign(chat, { isGroup: true, client: clients[chat.id] ? { id: "exemplo", name: clients[chat.id] } : null });
  state.data.scheduled = [{ id: "agendada-1", chatId: "conversa-3", text: "Oi, Téo! Conseguiu ver os horários da semana? Tenho uma ideia para as terças.", sendAt: `${addDays(todayIso(), 1)}T12:00:00.000Z`, state: "agendada", unlessReply: true, problem: null, memberId: "m1" }];
  return state;
}
const MEDIA: Partial<Record<MessageKind, CrmMessage["media"]>> = { audio: { seconds: 9, voice: true, mime: "audio/mpeg" }, imagem: { mime: "image/svg+xml" }, video: { mime: "video/mp4", seconds: 4 }, documento: { name: "Apresentação Vizantu Pet.pdf", mime: "application/pdf", size: 1_840_000 } };
function addChat(state: State, id: string, phone: string | null, name: string, contactId: string | null, lines: Line[], unread: number, ad: CrmChat["ad"] = null) {
  const list: CrmMessage[] = [];
  lines.forEach(([mine, text, days, kind = "texto", { answers, ...more } = {}], index) => {
    const quoted = answers === undefined ? null : list[answers];
    list.push({ id: `${id}-${index}`, waId: `${id}-${index}`, mine, kind, text: kind === "documento" ? "" : text, media: MEDIA[kind] ?? null, memberId: mine ? "m1" : null, sentAt: past(days), quoted: quoted && { wa_id: quoted.waId, kind: quoted.kind, text: quoted.text }, reactions: {}, receipt: mine && kind !== "nota" ? "lida" : null, edited: false, ...more });
  });
  state.messages[id] = list;
  const last = list.at(-1)!;
  state.chats.push({ id, phone, name, contactId, lastAt: last.sentAt, lastText: (last.authorName ? `${last.authorName.split(" ")[0]}: ` : "") + previewOf(last.kind, last.text), lastMine: last.mine, unread, archived: false, pinned: false, ad, photoAt: null });
}
/** Um celular que conversa sempre com o mesmo desenho. */
const faceOf = (id: string) => demoFace([...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0));
export const demoFiles: CrmFiles = {
  photo: (id) => (id === "conversa-antiga" || id.startsWith("grupo-") ? "data:," : faceOf(id)),
  media: (id) => { const message = Object.values(read().messages).flat().find((item) => item.id === id); return sent.get(id) ?? (message?.kind === "video" ? DEMO_VIDEO : message?.kind === "audio" ? DEMO_AUDIO : DEMO_IMAGE); },
};
/** O que a pessoa anexa na prévia fica só nesta aba do navegador. */
const sent = new Map<string, string>();

type Lead = { dealId: string; contactId: string; existed: boolean };
function create(state: State, body: Record<string, unknown>): Lead {
  const { data } = state;
  const input = body.contact as Partial<CrmContact>;
  const phone = normalizePhone(input.phone ?? "");
  const known = phone ? data.deals.find((item) => item.contact.phone === phone && (item.status === "aberto" || body.imported)) : undefined;
  const chat = state.chats.find((item) => item.id === body.chatId);
  if (known && chat) chat.contactId = known.contactId;
  if (known) return { dealId: known.id, contactId: known.contactId, existed: true };
  const createdAt = body.createdOn ? `${body.createdOn}T12:00:00.000Z` : past(0);
  const contact: CrmContact = { id: uid(), name: input.name!, phone, email: input.email ?? null, instagram: input.instagram ?? null, business: input.business || null, businessTypes: input.businessTypes ?? [], city: input.city ?? null, uf: input.uf ?? null, team: null, revenue: null, pains: [], createdAt };
  const id = uid();
  const at = data.stages.find((item) => item.id === body.stageId) ?? data.stages[0];
  const channel = String(body.channel ?? "direto");
  const status = (body.status as CrmDeal["status"]) ?? "aberto";
  data.deals.unshift({ id, contactId: contact.id, contact, funnel: at.funnel, stageId: at.id, furthest: at.position, status, service: (body.service as string) || null, monthCents: Number(body.monthCents) || 0, onceCents: Number(body.onceCents) || 0, months: (body.months as number) ?? null, expectedOn: null, lostReason: null, lostNote: null, closedAt: status === "aberto" ? null : createdAt, stageSince: past(0), touchedAt: past(0), seenAt: past(0), channel, paid: channelInfo(channel).paid, origin: {}, projectId: null, createdAt, ownerId: (body.ownerId as string) ?? null, tagIds: (body.tagIds as string[]) ?? [], chat: null, form: null, activities: [] });
  if (chat) chat.contactId = contact.id;
  const event = (kind: string, text = "", extra = {}) => (state.events[id] ??= []).push({ id: uid(), kind, text, data: extra, memberId: "m1", createdAt: past(0) });
  event("criou", "", { chat: Boolean(chat), imported: Boolean(body.imported) });
  if (body.note) event("nota", String(body.note));
  return { dealId: id, contactId: contact.id, existed: false };
}

const read = (): State => readDemo<State | null>(KEY, null) ?? seed();
export const demoCrm = (): CrmData => { const state = read(); writeDemo(KEY, state); return withUnread(state); };
const withUnread = (state: State): CrmData => ({
  ...state.data, deals: state.data.deals.map((deal) => { const chat = state.chats.find((item) => item.contactId === deal.contactId); return { ...deal, chat: chat ? { id: chat.id, unread: chat.unread, lastAt: chat.lastAt, lastText: chat.lastText, lastMine: chat.lastMine, photoAt: chat.photoAt } : null }; }), unread: state.chats.filter((chat) => chat.unread && !chat.archived && !chat.isGroup).length });

export const crmRequest: SendRequest = async (url, init) => {
  await new Promise((resolve) => window.setTimeout(resolve, 140));
  const state = read();
  const ok = (value: unknown = {}) => { writeDemo(KEY, state); return Response.json(value); };
  const fail = (error: string, status = 400) => Response.json({ error }, { status });
  const post = init?.method === "POST";
  const file = init?.body instanceof FormData ? init.body : null;
  const body = post && !file ? JSON.parse(String(init?.body || "{}")) : {};
  const { pathname, searchParams } = new URL(url, "http://previa");
  const link = (): WhatsappLink => ({ configured: true, online: true, number: "5564900000099", name: "Vizantu (prévia)", receiving: state.receiving, since: past(10), lastAt: past(0), taken: false });

  const agenda = demoAgenda(pathname, searchParams, post, body, state.data.deals.flatMap((deal) => openActivities(deal).flatMap((step) => (step.googleEventId && step.dueTime ? [{ id: step.googleEventId, title: `${step.title} · ${contactTitle(deal.contact)}`, day: step.dueOn, time: step.dueTime, minutes: step.minutes ?? 60, guests: step.guests ?? [] }] : []))));
  if (agenda) return agenda;
  if (pathname === "/api/crm/whatsapp") { if (post) state.receiving = body.action !== "desligar"; return ok(link()); }
  if (pathname === "/api/crm/conversas") {
    if (!post) return ok({ chats: state.chats.map((chat) => ({ ...chat, scheduled: state.data.scheduled.filter((item) => item.chatId === chat.id).length })), replies: state.replies });
    if (body.groups) return ok({ groups: 0 });
    const contact = state.data.deals.find((deal) => deal.contactId === body.contactId)?.contact;
    let chat = state.chats.find((item) => item.contactId === body.contactId);
    if (!chat) { chat = { id: uid(), phone: contact?.phone ?? null, name: contact?.name ?? null, contactId: body.contactId, lastAt: null, lastText: null, lastMine: false, unread: 0, archived: false, pinned: false, ad: null, photoAt: null }; state.chats.push(chat); state.messages[chat.id] = []; }
    return ok({ chatId: chat.id });
  }
  const [, chatId, upload] = pathname.match(/^\/api\/crm\/conversas\/([^/]+)(\/arquivo)?$/) ?? [];
  if (chatId) {
    const chat = state.chats.find((item) => item.id === chatId);
    if (!chat) return fail("Esta conversa não existe mais.", 404);
    const list = state.messages[chatId];
    const waiting = () => state.data.scheduled.filter((item) => item.chatId === chatId);
    if (!post) {
      const [before, search] = [searchParams.get("antes"), searchParams.get("busca")?.toLowerCase()];
      const messages = list.filter((item) => (!before || item.sentAt < before) && (!search || item.text.toLowerCase().includes(search)) && (!searchParams.has("arquivos") || ["imagem", "video", "documento"].includes(item.kind)));
      return ok({ messages, more: false, scheduled: before || search ? [] : waiting() });
    }
    const message = list.find((item) => item.id === body.messageId);
    const push = (kind: MessageKind, text: string, replyTo: unknown, media: CrmMessage["media"] = null) => {
      const quoted = list.find((item) => item.id === replyTo);
      const id = uid();
      list.push({ id, waId: id, mine: true, kind, text, media, memberId: "m1", sentAt: past(0), quoted: quoted ? { wa_id: quoted.waId, kind: quoted.kind, text: quoted.text } : null, reactions: {}, receipt: kind === "nota" ? null : "entregue", edited: false });
      if (kind !== "nota") Object.assign(chat, { lastAt: past(0), lastText: previewOf(kind, text), lastMine: true });
      return id;
    };
    if (upload && file) {
      const item = file.get("file") as File;
      const kind: MessageKind = file.get("voice") || item.type.startsWith("audio/") ? "audio" : item.type.startsWith("image/") ? "imagem" : item.type.startsWith("video/") ? "video" : "documento";
      const id = push(kind, String(file.get("caption") ?? ""), file.get("replyTo"), { mime: item.type, name: item.name, size: item.size, seconds: Number(file.get("seconds")) || undefined, voice: Boolean(file.get("voice")) });
      sent.set(id, URL.createObjectURL(item));
      return ok();
    }
    switch (body.action) {
      case "enviar": push("texto", body.text, body.replyTo); return ok();
      case "nota": push("nota", body.text, null); return ok();
      case "apagarNota": state.messages[chatId] = list.filter((item) => item !== message); return ok();
      case "reagir": message!.reactions = { ...message!.reactions, me: body.emoji || undefined }; return ok();
      case "editar": Object.assign(message!, { text: body.text, edited: true }); return ok();
      case "apagar": Object.assign(message!, { kind: "apagada", text: "", media: null }); return ok();
      case "agendar": {
        const values = { text: body.text, sendAt: body.sendAt, unlessReply: body.unlessReply, state: "agendada", problem: null } as const;
        const old = state.data.scheduled.find((item) => item.id === body.scheduledId);
        if (old) Object.assign(old, values); else state.data.scheduled.push({ id: uid(), chatId, memberId: "m1", ...values } satisfies CrmScheduled);
        return ok();
      }
      case "cancelarAgendada": state.data.scheduled = state.data.scheduled.filter((item) => item.id !== body.scheduledId); return ok();
      case "lida": chat.unread = 0; return ok();
      case "naoLida": chat.unread = 1; return ok();
      case "fixar": chat.pinned = body.pinned; return ok();
      case "arquivar": Object.assign(chat, { archived: body.archived, unread: 0 }); return ok();
      case "historico": return ok({ added: 0 });
    }
    return fail("Não existe na prévia.", 404);
  }
  const { data } = state;
  const dealId = pathname.match(/^\/api\/crm\/([^/]+)$/)?.[1];
  if (dealId) {
    const deal = data.deals.find((item) => item.id === dealId);
    if (!deal) return fail("Este lead não existe mais.", 404);
    const forms = state.forms[dealId] ?? [];
    const detail: CrmDetail = {
      deal, forms, others: data.deals.filter((item) => item.contactId === deal.contactId && item.id !== dealId).map(({ id, ownerId, funnel, status, service, createdAt }) => ({ id, ownerId, funnel, status, service, createdAt })),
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
    case "criar": return ok(create(state, body));
    case "importar": { const made = body.rows.map((row: Record<string, unknown>) => create(state, { ...row, imported: true })); return ok({ created: made.filter((item: { existed: boolean }) => !item.existed).length, existed: made.filter((item: { existed: boolean }) => item.existed).length, problems: [] }); }
    case "lote": writeDemo(KEY, state); { const ids: string[] = body.dealIds.filter((id: string) => body.each.action !== "perder" || data.deals.some((item) => item.id === id && item.status === "aberto")); for (const dealId of ids) await crmRequest(url, { method: "POST", body: JSON.stringify({ ...body.each, dealId }) }); return Response.json({ skipped: body.dealIds.length - ids.length }); }
    case "responsavel": deal!.ownerId = body.ownerId; log(deal!.id, "responsavel", "", { ownerId: body.ownerId }); return ok();
    case "ligacao": log(deal!.id, "ligacao", body.note ?? "", { result: body.result }); return ok();
    case "etiquetar": deal!.tagIds = body.on ? [...new Set([...deal!.tagIds, body.tagId])] : deal!.tagIds.filter((id) => id !== body.tagId); return ok();
    case "salvarEtiqueta": { const values = { name: body.name, color: body.color, icon: body.icon }; const old = data.tags.find((tag) => tag.id === body.tagId); const id = old?.id ?? uid(); if (old) Object.assign(old, values); else data.tags.push({ id, ...values }); return ok({ id }); }
    case "resposta": { const old = state.replies.find((item) => item.id === body.replyId); if (old) Object.assign(old, { title: body.title, text: body.text }); else state.replies.push({ id: uid(), title: body.title, text: body.text }); return ok(); }
    case "apagarResposta": state.replies = state.replies.filter((item) => item.id !== body.replyId); return ok();
    case "visto": deal!.seenAt = past(0); return ok();
    case "mover": if (deal!.funnel !== stage!.funnel) return fail(deal!.funnel === "aquisicao" ? "Para ir para a Recorrência, marque como vendido." : "Para voltar para a Aquisição, marque que perdeu o cliente."); log(deal!.id, "etapa", stage!.name, { from: data.stages.find((item) => item.id === deal!.stageId)?.name, ...(deal!.funnel !== stage!.funnel ? { funnel: stage!.funnel } : {}) }); Object.assign(deal!, { funnel: stage!.funnel, stageId: stage!.id, stageSince: past(0), furthest: deal!.funnel !== stage!.funnel ? stage!.position : Math.max(deal!.furthest, stage!.position), seenAt: deal!.seenAt ?? past(0) }); return ok();
    case "ganhar": {
      const recompra = deal!.funnel === "recorrencia";
      Object.assign(deal!, { status: "ganho", monthCents: body.monthCents, onceCents: body.onceCents, months: body.months, service: body.service || null, closedAt: `${body.closedOn}T15:00:00.000Z` });
      log(deal!.id, "ganhou", recompra ? "Recompra / nova venda" : "", { month: body.monthCents, once: body.onceCents, funnel: deal!.funnel, ...(recompra ? { recompra: true } : {}) });
      const posVenda = data.stages.find((item) => item.funnel === "recorrencia");
      if (posVenda && !data.deals.some((item) => item.contactId === deal!.contactId && item.funnel === "recorrencia" && item.status === "aberto")) {
        const nextId = uid();
        data.deals.unshift({ ...deal!, id: nextId, funnel: "recorrencia", onceCents: 0, stageId: posVenda.id, furthest: posVenda.position, status: "aberto", closedAt: null, lostReason: null, lostNote: null, stageSince: past(0), touchedAt: past(0), seenAt: past(0), createdAt: past(0), activities: [] });
        log(nextId, "entrou", recompra ? "Voltou para Pós-venda após nova venda" : "Passou para Recorrência após venda fechada", { funnel: "recorrencia", fromDealId: deal!.id, recompra });
        return ok({ nextDealId: nextId, nextFunnel: "recorrencia", nextStageName: posVenda.name });
      }
      return ok();
    }
    case "perder": {
      Object.assign(deal!, { status: "perdido", lostReason: body.reason, lostNote: body.note || null, closedAt: past(0) });
      log(deal!.id, "perdeu", body.reason, { funnel: deal!.funnel, note: body.note });
      for (const step of deal!.activities) if (step.googleEventId && !step.doneAt) log(deal!.id, "nota", `${step.title} foi cancelada e os convidados foram avisados.`);
      deal!.activities = deal!.activities.filter((step) => !step.googleEventId || step.doneAt);
      if (deal!.funnel === "recorrencia") {
        const acq = data.stages.filter((item) => item.funnel === "aquisicao");
        const reactivate = acq.find((item) => /reativa/i.test(item.name)) ?? acq[0];
        if (reactivate && !data.deals.some((item) => item.contactId === deal!.contactId && item.funnel === "aquisicao" && item.status === "aberto")) {
          const nextId = uid();
          data.deals.unshift({ ...deal!, id: nextId, funnel: "aquisicao", channel: "reativacao", paid: false, origin: {}, stageId: reactivate.id, furthest: reactivate.position, status: "aberto", closedAt: null, lostReason: null, lostNote: null, stageSince: past(0), touchedAt: past(0), seenAt: past(0), createdAt: past(0), activities: [] });
          log(nextId, "entrou", `Saiu da Recorrência (${body.reason}) · em Reativação`, { funnel: "aquisicao", fromDealId: deal!.id, reativacao: true });
          return ok({ nextDealId: nextId, nextFunnel: "aquisicao", nextStageName: reactivate.name });
        }
      }
      return ok();
    }
    case "reabrir": {
      const open = data.deals.filter((item) => item.contactId === deal!.contactId && item.id !== deal!.id && item.status === "aberto");
      const untouched = open.every((item) => state.events[item.id]?.length === 1 && state.events[item.id][0].data.fromDealId === deal!.id && !item.activities.length);
      if (!untouched) return fail(`Esta pessoa já está em aberto na ${funnelLabel(open[0].funnel)}. Continue por lá.`);
      data.deals = data.deals.filter((item) => !open.includes(item));
      Object.assign(deal!, { status: "aberto", lostReason: null, lostNote: null, closedAt: null, stageSince: past(0) }); log(deal!.id, "reabriu"); return ok();
    }
    case "editarNegocio": Object.assign(deal!, body.patch); return ok();
    case "editarContato": for (const item of data.deals) if (item.contactId === body.contactId) Object.assign(item.contact, body.patch, "phone" in body.patch ? { phone: normalizePhone(body.patch.phone) } : {}); return ok();
    case "etiquetas": deal!.tagIds = body.tagIds; return ok();
    case "apagarEtiqueta": data.tags = data.tags.filter((tag) => tag.id !== body.tagId); for (const item of data.deals) item.tagIds = item.tagIds.filter((id) => id !== body.tagId); return ok();
    case "nota": log(deal!.id, "nota", body.text); return ok();
    case "editarNota": for (const id of Object.keys(state.events)) state.events[id] = state.events[id].map((event) => (event.id === body.eventId ? { ...event, text: String(body.text) } : event)); return ok();
    case "apagarNota": for (const id of Object.keys(state.events)) state.events[id] = state.events[id].filter((event) => event.id !== body.eventId); return ok();
    case "atividade": {
      const old = deal!.activities.find((item) => item.id === body.activityId);
      const values: Omit<CrmActivity, "id" | "dealId" | "doneAt"> = { kind: body.kind, title: body.title, dueOn: body.dueOn, dueTime: body.dueTime };
      // Como no servidor: sem horário não há evento, e arrastar de dia não muda o convite.
      const invite = body.kind === "reuniao" && body.dueTime && (body.meeting ? body.meeting.invite : old?.googleEventId);
      const eventId = invite ? old?.googleEventId ?? uid() : null;
      Object.assign(values, { minutes: body.kind === "reuniao" ? body.meeting?.minutes ?? old?.minutes ?? 60 : null, guests: body.kind === "reuniao" ? body.meeting?.guests ?? old?.guests ?? [] : [], googleEventId: eventId, googleMemberId: eventId && "m1", meetUrl: eventId && demoMeet(eventId) });
      if (eventId && typeof body.meeting?.team === "boolean") demoShare(eventId, body.meeting.team);
      if (old) Object.assign(old, values); else deal!.activities.push({ id: uid(), dealId: deal!.id, doneAt: null, ...values });
      return ok();
    }
    case "concluir": { const step = deal!.activities.find((item) => item.id === body.activityId)!; step.doneAt = body.done === false ? null : past(0); if (step.doneAt) log(deal!.id, "fez", step.title, { kind: step.kind }); return ok(); }
    case "apagarAtividade": deal!.activities = deal!.activities.filter((item) => item.id !== body.activityId); return ok();
    case "funil": {
      const target: CrmFunnel = body.funnel === "recorrencia" ? "recorrencia" : "aquisicao";
      const next: CrmStage[] = body.stages.map((item: { id?: string; name: string; chance: number; staleDays: number | null; color: CrmStage["color"]; icon: CrmStage["icon"] }, index: number) => ({ ...item, id: item.id ?? uid(), funnel: target, position: index + 1 }));
      const kept = data.stages.filter((item) => item.funnel !== target);
      for (const item of data.deals) if (item.funnel === target && !next.some((one) => one.id === item.stageId)) item.stageId = next[0].id;
      data.stages = target === "aquisicao" ? [...next, ...kept] : [...kept, ...next];
      data.settings = { lostReasons: body.lostReasons.filter(Boolean), goalCents: body.goalCents, defaultOwnerId: body.defaultOwnerId };
      return ok();
    }
    case "projeto": return fail("Na prévia o projeto não é criado.");
    case "apagar": data.deals = data.deals.filter((item) => item.id !== body.dealId); return ok();
  }
  return fail("Não existe na prévia.", 404);
};
