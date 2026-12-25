import { NextResponse } from "next/server";
import { isResponse, requireUser } from "@/lib/authz";
import { googleReady, startConnection } from "@/lib/drive/connection";

// Leva o dono para a tela do Google. A volta só vale no mesmo navegador.
export async function GET() {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  if (!googleReady()) return NextResponse.json({ error: "Falta o cadastro do sistema no Google." }, { status: 409 });
  const { url, state, verifier } = startConnection();
  const response = NextResponse.redirect(url);
  response.cookies.set("google-volta", `${state}.${verifier}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/google", maxAge: 600 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
