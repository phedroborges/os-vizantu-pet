import { NextResponse } from "next/server";
import { checkMessage } from "@/lib/crm/access";
import { crmRoute } from "@/lib/crm/route";
import { loadMedia } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
/** O arquivo vem de fora: só imagem, áudio e vídeo abrem na página. O resto baixa. */
const OPENS = /^(image\/(png|jpe?g|webp|gif)|audio\/[\w.+-]+|video\/(mp4|webm|3gpp))$/;
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  crmRoute("abrir o arquivo", async (user) => {
    await checkMessage(user, (await params).id);
    const file = await loadMedia((await params).id).catch((error) => { console.warn("[crm] arquivo da mensagem:", error); return null; });
    if (!file) return NextResponse.json({ error: "Este arquivo não está mais disponível. Abra no celular." }, { status: 404 });
    const opens = OPENS.test(file.mime);
    const headers: Record<string, string> = {
      "Content-Type": opens ? file.mime : "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400", "Accept-Ranges": "bytes",
      "Content-Disposition": `${opens && !new URL(request.url).searchParams.has("baixar") ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name || "arquivo")}`,
    };
    // O Safari só toca áudio e vídeo de quem entrega em pedaços.
    const size = file.bytes.length;
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
    if (!range || (!range[1] && !range[2])) return new Response(new Uint8Array(file.bytes), { headers });
    const from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const to = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(new Uint8Array(file.bytes.subarray(from, to + 1)), { status: 206, headers: { ...headers, "Content-Range": `bytes ${from}-${to}/${size}` } });
  });
