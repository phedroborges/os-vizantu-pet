import { bodyOf, crmRoute } from "@/lib/crm/route";
import { loadMessages, mutateChat } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export const GET = (request: Request, { params }: Context) =>
  crmRoute("abrir a conversa", async () => {
    const query = new URL(request.url).searchParams;
    return loadMessages((await params).id, { before: query.get("antes") ?? undefined, search: query.get("busca")?.trim() || undefined, files: query.has("arquivos") });
  });
export const POST = (request: Request, { params }: Context) =>
  crmRoute("enviar a mensagem", async (user) => mutateChat((await params).id, await bodyOf(request), user.id));
