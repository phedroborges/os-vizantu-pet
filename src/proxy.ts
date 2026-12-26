import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { timedSupabaseFetch } from "@/lib/supabase/timed-fetch";
import { abrePorLinkPublico } from "@/lib/public-links";
import { canEnter } from "@/lib/launch";
import { destinoDoLogin } from "@/lib/login-next";

// O proxy renova a sessão das páginas. APIs autenticam no próprio handler.

const PUBLIC_PATHS = ["/login", "/forgot-password", "/reset-password", "/auth/confirm", ...(process.env.NODE_ENV === "development" ? ["/design-system"] : [])];

// /design-system é a documentação viva da interface e a prévia, com dados de
// exemplo. Só abre sem login no desenvolvimento; publicada, pede para entrar.

// O painel do cliente (/c/[token]) e o formulário público (/p/[token]), com as
// rotas /api/c/* e /api/p/* que os alimentam, são abertos por natureza: quem
// entra é gente sem conta no sistema, com o link na mão. A lista mora em
// lib/public-links.ts, junto do teste que impede /planos e /pesquisas de
// entrarem de carona no prefixo "/p".

// Na prévia local nada confere senha de verdade: o endereço do sistema real abre
// a tela de exemplo equivalente, inclusive a de entrar.
const PREVIEW_AREAS: Record<string, string> = {
  "": "", login: "entrar", "forgot-password": "entrar?tela=esqueci", "reset-password": "entrar?tela=nova", dashboard: "", ranking: "ranking", tarefas: "tarefas", projetos: "projetos", planos: "planos",
  notificacoes: "notificacoes", comunicados: "comunicacao", pesquisas: "pesquisas", financeiro: "financeiro",
  "meu-financeiro": "meu-financeiro", contratos: "contratos", ia: "ia", configuracoes: "configuracoes",
  membros: "configuracoes?aba=membros", conhecimento: "configuracoes?aba=conhecimento", marcas: "planos", crm: "crm",
};

/** O endereço equivalente na prévia; nulo quando a rota não é uma área do sistema. */
export function previewPath(pathname: string, search = ""): string | null {
  const [area, ...rest] = pathname.slice(1).split("/");
  if (!Object.hasOwn(PREVIEW_AREAS, area)) return null;
  const target = PREVIEW_AREAS[area];
  if (!target || target.includes("?") || area === "marcas") return `/design-system/os${target ? "/" + target : ""}`;
  return ["/design-system/os", target, ...rest].join("/") + search;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (process.env.NODE_ENV === "development" && process.env.VIZANTU_PREVIEW === "1") {
    const preview = previewPath(pathname, request.nextUrl.search);
    if (preview) return NextResponse.redirect(new URL(preview, request.url));
    if (pathname.startsWith("/api/")) return new NextResponse(null, { status: 403 });
  }
  // Links externos não dependem da sessão da equipe, nem da renovação dela.
  if (abrePorLinkPublico(pathname) || pathname.startsWith("/api/")) return NextResponse.next({ request });

  let response = NextResponse.next({ request });

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { fetch: timedSupabaseFetch("auth") },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Verifica a assinatura do JWT e renova cookies vencidos. A guarda da página
  // continua consultando getUser + members para revogação e permissões atuais.
  // https://supabase.com/docs/guides/auth/server-side/creating-a-client
  const { data, error } = await supabase.auth.getClaims();
  const user = !error && data?.claims;
  // Entrou, mas o sistema ainda não foi liberado para esta pessoa: sai de novo,
  // senão o login e a página a jogariam de um lado para o outro. Ela lê a mesma
  // mensagem de senha errada: ninguém precisa saber que o sistema existe.
  const closedAccount = pathname === "/login" && request.nextUrl.searchParams.get("error") === "inativo";
  if (user && (closedAccount || !canEnter(user.email as string | undefined))) {
    const url = new URL("/login?error=entrada", request.url);
    const closed = pathname === "/login" ? NextResponse.next({ request }) : NextResponse.redirect(url);
    for (const { name } of request.cookies.getAll()) if (name.startsWith("sb-")) closed.cookies.delete(name);
    return closed;
  }
  const isPublicPath = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  if (!user && !isPublicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (user && (pathname === "/login" || pathname === "/forgot-password")) {
    // Quem já está logado e chega no /login por um link de tarefa segue para a
    // tarefa, não para a tela inicial.
    const destino = destinoDoLogin(request.nextUrl.searchParams.get("next"));
    return NextResponse.redirect(new URL(destino, request.url));
  }
  // /reset-password fica de fora dessa segunda checagem de propósito: o link
  // de recuperação de senha autentica o usuário (sessão de recovery) antes de
  // trocar a senha — redirecionar "autenticado ⇒ pra fora" aqui impediria a
  // pessoa de chegar no formulário de nova senha.

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff|woff2|ttf|otf)$).*)"],
};
