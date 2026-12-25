import { visibleLink } from "@/lib/crm/access";
import { bodyOf, crmRoute } from "@/lib/crm/route";
import { CrmInputError, linkWhatsapp, unlinkWhatsapp, whatsappLink } from "@/lib/crm/storage";
import { publicOrigin } from "@/lib/crm/site";
import { seesAll } from "@/lib/crm/visible";

export const dynamic = "force-dynamic";
const addressOf = (request: Request) => {
  const origin = publicOrigin(request);
  return origin ? `${origin}/api/webhooks/whatsapp` : null;
};
export const GET = (request: Request) => crmRoute("ver a ligação com o WhatsApp", async (user) => visibleLink(user, await whatsappLink(addressOf(request))));
export const POST = (request: Request) =>
  crmRoute("mudar a ligação com o WhatsApp", async (user) => {
    if (!seesAll(user.role)) throw new CrmInputError("Só o dono pode mudar a ligação com o WhatsApp.");
    const body = await bodyOf(request);
    const address = addressOf(request);
    if (!address) throw new CrmInputError("Ligue pelo endereço publicado do sistema.");
    if (body.action === "desligar") await unlinkWhatsapp(address);
    else await linkWhatsapp(address, body.replace === true);
    return whatsappLink(address);
  });
