import { confirmLogin } from "@/lib/confirm-login";
import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser } from "@/lib/authz";
import { ROLES_QUE_VEEM_CREDENCIAIS } from "@/lib/permissions";
import { decryptSecret, MissingSecretKeyError } from "@/lib/crypto-secrets";
import { readCredentialSecret } from "@/lib/storage";

// A única porta por onde uma senha sai do servidor.
//
// É POST e não GET de propósito: assim ela não entra em histórico de
// navegador, em log de acesso por URL nem em prefetch. E fica sendo uma
// AÇÃO, não uma leitura que acontece de passagem ao abrir a página.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_QUE_VEEM_CREDENCIAIS);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  try {
    const found = await readCredentialSecret(id);
    if (!found) return NextResponse.json({ error: "Credencial não encontrada." }, { status: 404 });
    // A rota recebe o id da credencial, não o do cliente — sem esta checagem,
    // quem tivesse um id na mão abriria a senha de um cliente que não é dele.
    if (!podeAbrirProjeto(auth, found.projectId)) {
      return NextResponse.json({ error: "Você não trabalha neste cliente." }, { status: 403 });
    }
    const body = await request.json().catch(() => null);
    if (typeof body?.password !== "string" || !body.password || body.password.length > 4096)
      return NextResponse.json({ error: "Confirme a senha do Vizantu OS." }, { status: 400 });
    const result = await confirmLogin(auth, body.password).catch(() => "unavailable");
    if (result === "limited")
      return NextResponse.json({ error: "Muitas tentativas. Aguarde um minuto e tente novamente." }, { status: 429 });
    if (result === "invalid") return NextResponse.json({ error: "Senha incorreta. Tente novamente." }, { status: 403 });
    if (result !== "confirmed")
      return NextResponse.json({ error: "Não foi possível verificar seu login agora." }, { status: 503 });
    if (!found.secret) return NextResponse.json({ error: "Este acesso não tem senha." }, { status: 404 });
    console.info(`[credenciais] ${auth.email} revelou a credencial ${id}`);
    return NextResponse.json(
      { secret: decryptSecret(found.secret) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof MissingSecretKeyError) return NextResponse.json({ error: error.message }, { status: 503 });
    return apiFailure(error, "revelar a senha");
  }
}
