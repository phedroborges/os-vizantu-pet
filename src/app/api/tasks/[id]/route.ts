import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, podeAbrirTarefa, requireUser, semAcesso } from "@/lib/authz";
import { ROLES_DO_TIME, ROLES_QUE_PLANEJAM, podeApagarTarefa } from "@/lib/permissions";
import { TaskRuleError, deleteTask, getTask, listTaskActivity, notifyTaskAssigned, updateTask } from "@/lib/storage";
import { TASK_KINDS, TASK_STATUSES } from "@/lib/types";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_DO_TIME);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  const body = await request.json();
  const existing = await getTask(id);
  if (!existing) return NextResponse.json({ error: "Tarefa não encontrada." }, { status: 404 });
  if (!podeAbrirTarefa(auth, existing) || (body.projectId && !podeAbrirProjeto(auth, body.projectId))) return semAcesso();
  if (body.status !== undefined && !TASK_STATUSES.some((status) => status.value === body.status)) {
    return NextResponse.json({ error: "Status inválido." }, { status: 400 });
  }
  if (body.kind !== undefined && !TASK_KINDS.some((kind) => kind.value === body.kind)) {
    return NextResponse.json({ error: "Tipo de tarefa inválido." }, { status: 400 });
  }
  if (body.timer !== undefined && body.timer !== "pausar" && body.timer !== "retomar") {
    return NextResponse.json({ error: "Ação do timer inválida." }, { status: 400 });
  }
  try {
    const task = await updateTask(id, {
      projectId: body.projectId,
      name: body.name,
      kind: body.kind,
      dueDate: body.dueDate,
      assigneeId: body.assigneeId,
      assigneeSource: body.assigneeSource,
      description: body.description,
      seasonal: body.seasonal,
      isAd: typeof body.isAd === "boolean" ? body.isAd : undefined,
      images: body.images,
      driveLink: body.driveLink,
      formatTagIds: body.formatTagIds,
      channelTagIds: body.channelTagIds,
      categoryTagIds: body.categoryTagIds,
      status: body.status,
      planId: body.planId,
      captacaoId: body.captacaoId,
      sequenceOrder: body.sequenceOrder,
      timer: body.timer,
    }, auth.id);
    if (!task) return NextResponse.json({ error: "Tarefa não encontrada." }, { status: 404 });
    // Só avisa quem passou a ser responsável; outra edição não é tarefa nova.
    await notifyTaskAssigned(task, auth.id, existing.assigneeId);
    return NextResponse.json({ task });
  } catch (error) {
    if (error instanceof TaskRuleError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiFailure(error, "salvar a tarefa");
  }
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const { id } = await params;
  try {
    const task = await getTask(id);
    if (!task) return NextResponse.json({ error: "Tarefa não encontrada." }, { status: 404 });
    if (!podeAbrirTarefa(auth, task)) return semAcesso();
    // A lista pede o conteúdo completo só ao abrir o modal. Histórico continua
    // disponível pela mesma rota, sem acrescentar sua consulta à abertura.
    if (_request.nextUrl.searchParams.get("detail") === "1") return NextResponse.json({ task }, { headers: { "Cache-Control": "private, no-store" } });
    // ?history=all é o histórico completo de edições (com o antes e o depois,
    // para restaurar); sem ele vem a versão enxuta da linha do tempo.
    return NextResponse.json({ activity: await listTaskActivity(id, _request.nextUrl.searchParams.get("history") === "all" ? "full" : "timeline") }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiFailure(error, _request.nextUrl.searchParams.get("detail") === "1" ? "abrir a tarefa" : "carregar o histórico da tarefa");
  }
}

// Criar e finalizar é do time inteiro; apagar não. O diretor criativo produz
// em cima do que o social media montou — desmontar é decisão de quem planejou.
// O agente de IA apaga só o que ele mesmo criou (regra em podeApagarTarefa).
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser([...ROLES_QUE_PLANEJAM, "agente"]);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  try {
    const task = await getTask(id);
    if (!task) return NextResponse.json({ error: "Tarefa não encontrada." }, { status: 404 });
    if (!podeAbrirTarefa(auth, task) || !podeAbrirProjeto(auth, task.projectId)) return semAcesso();
    if (!podeApagarTarefa(auth.role, auth.id, task)) {
      return NextResponse.json({ error: "O agente só apaga demanda que ele mesmo criou." }, { status: 403 });
    }
    const removed = await deleteTask(id);
    if (!removed) return NextResponse.json({ error: "Tarefa não encontrada." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiFailure(error, "excluir a tarefa");
  }
}
