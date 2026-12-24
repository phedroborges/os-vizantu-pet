import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser, semAcesso } from "@/lib/authz";
import { loadBrief } from "@/lib/knowledge/service";
import { rolesQueVeem } from "@/lib/permissions";

/** O mesmo texto que uma IA ligada recebe, para conferir ou colar em outra. */
export async function GET(request: NextRequest) {
  const auth = await requireUser(rolesQueVeem("conhecimento"));
  if (isResponse(auth)) return auth;
  const id = request.nextUrl.searchParams.get("cliente") || "";
  if (!id) return NextResponse.json({ error: "Escolha o cliente." }, { status: 400 });
  if (!podeAbrirProjeto(auth, id)) return semAcesso();
  try {
    const brief = await loadBrief(id, (request.nextUrl.searchParams.get("formato") || "").slice(0, 40));
    return brief ? NextResponse.json(brief, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });
  } catch (error) {
    return apiFailure(error, "montar o que a IA recebe");
  }
}
