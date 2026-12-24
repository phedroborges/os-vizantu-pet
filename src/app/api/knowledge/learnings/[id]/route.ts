import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { KnowledgeInputError, parseLearning, suggestionsFromReviews } from "@/lib/knowledge/model";
import { createLearning, deleteLearning, listLearnings, listReviewEvents, updateLearning } from "@/lib/knowledge/store";
import { rolesQueVeem } from "@/lib/permissions";

type Params = { params: Promise<{ id: string }> };
const missing = () => NextResponse.json({ error: "Este aprendizado não existe mais." }, { status: 404 });

/** Aprovar, recusar, corrigir ou devolver para a fila. Só o dono decide. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  try {
    const body = (await request.json().catch(() => null)) ?? {};
    const status = body.status;
    if (status !== "valendo" && status !== "recusado" && status !== "pendente") throw new KnowledgeInputError("Diga se o aprendizado vale.");
    const learnings = await listLearnings();
    const stored = learnings.find((item) => item.id === id);
    // O que o sistema percebeu ainda não é registro: vira um agora, com a decisão.
    const noticed = stored ? undefined : suggestionsFromReviews(await listReviewEvents(), learnings).find((item) => item.id === id);
    const current = stored ?? noticed;
    if (!current) return missing();
    const { text, area, projectId } = parseLearning({ text: current.text, area: current.area, projectId: current.projectId, ...body });
    const learning = noticed
      ? await createLearning({ ...noticed, text, area, projectId, status, decidedBy: auth.id })
      : await updateLearning(id, { text, area, projectId, status }, auth.id);
    return learning ? NextResponse.json({ learning }) : missing();
  } catch (error) {
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiFailure(error, "salvar o aprendizado");
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  const auth = await requireUser(rolesQueVeem("conhecimento"));
  if (isResponse(auth)) return auth;
  const { id } = await params;
  try {
    const learning = (await listLearnings()).find((item) => item.id === id);
    if (!learning) return missing();
    // Quem sugeriu pode desistir enquanto ninguém decidiu.
    if (auth.role !== "dono" && !(learning.createdBy === auth.id && learning.status === "pendente")) return NextResponse.json({ error: "Só o dono tira um aprendizado da base." }, { status: 403 });
    await deleteLearning(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiFailure(error, "tirar o aprendizado");
  }
}
