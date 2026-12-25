import { checkChat } from "@/lib/crm/access";
import { crmRoute } from "@/lib/crm/route";
import { chatPhoto } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
/** A foto do perfil de quem conversa. Quem não tem recebe 404 guardado por um
 * dia no navegador, para a lista não perguntar de novo a cada abertura. */
export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  crmRoute("abrir a foto", async (user) => {
    await checkChat(user, (await params).id);
    const photo = await chatPhoto((await params).id).catch((error) => { console.warn("[crm] foto:", error); return "depois" as const; });
    if (!photo || photo === "depois") return new Response(null, { status: 404, headers: { "Cache-Control": photo ? "no-store" : "private, max-age=86400" } });
    return new Response(new Uint8Array(photo.bytes), { headers: { "Content-Type": /^image\/(jpeg|png|webp)$/.test(photo.mime) ? photo.mime : "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400" } });
  });
