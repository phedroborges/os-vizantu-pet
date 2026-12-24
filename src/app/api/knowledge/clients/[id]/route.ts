import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser, semAcesso } from "@/lib/authz";
import { todayIso } from "@/lib/dates";
import { loadClient } from "@/lib/knowledge/service";
import { clientKnowledge } from "@/lib/knowledge/view";
import { rolesQueVeem } from "@/lib/permissions";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(rolesQueVeem("conhecimento"));
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id)) return semAcesso();
  try {
    const facts = await loadClient(id);
    return facts ? NextResponse.json(clientKnowledge(facts, todayIso()), { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });
  } catch (error) {
    return apiFailure(error, "abrir o que sabemos do cliente");
  }
}
