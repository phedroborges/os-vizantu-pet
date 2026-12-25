import { bodyOf, crmRoute } from "@/lib/crm/route";
import { CrmInputError, linkWhatsapp, unlinkWhatsapp, whatsappLink } from "@/lib/crm/storage";
import { publicOrigin } from "@/lib/crm/site";

export const dynamic = "force-dynamic";
export const GET = () => crmRoute("ver a ligação com o WhatsApp", whatsappLink);
export const POST = (request: Request) =>
  crmRoute("mudar a ligação com o WhatsApp", async () => {
    const body = await bodyOf(request);
    if (body.action === "desligar") await unlinkWhatsapp();
    else {
      const origin = publicOrigin(request);
      if (!origin) throw new CrmInputError("Ligue pelo endereço publicado do sistema.");
      await linkWhatsapp(`${origin}/api/webhooks/whatsapp`, body.replace === true);
    }
    return whatsappLink();
  });
