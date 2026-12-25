import { NextRequest, NextResponse } from "next/server";
import { isResponse, requireUser } from "@/lib/authz";
import { googleReady, startGoogle, type GoogleUse } from "@/lib/google/oauth";
import { destinoDoLogin } from "@/lib/login-next";
import { rolesQueVeem } from "@/lib/permissions";

// Leva a pessoa para a tela do Google. A volta só vale no mesmo navegador.
export async function GET(request: NextRequest) {
  const asked = request.nextUrl.searchParams.get("para");
  const use: GoogleUse = asked === "entrar" || asked === "agenda" ? asked : "drive";
  if (use !== "entrar") {
    const auth = await requireUser(use === "agenda" ? rolesQueVeem("crm") : ["dono"]);
    if (isResponse(auth)) return auth;
  }
  if (!googleReady()) return NextResponse.json({ error: "Falta o cadastro do sistema no Google." }, { status: 409 });
  const { url, state, verifier } = startGoogle(use);
  const next = Buffer.from(destinoDoLogin(request.nextUrl.searchParams.get("next"))).toString("base64url");
  const response = NextResponse.redirect(url);
  response.cookies.set("google-volta", [use, state, verifier, next].join("."), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/google", maxAge: 600 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
