import { bodyOf, crmRoute } from "@/lib/crm/route";
import { CrmInputError, linkWhatsapp, unlinkWhatsapp, whatsappLink } from "@/lib/crm/storage";
import { publicOrigin } from "@/lib/crm/site";

export const dynamic = "force-dynamic";
const addressOf = (request: Request) => {
  const origin = publicOrigin(request);
  return origin ? `${origin}/api/webhooks/whatsapp` : null;
};
export const GET = (request: Request) => crmRoute("ver a ligação com o WhatsApp", () => whatsappLink(addressOf(request)));
export const POST = (request: Request) =>
  crmRoute("mudar a ligação com o WhatsApp", async () => {
    const body = await bodyOf(request);
    const address = addressOf(request);
    if (!address) throw new CrmInputError("Ligue pelo endereço publicado do sistema.");
    if (body.action === "desligar") await unlinkWhatsapp(address);
    else await linkWhatsapp(address, body.replace === true);
    return whatsappLink(address);
  });
