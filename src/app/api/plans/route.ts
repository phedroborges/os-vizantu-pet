import { NextRequest, NextResponse } from "next/server";
import { isResponse, requireUser } from "@/lib/authz";
import { inTest } from "@/lib/launch";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import { createPlan, listPlans } from "@/lib/storage";
import { isMonth, trackLabel } from "@/lib/plan-month";
import { PLAN_KINDS } from "@/lib/types";

export async function GET(request: NextRequest) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const projectId = new URL(request.url).searchParams.get("projectId") || undefined;
  const plans = await listPlans(projectId);
  const visible = auth.accessibleProjectIds === "all" ? plans : plans.filter((p) => (auth.accessibleProjectIds as string[]).includes(p.projectId));
  return NextResponse.json({ plans: visible });
}

export async function POST(request: NextRequest) {
  const auth = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(auth)) return auth;
  const body = await request.json();
  if (!body?.title || typeof body.title !== "string" || !body.title.trim()) {
    return NextResponse.json({ error: "Informe o título do plano." }, { status: 400 });
  }
  if (!body?.projectId || typeof body.projectId !== "string") {
    return NextResponse.json({ error: "Selecione um projeto." }, { status: 400 });
  }
  if (auth.accessibleProjectIds !== "all" && !auth.accessibleProjectIds.includes(body.projectId)) return NextResponse.json({error:"Projeto indisponível."},{status:403});
  if (body.kind === "brand" || !PLAN_KINDS.some((k) => k.value === body.kind)) {
    return NextResponse.json({ error: "Selecione o tipo do plano." }, { status: 400 });
  }
  if (body.periodMonth != null && body.periodMonth !== "" && (!isMonth(body.periodMonth) || body.kind !== "content")) {
    return NextResponse.json({ error: "Plano mensal precisa de um mês válido e do tipo Conteúdo." }, { status: 400 });
  }
  if (body.track !== undefined && body.track !== "organic" && body.track !== "paid") {
    return NextResponse.json({ error: "Escolha entre orgânico e tráfego pago." }, { status: 400 });
  }
  if (body.track === "paid" && inTest()) {
    // Lá só existe um plano por mês: um segundo impediria criar tarefa para o cliente.
    return NextResponse.json({ error: "O plano de tráfego pago só abre quando a equipe sair do sistema atual." }, { status: 409 });
  }
  try {
    const plan = await createPlan({
      projectId: body.projectId,
      title: body.title,
      kind: body.kind,
      approvalDeadline: body.approvalDeadline,
      approvalPeriodDays: body.approvalPeriodDays,
      periodMonth: body.periodMonth || undefined,
      track: body.track,
      createdBy: auth.id,
    });
    return NextResponse.json({ plan }, { status: 201 });
  } catch (error) {
    // O índice único garante um orgânico e um pago por cliente e mês.
    if (body.periodMonth && /plans_project_period_month|duplicate key/i.test(error instanceof Error ? error.message : "")) {
      return NextResponse.json({ error: `Este cliente já tem o plano deste mês (${trackLabel(body.track)}).` }, { status: 409 });
    }
    throw error;
  }
}
