import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { hookSecret, receiveHook } from "@/lib/crm/storage";

// O serviço de WhatsApp avisa aqui cada mensagem. Só vale o aviso assinado com
// o segredo que o próprio sistema criou ao ligar o número (ver linkWhatsapp).
export const dynamic = "force-dynamic";
const MAX = 3_000_000;
const FRESH_MS = 15 * 60_000;

let cached: { secret: string | null; at: number } | null = null;
async function secret(): Promise<string | null> {
  if (cached?.secret && Date.now() - cached.at < 30_000) return cached.secret;
  cached = { secret: await hookSecret(), at: Date.now() };
  return cached.secret;
}
function matches(key: string, stamp: string, raw: string, given: string): boolean {
  const right = Buffer.from("sha256=" + createHmac("sha256", key).update(`${stamp}.${raw}`).digest("hex"));
  const sent = Buffer.from(given);
  return right.length === sent.length && timingSafeEqual(right, sent);
}

export async function POST(request: Request) {
  const stamp = request.headers.get("x-stevo-timestamp") ?? "";
  const given = request.headers.get("x-stevo-signature") ?? "";
  const at = /^\d+$/.test(stamp) ? Number(stamp) * (Number(stamp) < 1e12 ? 1000 : 1) : Date.parse(stamp);
  if (!given || !Number.isFinite(at) || Math.abs(Date.now() - at) > FRESH_MS) return new NextResponse(null, { status: 401 });
  const raw = await request.text();
  if (raw.length > MAX) return new NextResponse(null, { status: 413 });
  try {
    let key = await secret();
    if (key && !matches(key, stamp, raw, given)) { cached = null; key = await secret(); }
    if (!key || !matches(key, stamp, raw, given)) return new NextResponse(null, { status: 401 });
    await receiveHook(JSON.parse(raw));
    return NextResponse.json({ ok: true });
  } catch (error) {
    // 5xx faz o serviço tentar de novo; o que não dá para ler não melhora tentando.
    console.error("[crm] aviso do WhatsApp:", error);
    return new NextResponse(null, { status: error instanceof SyntaxError ? 400 : 500 });
  }
}
