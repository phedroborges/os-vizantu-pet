import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { parseConnectionPatch } from "@/lib/knowledge/connections";
import { KnowledgeInputError } from "@/lib/knowledge/model";
import { deleteConnection, updateConnection } from "@/lib/knowledge/store";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const connection = await updateConnection((await params).id, parseConnectionPatch((await request.json().catch(() => null)) ?? {}));
    return connection ? NextResponse.json({ connection }) : NextResponse.json({ error: "Conexão não encontrada." }, { status: 404 });
  } catch (error) {
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiFailure(error, "mudar a conexão");
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    await deleteConnection((await params).id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiFailure(error, "desligar a IA");
  }
}
