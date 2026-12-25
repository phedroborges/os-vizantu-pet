import type { UserRole } from "../types";
import type { CrmData } from "./types";

// O dono vê o CRM inteiro. Quem mais entra vê só o que atende: os leads em que é
// responsável, a conversa deles e a agenda deles. A regra mora aqui.

export type Viewer = { id: string; role: UserRole };
export const seesAll = (role: UserRole) => role === "dono";
type Owned = { ownerId: string | null; status: string };

/** A conversa é de quem está com o atendimento aberto. Se ninguém está, de quem
 * já atendeu. Passar um cliente para outra pessoa leva a conversa junto. */
export function attends(deals: Owned[], memberId: string): boolean {
  const open = deals.filter((deal) => deal.status === "aberto");
  return (open.length ? open : deals).some((deal) => deal.ownerId === memberId);
}

export function visibleCrm(data: CrmData, viewer: Viewer): CrmData {
  if (seesAll(viewer.role)) return data;
  const byContact = Map.groupBy(data.deals, (deal) => deal.contactId);
  const deals = data.deals.filter((deal) => deal.ownerId === viewer.id)
    .map((deal) => (attends(byContact.get(deal.contactId)!, viewer.id) ? deal : { ...deal, chat: null }));
  const chats = new Map(deals.flatMap(({ chat }) => (chat ? [[chat.id, chat.unread]] : [])));
  return {
    ...data, deals, settings: { ...data.settings, goalCents: 0, defaultOwnerId: null },
    unread: [...chats.values()].filter((count) => count > 0).length, scheduled: data.scheduled.filter((item) => chats.has(item.chatId)),
  };
}
