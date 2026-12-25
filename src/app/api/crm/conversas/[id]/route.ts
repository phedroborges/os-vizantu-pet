import { bodyOf, crmRoute } from "@/lib/crm/route";
import { loadMessages, mutateChat } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export const GET = (request: Request, { params }: Context) =>
  crmRoute("abrir a conversa", async () => loadMessages((await params).id, new URL(request.url).searchParams.get("antes") ?? undefined));
export const POST = (request: Request, { params }: Context) =>
  crmRoute("enviar a mensagem", async (user) => mutateChat((await params).id, await bodyOf(request), user.id));
