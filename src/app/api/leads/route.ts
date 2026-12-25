import { NextRequest, NextResponse } from "next/server";
import { limiter, MAX_BODY, readForm, SITES } from "@/lib/crm/form";
import { callerIp } from "@/lib/crm/site";
import { receiveForm } from "@/lib/crm/storage";

// Endereço público: é para cá que os formulários do site mandam o lead. Só
// recebe, nunca devolve nada do que está guardado.
export const dynamic = "force-dynamic";
const allow = limiter(300, 10 * 60_000);

function headers(request: NextRequest): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  return SITES.includes(origin) ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", Vary: "Origin" } : { Vary: "Origin" };
}
export const OPTIONS = (request: NextRequest) => new NextResponse(null, { status: 204, headers: headers(request) });

export async function POST(request: NextRequest) {
  const cors = headers(request);
  const answer = (status: number, error?: string) => NextResponse.json(error ? { error } : { ok: true }, { status, headers: cors });
  if (!cors["Access-Control-Allow-Origin"]) return answer(403, "Origem não autorizada.");
  const ip = callerIp(request);
  if (!allow(ip ?? "sem-ip")) return answer(429, "Muitos envios. Tente daqui a pouco.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return answer(413, "Envio grande demais.");
  const raw = await request.text();
  if (raw.length > MAX_BODY) return answer(413, "Envio grande demais.");
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return answer(400, "Envio inválido."); }
  const read = readForm(body, ip);
  if ("error" in read) return answer(400, read.error);
  try {
    await receiveForm(read.input);
    return answer(200);
  } catch (error) {
    // Sem os dados da pessoa: o log não é lugar de contato.
    console.error("[crm] lead do site não entrou:", error);
    return answer(500, "Não foi possível guardar agora.");
  }
}
