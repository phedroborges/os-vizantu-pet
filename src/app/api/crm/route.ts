import { checkCrm, checkNewLead } from "@/lib/crm/access";
import { closeDeals, closesDeals, removeStep, saveStep } from "@/lib/crm/meeting";
import { normalizePhone, phoneKey } from "@/lib/crm/phone";
import { bodyOf, crmRoute } from "@/lib/crm/route";
import { CrmInputError, loadCrm, mutateCrm } from "@/lib/crm/storage";
import { visibleCrm } from "@/lib/crm/visible";

export const dynamic = "force-dynamic";
export const GET = () => crmRoute("abrir o CRM", async (user) => visibleCrm(await loadCrm(), user));
export const POST = (request: Request) => crmRoute("salvar no CRM", async (user) => {
  const body = await checkCrm(user, await bodyOf(request));
  if (body.action === "criar" || body.action === "editarContato") {
    const phone = normalizePhone(((body.contact ?? body.patch) as { phone?: unknown } | undefined)?.phone);
    await checkNewLead(user, phone && phoneKey(phone));
  }
  if (body.action === "atividade") {
    if ((body.meeting as { team?: unknown } | undefined)?.team !== undefined && user.role !== "dono") throw new CrmInputError("Só o dono marca uma reunião para a equipe toda.");
    return saveStep(body, user.id);
  }
  if (body.action === "apagarAtividade") return removeStep(body, user.id);
  if (closesDeals(body)) return closeDeals(body, user.id);
  return mutateCrm(body, user.id);
});
