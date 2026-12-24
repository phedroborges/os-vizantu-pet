import { NextRequest, NextResponse } from "next/server";
import { filterTasksByListAccess, isResponse, requirePlanAccess, requireUser } from "@/lib/authz";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import { listPlanTasks, ApprovalRoundError, openPlanApprovalRound } from "@/lib/storage";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  const plan = await requirePlanAccess(auth, id);
  if (isResponse(plan)) return plan;
  const body = await request.json();
  if (body.stage !== "copy" && body.stage !== "creative")
    return NextResponse.json({ error: "Etapa inválida." }, { status: 400 });
  if (
    body.taskIds !== undefined &&
    (!Array.isArray(body.taskIds) ||
      !body.taskIds.every((id: unknown) => typeof id === "string") ||
      !body.taskIds.length)
  )
    return NextResponse.json({ error: "Seleção inválida." }, { status: 400 });
  if (auth.accessibleListKinds !== "all") {
    const tasks = await listPlanTasks(id);
    const visible = filterTasksByListAccess(tasks, auth.accessibleListKinds);
    if ((body.taskIds ?? tasks.map((t) => t.id)).some((taskId: string) => !visible.some((t) => t.id === taskId)))
      return NextResponse.json({ error: "Sem acesso aos itens." }, { status: 403 });
  }
  try {
    return NextResponse.json(await openPlanApprovalRound(id, body.stage, body.taskIds));
  } catch (error) {
    if (error instanceof ApprovalRoundError)
      return NextResponse.json({ error: error.message, blockers: error.blockers }, { status: 400 });
    throw error;
  }
}
