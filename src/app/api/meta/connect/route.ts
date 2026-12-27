import { NextResponse } from "next/server";
import { isResponse, requireUser } from "@/lib/authz";
import { metaReady, startMeta } from "@/lib/meta/oauth";

// Leva o dono para a tela do Facebook. A volta só vale no mesmo navegador.
export async function GET() {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  if (!metaReady()) return NextResponse.json({ error: "Falta o cadastro do sistema na Meta." }, { status: 409 });
  const { url, state } = startMeta();
  const response = NextResponse.redirect(url);
  response.cookies.set("meta-volta", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/meta", maxAge: 600 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
