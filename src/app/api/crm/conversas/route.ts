import { checkContact, visibleChats } from "@/lib/crm/access";
import { bodyOf, crmRoute } from "@/lib/crm/route";
import { chatFor, listChats, syncGroups } from "@/lib/crm/storage";
import { seesAll } from "@/lib/crm/visible";

export const dynamic = "force-dynamic";
export const GET = () => crmRoute("abrir as conversas", async (user) => visibleChats(user, await listChats()));
/** Abre a conversa de um lead, criando se ele nunca escreveu, ou atualiza a lista de grupos. */
export const POST = (request: Request) => crmRoute("abrir a conversa", async (user) => {
  const body = await bodyOf(request);
  if (body.groups) return seesAll(user.role) ? syncGroups() : { groups: 0 };
  await checkContact(user, body.contactId);
  return { chatId: await chatFor(body.contactId) };
});
