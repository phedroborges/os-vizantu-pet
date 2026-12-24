import { NextResponse } from "next/server";
import { requireUser, isResponse, podeAbrirProjeto, semAcesso } from "@/lib/authz";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import { findProjectResult } from "@/lib/results/store";
import { getOrCreateClientLink } from "@/lib/client-links";
import { signReportLink } from "@/lib/client-session";
import { isClientBlocked } from "@/lib/client-access";

export async function POST(_: Request, { params }: { params: Promise<{ id: string; resultId: string }> }) {
  const user = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(user)) return user;
  const { id, resultId } = await params;
  if (!podeAbrirProjeto(user, id) || (await isClientBlocked(id))) return semAcesso();
  if (!(await findProjectResult(id, resultId)))
    return NextResponse.json({ error: "Relatório não encontrado." }, { status: 404 });
  const link = await getOrCreateClientLink(id);
  return NextResponse.json(
    { path: "/c/resultado/" + resultId + "/" + signReportLink(link.id, resultId) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
