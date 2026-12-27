import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser } from "@/lib/authz";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import type { ReadingFile } from "@/lib/service/reading";
import { exportEvidence, listEvidence } from "@/lib/service/evidence-route";
import { readEvidence } from "@/lib/service/tintim";

// As conversas por trás dos números. A mesma permissão do atendimento.
type Context = { params: Promise<{ id: string }> };
async function answer(request: NextRequest, { params }: Context, reply: (request: Request, data: ReadingFile["evidence"] | undefined) => Response | Promise<Response>) {
  const auth = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id) || request.headers.get("x-vizantu") !== "provas") return NextResponse.json({ error: "Projeto não encontrado." }, { status: 404 });
  try {
    return await reply(request, await readEvidence(id, request.nextUrl.searchParams.get("mes") ?? ""));
  } catch (error) {
    return apiFailure(error, "abrir as conversas");
  }
}
export const GET = (request: NextRequest, context: Context) => answer(request, context, listEvidence);
export const POST = (request: NextRequest, context: Context) => answer(request, context, exportEvidence);
