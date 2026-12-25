import type { LookColor, StageIconId, TagIconId } from "./looks";

export type CrmFunnel = "aquisicao" | "recorrencia";
export const CRM_FUNNELS: { id: CrmFunnel; label: string; hint: string }[] = [
  { id: "aquisicao", label: "Aquisição", hint: "Novos leads e reativação de ex-clientes até fechar venda." },
  { id: "recorrencia", label: "Recorrência", hint: "Clientes ativos: pós-venda, relacionamento, oferta e recompra." },
];

export type CrmStage = { id: string; funnel: CrmFunnel; name: string; position: number; chance: number; staleDays: number | null; color: LookColor; icon: StageIconId };
export type CrmTag = { id: string; name: string; color: LookColor; icon: TagIconId };
export type DealStatus = "aberto" | "ganho" | "perdido";
export type ActivityKind = "tarefa" | "whatsapp" | "ligacao" | "reuniao" | "email";

export type CrmContact = {
  id: string; name: string; phone: string | null; email: string | null; instagram: string | null;
  business: string | null; businessTypes: string[]; city: string | null; uf: string | null;
  team: string | null; revenue: string | null; pains: string[]; createdAt: string;
};

/** O que veio no endereço quando a pessoa entrou no site. */
export type Origin = Partial<Record<"utm_source" | "utm_medium" | "utm_campaign" | "utm_content" | "utm_term" | "fbclid" | "gclid" | "ttclid" | "referrer" | "pagina_entrada" | /** O aplicativo em que o site foi aberto. */ "app", string>>;

export type CrmActivity = {
  id: string; dealId: string; kind: ActivityKind; title: string; dueOn: string; dueTime: string | null; doneAt: string | null;
  /** Só a reunião: quanto dura, quem foi convidado e o evento dela no Google. */
  minutes?: number | null; guests?: string[]; meetUrl?: string | null; googleEventId?: string | null; googleMemberId?: string | null;
};

export type FormState = "parcial" | "completo" | "desistiu";
export type CrmForm = {
  id: string; version: string; state: FormState; step: number; total: number; stepId: string | null;
  answers: Record<string, unknown>; channel: string; paid: boolean; origin: Origin; page: string | null; createdAt: string;
};

export type CrmDeal = {
  id: string; contactId: string; contact: CrmContact; funnel: CrmFunnel; stageId: string; furthest: number; status: DealStatus;
  service: string | null; monthCents: number; onceCents: number; months: number | null; expectedOn: string | null;
  lostReason: string | null; lostNote: string | null; closedAt: string | null;
  stageSince: string; touchedAt: string; seenAt: string | null;
  channel: string; paid: boolean; origin: Origin; projectId: string | null; createdAt: string;
  ownerId: string | null;
  tagIds: string[];
  /** A conversa dele no WhatsApp, se já existe. */
  chat: Pick<CrmChat, "id" | "unread" | "lastAt" | "lastText" | "lastMine" | "photoAt"> | null;
  form: Pick<CrmForm, "state" | "step" | "total" | "version"> | null;
  activities: CrmActivity[];
};

export type CrmEvent = { id: string; kind: string; text: string; data: Record<string, unknown>; memberId: string | null; createdAt: string };
export type CrmConsent = { id: string; text: string; policy: string | null; policyVersion: string | null; acceptedAt: string | null; place: string | null; page: string | null; browser: string | null; ip: string | null; receivedAt: string };

export type CrmData = {
  stages: CrmStage[]; deals: CrmDeal[]; tags: CrmTag[];
  settings: { lostReasons: string[]; goalCents: number; defaultOwnerId: string | null };
  unread: number;
  /** Mensagens agendadas que ainda não saíram, de todas as conversas. */
  scheduled: CrmScheduled[];
};
export type CrmDetail = { deal: CrmDeal; others: { id: string; ownerId: string | null; funnel: CrmFunnel; status: DealStatus; service: string | null; createdAt: string }[]; forms: CrmForm[]; consents: CrmConsent[]; events: CrmEvent[]; chatId: string | null };

export type MessageKind = "texto" | "imagem" | "video" | "audio" | "documento" | "figurinha" | "contato" | "local" | "outro" | "apagada" | "nota";
export type MessageMedia = { mime?: string; name?: string; seconds?: number; voice?: boolean; size?: number };
/** A mensagem que esta responde. O id é o do WhatsApp. */
export type Quoted = { wa_id: string; kind: MessageKind; text: string; /** No grupo, o código de quem escreveu a mensagem citada. */ author?: string };
export type CrmMessage = {
  id: string; waId: string; mine: boolean; kind: MessageKind; text: string; media: MessageMedia | null; memberId: string | null; sentAt: string;
  quoted: Quoted | null; /** `me` é a nossa. Na conversa individual a outra é `them`; no grupo, uma por pessoa. */
  reactions: Record<string, string | undefined>; receipt: "entregue" | "lida" | null; edited: boolean;
  /** Quem escreveu, só em grupo. */
  authorJid?: string | null; authorName?: string | null; authorPhone?: string | null;
};
export type CrmAd = { title?: string; body?: string; url?: string; sourceId?: string; clid?: string; app?: string };
export type CrmChat = { id: string; phone: string | null; name: string | null; contactId: string | null; lastAt: string | null; lastText: string | null; lastMine: boolean; unread: number; archived: boolean; pinned: boolean; ad: CrmAd | null; photoAt: string | null; /** Há mensagem agendada. */ scheduled?: number; isGroup?: boolean; /** O cliente que usa este grupo. */ client?: { id: string; name: string } | null };
export type CrmScheduled = { id: string; chatId: string; text: string; sendAt: string; state: "agendada" | "enviando" | "enviada" | "falhou" | "cancelada"; unlessReply: boolean; problem: string | null; memberId: string | null };
export type CrmReply = { id: string; title: string; text: string };

/** Situação do número: se responde, qual é e se as mensagens chegam aqui. */
export type WhatsappLink = {
  configured: boolean; online: boolean; number: string | null; name: string | null;
  receiving: boolean; since: string | null; lastAt: string | null;
  /** Outro sistema já recebe as mensagens deste número. */
  taken: boolean; problem?: string;
  /** Quem recebe junto, pelo webhook do número. Só o nome do site. */
  other?: string | null;
};
