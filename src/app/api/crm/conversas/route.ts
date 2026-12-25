import { bodyOf, crmRoute } from "@/lib/crm/route";
import { chatFor, listChats, syncGroups } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
export const GET = () => crmRoute("abrir as conversas", listChats);
/** Abre a conversa de um lead, criando se ele nunca escreveu, ou atualiza a lista de grupos. */
export const POST = (request: Request) => crmRoute("abrir a conversa", async () => {
  const body = await bodyOf(request);
  return body.groups ? syncGroups() : { chatId: await chatFor(body.contactId) };
});
