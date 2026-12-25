export type CrmStage = { id: string; name: string; position: number; chance: number; staleDays: number | null };
export type TagColor = "violet" | "green" | "amber" | "red" | "blue" | "gray";
export type CrmTag = { id: string; name: string; color: TagColor };
export type DealStatus = "aberto" | "ganho" | "perdido";
export type ActivityKind = "tarefa" | "whatsapp" | "ligacao" | "reuniao" | "email";

export type CrmContact = {
  id: string; name: string; phone: string | null; email: string | null; instagram: string | null;
  business: string | null; businessTypes: string[]; city: string | null; uf: string | null;
  team: string | null; revenue: string | null; pains: string[]; createdAt: string;
};

/** O que veio no endereço quando a pessoa entrou no site. */
export type Origin = Partial<Record<"utm_source" | "utm_medium" | "utm_campaign" | "utm_content" | "utm_term" | "fbclid" | "gclid" | "ttclid" | "referrer" | "pagina_entrada", string>>;

export type CrmActivity = { id: string; dealId: string; kind: ActivityKind; title: string; dueOn: string; dueTime: string | null; doneAt: string | null };

export type FormState = "parcial" | "completo" | "desistiu";
export type CrmForm = {
  id: string; version: string; state: FormState; step: number; total: number; stepId: string | null;
  answers: Record<string, unknown>; channel: string; paid: boolean; origin: Origin; page: string | null; createdAt: string;
};

export type CrmDeal = {
  id: string; contactId: string; contact: CrmContact; stageId: string; furthest: number; status: DealStatus;
  service: string | null; monthCents: number; onceCents: number; months: number | null; expectedOn: string | null;
  lostReason: string | null; lostNote: string | null; closedAt: string | null;
  stageSince: string; touchedAt: string; seenAt: string | null;
  channel: string; paid: boolean; origin: Origin; projectId: string | null; createdAt: string;
  tagIds: string[];
  form: Pick<CrmForm, "state" | "step" | "total" | "version"> | null;
  activities: CrmActivity[];
};

export type CrmEvent = { id: string; kind: string; text: string; data: Record<string, unknown>; memberId: string | null; createdAt: string };
export type CrmConsent = { id: string; text: string; policy: string | null; policyVersion: string | null; acceptedAt: string | null; place: string | null; page: string | null; browser: string | null; ip: string | null; receivedAt: string };

export type CrmData = {
  stages: CrmStage[]; deals: CrmDeal[]; tags: CrmTag[];
  settings: { lostReasons: string[]; goalCents: number };
  unread: number;
};
export type CrmDetail = { deal: CrmDeal; others: { id: string; status: DealStatus; service: string | null; createdAt: string }[]; forms: CrmForm[]; consents: CrmConsent[]; events: CrmEvent[]; chatId: string | null };

export type MessageKind = "texto" | "imagem" | "video" | "audio" | "documento" | "figurinha" | "contato" | "local" | "outro" | "apagada";
export type CrmMessage = { id: string; mine: boolean; kind: MessageKind; text: string; media: { mime?: string; name?: string; seconds?: number; voice?: boolean } | null; memberId: string | null; sentAt: string };
export type CrmAd = { title?: string; body?: string; url?: string; sourceId?: string; clid?: string; app?: string };
export type CrmChat = { id: string; phone: string | null; name: string | null; contactId: string | null; lastAt: string | null; lastText: string | null; lastMine: boolean; unread: number; archived: boolean; ad: CrmAd | null };

/** Situação do número: se responde, qual é e se as mensagens chegam aqui. */
export type WhatsappLink = {
  configured: boolean; online: boolean; number: string | null; name: string | null;
  receiving: boolean; since: string | null; lastAt: string | null;
  /** Outro sistema já recebe as mensagens deste número. */
  taken: boolean; problem?: string;
  /** Quem recebe junto, pelo webhook do número. Só o nome do site. */
  other?: string | null;
};
