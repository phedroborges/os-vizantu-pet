import { checkCrm, checkNewLead } from "@/lib/crm/access";
import { normalizePhone, phoneKey } from "@/lib/crm/phone";
import { bodyOf, crmRoute } from "@/lib/crm/route";
import { loadCrm, mutateCrm } from "@/lib/crm/storage";
import { visibleCrm } from "@/lib/crm/visible";

export const dynamic = "force-dynamic";
export const GET = () => crmRoute("abrir o CRM", async (user) => visibleCrm(await loadCrm(), user));
export const POST = (request: Request) => crmRoute("salvar no CRM", async (user) => {
  const body = await checkCrm(user, await bodyOf(request));
  if (body.action === "criar" || body.action === "editarContato") {
    const phone = normalizePhone(((body.contact ?? body.patch) as { phone?: unknown } | undefined)?.phone);
    await checkNewLead(user, phone && phoneKey(phone));
  }
  return mutateCrm(body, user.id);
});
