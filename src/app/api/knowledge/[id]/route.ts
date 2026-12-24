import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { KnowledgeInputError, parseDoc } from "@/lib/knowledge/model";
import { deleteKnowledgeDoc, listKnowledgeDocs, updateKnowledgeDoc } from "@/lib/storage";

type Params = { params: Promise<{ id: string }> };
const missing = () => NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });

export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const doc = await updateKnowledgeDoc((await params).id, parseDoc((await request.json().catch(() => null)) ?? {}));
    return doc ? NextResponse.json({ doc }) : missing();
  } catch (error) {
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiFailure(error, "salvar o documento");
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  try {
    // As pesquisas moram na mesma tabela e não podem sair por aqui.
    if (!(await listKnowledgeDocs()).some((doc) => doc.id === id)) return missing();
    await deleteKnowledgeDoc(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiFailure(error, "excluir o documento");
  }
}
