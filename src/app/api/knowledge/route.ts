import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { KnowledgeInputError, parseDoc } from "@/lib/knowledge/model";
import { loadKnowledge } from "@/lib/knowledge/service";
import { rolesQueVeem } from "@/lib/permissions";
import { createKnowledgeDoc } from "@/lib/storage";

export async function GET() {
  const auth = await requireUser(rolesQueVeem("conhecimento"));
  if (isResponse(auth)) return auth;
  try {
    return NextResponse.json(await loadKnowledge(auth), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiFailure(error, "abrir a base de conhecimento");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const { title, area, topic, content } = parseDoc((await request.json().catch(() => null)) ?? {}, true);
    return NextResponse.json({ doc: await createKnowledgeDoc({ title: title!, area: area!, topic: topic!, content }) }, { status: 201 });
  } catch (error) {
    if (error instanceof KnowledgeInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiFailure(error, "criar o documento");
  }
}
