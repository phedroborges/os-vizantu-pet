import { NextResponse } from "next/server";
import { crmRoute } from "@/lib/crm/route";
import { loadMedia } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
/** O arquivo vem de fora: só imagem, áudio e vídeo abrem na página. O resto baixa. */
const OPENS = /^(image\/(png|jpe?g|webp|gif)|audio\/[\w.+-]+|video\/(mp4|webm|3gpp))$/;
export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  crmRoute("abrir o arquivo", async () => {
    const file = await loadMedia((await params).id).catch((error) => { console.warn("[crm] arquivo da mensagem:", error); return null; });
    if (!file) return NextResponse.json({ error: "Este arquivo não está mais disponível. Abra no celular." }, { status: 404 });
    const opens = OPENS.test(file.mime);
    return new Response(new Uint8Array(file.bytes), { headers: {
      "Content-Type": opens ? file.mime : "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600",
      "Content-Disposition": `${opens ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name || "arquivo")}`,
    } });
  });
