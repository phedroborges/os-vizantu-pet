import { bodyOf, crmRoute } from "@/lib/crm/route";
import { loadCrm, mutateCrm } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
export const GET = () => crmRoute("abrir o CRM", loadCrm);
export const POST = (request: Request) => crmRoute("salvar no CRM", async (user) => mutateCrm(await bodyOf(request), user.id));
