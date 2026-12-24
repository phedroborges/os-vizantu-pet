import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser, semAcesso } from "@/lib/authz";
import { KnowledgeInputError, parseLearning } from "@/lib/knowledge/model";
import { createLearning } from "@/lib/knowledge/store";
import { rolesQueVeem } from "@/lib/permissions";

// Do dono, vale na hora. De qualquer outra pessoa, espera ele aprovar.
export async function POST(request: NextRequest) {
  const auth = await requireUser(rolesQueVeem("conhecimento"));
  if (isResponse(auth)) return auth;
  try {
    const learning = parseLearning((await request.json().catch(() => null)) ?? {});
    if (learning.projectId && !podeAbrirProjeto(auth, learning.projectId)) return semAcesso();
    const owner = auth.role === "dono";
    const created = await createLearning({ ...learning, origin: learning.origin || auth.name, status: owner ? "valendo" : "pendente", source: "equipe", createdBy: auth.id, decidedBy: owner ? auth.id : undefined });
    return NextResponse.json({ learning: created }, { status: 201 });
  } catch (error) {
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiFailure(error, "guardar o aprendizado");
  }
}
