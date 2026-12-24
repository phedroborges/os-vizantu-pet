import { NextResponse, type NextRequest } from "next/server";
import { isResponse, requirePlanAccess, requireUser, filterTasksByListAccess, semAcesso } from "@/lib/authz";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import { externalReviewNote } from "@/lib/plan-review";
import { getTask, submitPlanApprovalResponse, ApprovalResponseError } from "@/lib/storage";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(user)) return user;
  const plan = await requirePlanAccess(user, (await params).id);
  if (isResponse(plan)) return plan;
  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.taskId !== "string" ||
    !Number.isInteger(body.reviewVersion) ||
    body.reviewVersion < 100 ||
    !["approved", "changes_requested", "rejected"].includes(body.status) ||
    !["WhatsApp", "Drive"].includes(body.source) ||
    typeof body.reviewerName !== "string" ||
    !body.reviewerName.trim() ||
    typeof body.comment !== "string" ||
    (body.status !== "approved" && !body.comment.trim())
  ) {
    return NextResponse.json({ error: "Confira o material, o nome e o motivo da decisão." }, { status: 400 });
  }
  const task = await getTask(body.taskId);
  if (
    !task ||
    task.planId !== plan.id ||
    task.projectId !== plan.projectId ||
    !filterTasksByListAccess([task], user.accessibleListKinds).length
  )
    return semAcesso();
  try {
    return NextResponse.json(
      await submitPlanApprovalResponse({
        projectId: plan.projectId,
        expectedPlanId: plan.id,
        taskId: task.id,
        reviewVersion: body.reviewVersion,
        status: body.status,
        reviewerName: body.reviewerName.trim(),
        comment: externalReviewNote(body.source, user.name, body.comment),
      }),
    );
  } catch (e) {
    if (e instanceof ApprovalResponseError) return NextResponse.json({ error: e.message }, { status: e.statusCode });
    throw e;
  }
}
