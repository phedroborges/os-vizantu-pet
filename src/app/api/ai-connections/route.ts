import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { parseConnection } from "@/lib/knowledge/connections";
import { KnowledgeInputError } from "@/lib/knowledge/model";
import { createConnection, listAccess, listConnections } from "@/lib/knowledge/store";
import { getMember } from "@/lib/storage";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const [connections, access] = await Promise.all([listConnections(), listAccess()]);
    return NextResponse.json({ connections, access }, { headers: NO_STORE });
  } catch (error) {
    return apiFailure(error, "abrir as conexões de IA");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const input = parseConnection((await request.json().catch(() => null)) ?? {});
    if (!(await getMember(input.memberId))?.active) throw new KnowledgeInputError("Esta pessoa não está ativa.");
    return NextResponse.json(await createConnection(input, auth.id), { status: 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiFailure(error, "criar a conexão");
  }
}
