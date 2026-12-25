"use client";
// O que toda tela do CRM precisa ter à mão: os dados, quem está na equipe e as
// ações que abrem outra parte do sistema.
import { createContext, useContext } from "react";
import type { CrmChat, CrmData, CrmDeal, CrmFunnel, WhatsappLink } from "@/lib/crm/types";
import type { SendRequest } from "@/lib/send-request";
import type { UserRole } from "@/lib/types";

/** Manda uma mudança e recarrega. Devolve o que o servidor respondeu, ou o problema em texto. */
export type Act = (body: Record<string, unknown>) => Promise<{ error?: string; [key: string]: unknown }>;
export type CrmMember = { id: string; name: string; avatarUrl?: string | null; active: boolean; role: UserRole };
/** Onde moram a foto do contato e o arquivo da mensagem. A prévia usa os dela. */
export type CrmFiles = { photo: (chatId: string) => string; media: (messageId: string, download?: boolean) => string };
export const serverFiles: CrmFiles = { photo: (id) => `/api/crm/foto/${id}`, media: (id, download) => `/api/crm/midia/${id}${download ? "?baixar=1" : ""}` };

export type CrmTools = {
  data: CrmData; act: Act; request: SendRequest; reload: () => Promise<void>; members: CrmMember[]; me: string; /** É o dono: vê todos os leads e ajusta o CRM. */ full: boolean; base: string; today: string; files: CrmFiles; link: WhatsappLink | null;
  /** A barra lateral com o lead. */
  peek: (dealId: string) => void;
  /** A mesma barra, já nas tarefas do lead. */
  tasks: (dealId: string) => void;
  /** A ficha inteira. */
  open: (dealId: string) => void;
  talk: (chatId: string) => void;
  /** Conversa do contato, criada se ainda não existe. */
  talkTo: (deal: CrmDeal) => void;
  win: (deal: CrmDeal) => void; lose: (deal: CrmDeal) => void; schedule: (deal: CrmDeal, day?: string, title?: string) => void;
  /** Coloca quem escreveu no funil, na hora. Os dados são preenchidos na barra lateral. */
  enroll: (chat: CrmChat) => Promise<void>;
  register: (from?: { stageId?: string; funnel?: CrmFunnel; talk?: boolean }) => void; adjust: () => void;
  /** Aviso curto no rodapé, com um botão de desfazer quando dá. */
  say: (text: string, undo?: () => void) => void;
};
const Context = createContext<CrmTools | null>(null);
export const CrmProvider = Context.Provider;
export function useCrm(): CrmTools {
  const tools = useContext(Context);
  if (!tools) throw new Error("O CRM não foi montado.");
  return tools;
}
