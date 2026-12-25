import { NextRequest, NextResponse } from "next/server";
import { isResponse, requireUser } from "@/lib/authz";
import { finishConnection } from "@/lib/drive/connection";

const home = (result: string) => {
  const response = NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "")}/configuracoes?aba=drive&google=${result}`);
  response.cookies.set("google-volta", "", { path: "/api/google", maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
};

export async function GET(request: NextRequest) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  const query = request.nextUrl.searchParams;
  const [state, verifier] = request.cookies.get("google-volta")?.value.split(".") ?? [];
  const code = query.get("code");
  if (query.get("error")) return home("cancelado");
  if (!code || !state || !verifier || query.get("state") !== state) return home("falhou");
  try {
    await finishConnection(code, verifier);
    return home("ligado");
  } catch (error) {
    console.error("[google] conexão não terminou:", error instanceof Error ? error.message : "erro");
    return home("falhou");
  }
}
