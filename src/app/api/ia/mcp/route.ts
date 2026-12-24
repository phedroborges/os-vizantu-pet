import { NextRequest, NextResponse } from "next/server";
import { handleMcp } from "@/lib/knowledge/mcp";
import { connectionAccess } from "@/lib/knowledge/service";
import { connectionByKey } from "@/lib/knowledge/store";

// A chave vem no cabeçalho, nunca no endereço: endereço fica em registro de
// servidor e em histórico.
const MAX_BYTES = 64 * 1024;
const PER_MINUTE = 60;
const ORIGINS = ["https://claude.ai", "https://claude.com", "https://chatgpt.com"];
const isAllowedOrigin = (origin: string, ownOrigin: string) =>
  origin === ownOrigin || ORIGINS.includes(origin) || /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin);

// ponytail: conta por processo. Com mais de um servidor, levar para o banco.
const usage = new Map<string, { until: number; count: number }>();
function tooMany(id: string): boolean {
  const now = Date.now();
  for (const [key, entry] of usage) if (entry.until <= now) usage.delete(key);
  const entry = usage.get(id) ?? { until: now + 60_000, count: 0 };
  usage.set(id, { ...entry, count: entry.count + 1 });
  return entry.count >= PER_MINUTE;
}

const reply = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  new NextResponse(body === undefined ? null : JSON.stringify(body), { status, headers: { "Cache-Control": "no-store", ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers } });
const failure = (status: number, code: number, message: string, headers?: Record<string, string>) => reply(status, { jsonrpc: "2.0", id: null, error: { code, message } }, headers);

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, request.nextUrl.origin)) return failure(403, -32600, "Origem não permitida.");
  try {
    const key = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    const connection = key ? await connectionByKey(key) : undefined;
    const access = connection && (await connectionAccess(connection));
    if (!connection || !access) return failure(401, -32001, "Chave inválida ou desligada.", { "WWW-Authenticate": "Bearer" });
    if (tooMany(connection.id)) return failure(429, -32002, "Muitos pedidos em um minuto. Tente de novo daqui a pouco.", { "Retry-After": "60" });
    const raw = await request.text();
    if (raw.length > MAX_BYTES) return failure(413, -32600, "Pedido grande demais.");
    let message: unknown;
    try {
      message = JSON.parse(raw);
    } catch {
      return failure(400, -32700, "O pedido não é um JSON válido.");
    }
    if (!message || typeof message !== "object" || Array.isArray(message)) return failure(400, -32600, "Envie um pedido por vez.");
    const { status, body } = await handleMcp(message, request.headers, access);
    return reply(status, body);
  } catch (error) {
    console.error("[ia] falha ao responder uma conexão:", error);
    return failure(500, -32603, "O sistema não conseguiu responder agora.");
  }
}

const notAllowed = () => reply(405, undefined, { Allow: "POST" });
export { notAllowed as GET, notAllowed as DELETE };
