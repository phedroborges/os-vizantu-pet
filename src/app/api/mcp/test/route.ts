import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { handleMcp } from "@/lib/knowledge/mcp";
import { memberMcpAccess } from "@/lib/knowledge/service";
import { getMember } from "@/lib/storage";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

/** Simulador autenticado da página /mcp: executa qualquer método do protocolo MCP
 * com o perfil exato do membro escolhido, sem precisar copiar chave para fora. */
export async function POST(request: NextRequest) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Pedido inválido." }, { status: 400, headers: NO_STORE });
    }
    const memberId = typeof body.memberId === "string" && body.memberId ? body.memberId : auth.id;
    const member = await getMember(memberId);
    if (!member?.active) {
      return NextResponse.json({ error: "Pessoa não encontrada ou sem acesso ativo." }, { status: 404, headers: NO_STORE });
    }
    const method = typeof body.method === "string" ? body.method : "";
    if (!["initialize", "tools/list", "tools/call", "prompts/list", "prompts/get"].includes(method)) {
      return NextResponse.json({ error: "Método de teste não suportado." }, { status: 400, headers: NO_STORE });
    }
    const params = body.params && typeof body.params === "object" && !Array.isArray(body.params)
      ? (body.params as Record<string, unknown>)
      : {};
    const canWrite = body.canWrite === true;
    const canSuggest = body.canSuggest !== false;

    const access = await memberMcpAccess(member, {
      connectionName: `Teste MCP (${member.name})`,
      canWrite,
      canSuggest,
    });
    const started = Date.now();
    const reply = await handleMcp({ jsonrpc: "2.0", id: 1, method, params }, new Headers(), access);
    return NextResponse.json(
      {
        status: reply.status,
        durationMs: Date.now() - started,
        member: { id: member.id, name: member.name, role: member.role },
        body: reply.body,
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return apiFailure(error, "executar o teste do MCP");
  }
}
