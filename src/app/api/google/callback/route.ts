import { NextRequest, NextResponse } from "next/server";
import { isResponse, requireUser } from "@/lib/authz";
import { saveConnection } from "@/lib/drive/connection";
import { saveCalendar } from "@/lib/google/calendar";
import { appUrl, finishGoogle } from "@/lib/google/oauth";
import { signInWithGoogle } from "@/lib/google/sign-in";
import { destinoDoLogin } from "@/lib/login-next";
import { rolesQueVeem } from "@/lib/permissions";

function home(path: string) {
  const response = NextResponse.redirect(appUrl() + path);
  response.cookies.set("google-volta", "", { path: "/api/google", maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const [use, state, verifier, next = ""] = request.cookies.get("google-volta")?.value.split(".") ?? [];
  const code = query.get("code");
  const started = !!state && !!verifier && query.get("state") === state;
  const target = destinoDoLogin(Buffer.from(next, "base64url").toString("utf8"));

  // Demorou demais no Google, ou reabriu a volta: não dá para saber o que era.
  if (!use) return home("/login?error=google");
  if (use === "entrar") {
    const login = (error?: string) => home(`/login?${new URLSearchParams({ ...(error ? { error } : {}), ...(target === "/" ? {} : { next: target }) })}`);
    if (query.get("error")) return login();
    if (!code || !started) return login("google");
    try {
      const { email } = await finishGoogle("entrar", code, verifier);
      return (await signInWithGoogle(email)) ? home(target) : login("google-conta");
    } catch (error) {
      console.error("[google] entrada não terminou:", error instanceof Error ? error.message : "erro");
      return login("google");
    }
  }

  const agenda = use === "agenda";
  const auth = await requireUser(agenda ? rolesQueVeem("crm") : ["dono"]);
  if (isResponse(auth)) return auth;
  const settings = (result: string) => home(`/configuracoes?aba=integracoes&google=${agenda ? "agenda-" : ""}${result}`);
  if (query.get("error")) return settings("cancelado");
  if (!code || !started) return settings("falhou");
  try {
    if (agenda) await saveCalendar(auth.id, await finishGoogle("agenda", code, verifier));
    else await saveConnection(await finishGoogle("drive", code, verifier));
    return settings("ligado");
  } catch (error) {
    console.error("[google] conexão não terminou:", error instanceof Error ? error.message : "erro");
    return settings("falhou");
  }
}
