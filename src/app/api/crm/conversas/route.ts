import { bodyOf, crmRoute } from "@/lib/crm/route";
import { chatFor, listChats } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
export const GET = () => crmRoute("abrir as conversas", async () => ({ chats: await listChats() }));
/** Abre a conversa de um lead, criando se ele nunca escreveu. */
export const POST = (request: Request) => crmRoute("abrir a conversa", async () => ({ chatId: await chatFor((await bodyOf(request)).contactId) }));
