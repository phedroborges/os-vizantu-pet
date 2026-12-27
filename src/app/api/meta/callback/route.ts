import { NextRequest, NextResponse } from "next/server";
import { isResponse, requireUser } from "@/lib/authz";
import { appUrl } from "@/lib/google/oauth";
import { saveMetaConnection } from "@/lib/meta/connection";
import { finishMeta } from "@/lib/meta/oauth";

function settings(result: string) {
  const response = NextResponse.redirect(`${appUrl()}/configuracoes?aba=integracoes&meta=${result}`);
  response.cookies.set("meta-volta", "", { path: "/api/meta", maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  const query = request.nextUrl.searchParams;
  const state = request.cookies.get("meta-volta")?.value;
  const code = query.get("code");
  if (query.get("error")) return settings("cancelado");
  if (!code || !state || query.get("state") !== state) return settings("falhou");
  try {
    await saveMetaConnection(await finishMeta(code));
    return settings("ligado");
  } catch (error) {
    console.error("[meta] conexão não terminou:", error instanceof Error ? error.message : "erro");
    return settings("falhou");
  }
}
