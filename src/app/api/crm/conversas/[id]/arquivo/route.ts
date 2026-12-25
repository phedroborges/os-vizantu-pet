import { checkChat } from "@/lib/crm/access";
import { crmRoute } from "@/lib/crm/route";
import { CrmInputError, sendFile } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  crmRoute("enviar o arquivo", async (user) => {
    // Recusa antes de ler: o corpo inteiro iria para a memória.
    if (Number(request.headers.get("content-length")) > 27 * 1024 * 1024) throw new CrmInputError("O arquivo passa de 25 MB. Mande um link.");
    await checkChat(user, (await params).id);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new CrmInputError("Escolha um arquivo.");
    const field = (name: string) => { const value = form!.get(name); return typeof value === "string" && value ? value : undefined; };
    return sendFile((await params).id, file, { caption: field("caption"), replyTo: field("replyTo"), seconds: Number(field("seconds")), voice: field("voice") === "1" }, user.id);
  });
