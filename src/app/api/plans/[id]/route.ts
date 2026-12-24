import { NextRequest, NextResponse } from "next/server";
import { filterTasksByListAccess, isResponse, requirePlanAccess, requireUser } from "@/lib/authz";
import { inTest } from "@/lib/launch";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import { isMonth, isPlanClosed, trackLabel } from "@/lib/plan-month";
import { currentMonthKey } from "@/lib/dates";
import { deletePlan, listPlanCaptacoes, listPlanTasks, updatePlan } from "@/lib/storage";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const { id } = await params;
  const plan = await requirePlanAccess(auth, id);
  if (isResponse(plan)) return plan;
  const [captacoes, tasks] = await Promise.all([listPlanCaptacoes(id), listPlanTasks(id)]);
  return NextResponse.json({ plan, captacoes, tasks: filterTasksByListAccess(tasks, auth.accessibleListKinds) });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  const visible = await requirePlanAccess(auth, id);
  if (isResponse(visible)) return visible;
  const body = await request.json();
  if (body.title !== undefined && (typeof body.title !== "string" || !body.title.trim())) {
    return NextResponse.json({ error: "Informe o nome do plano." }, { status: 400 });
  }
  if (body.periodMonth !== undefined || body.track !== undefined) {
    if (!visible.periodMonth) return NextResponse.json({ error: "Campanha não tem mês nem tipo de tráfego." }, { status: 400 });
    if (isPlanClosed(visible)) return NextResponse.json({ error: "Este plano está encerrado." }, { status: 400 });
    if (body.periodMonth !== undefined && (!isMonth(body.periodMonth) || body.periodMonth < currentMonthKey())) {
      return NextResponse.json({ error: "Escolha o mês atual ou um mês futuro." }, { status: 400 });
    }
    if (body.track !== undefined && body.track !== "organic" && body.track !== "paid") {
      return NextResponse.json({ error: "Escolha entre orgânico e tráfego pago." }, { status: 400 });
    }
  }
  if (body.track === "paid" && inTest()) {
    // Lá só existe um plano por mês: um segundo impediria criar tarefa para o cliente.
    return NextResponse.json({ error: "O plano de tráfego pago só abre quando a equipe sair do sistema atual." }, { status: 409 });
  }
  let plan;
  try {
    plan = await updatePlan(id, {
      title: body.title,
      status: body.status,
      approvalDeadline: body.approvalDeadline,
      approvalPeriodDays: body.approvalPeriodDays,
      periodMonth: body.periodMonth,
      track: body.track,
    });
  } catch (error) {
    if (/plans_project_period_month|duplicate key/i.test(error instanceof Error ? error.message : "")) {
      return NextResponse.json({ error: `Este cliente já tem o plano deste mês (${trackLabel(body.track ?? visible.track)}).` }, { status: 409 });
    }
    throw error;
  }
  if (!plan) return NextResponse.json({ error: "Plano não encontrado." }, { status: 404 });
  return NextResponse.json({ plan });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  const visible = await requirePlanAccess(auth, id);
  if (isResponse(visible)) return visible;
  // Apagar o plano leva os conteúdos junto. A tela só apaga plano vazio, e quem
  // confere é o servidor: alguém pode ter criado um conteúdo nesse meio-tempo.
  if (request.nextUrl.searchParams.get("vazio") === "1" && (await listPlanTasks(id)).length) {
    return NextResponse.json({ error: "Este plano já tem conteúdos. Transfira antes de excluir." }, { status: 409 });
  }
  const removed = await deletePlan(id);
  if (!removed) return NextResponse.json({ error: "Plano não encontrado." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
