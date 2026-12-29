import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { filterTasksByAccess, filterTasksByListAccess, isResponse, podeAbrirTarefa, requireUser } from "@/lib/authz";
import { ROLES_DO_TIME } from "@/lib/permissions";
import { TaskRuleError, createTask, listMemberQueue, listTaskCounts, listTasks, notifyTaskAssigned } from "@/lib/storage";
import { TASK_KINDS, TASK_STATUSES } from "@/lib/types";

export async function GET(request?: NextRequest) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const id = request?.nextUrl.searchParams.get("projectId");
  if (id && auth.accessibleProjectIds !== "all" && !auth.accessibleProjectIds.includes(id)) return NextResponse.json({error:"Sem acesso."},{status:403});
  const projectIds = id ? [id] : auth.accessibleProjectIds;
  if (request?.nextUrl.searchParams.get("view") === "counts") {
    const everything = !id && projectIds === "all" && auth.accessibleListKinds === "all";
    const [counts, own] = await Promise.all([
      listTaskCounts({ projectIds, listKinds: auth.accessibleListKinds }),
      id || everything ? [] : listTaskCounts({ assigneeId: auth.id }),
    ]);
    const known = new Set(counts.map((item) => item.id));
    return NextResponse.json({ counts: [...counts, ...own.filter((item) => !known.has(item.id))] }, { headers: { "Cache-Control": "private, no-store" } });
  }
  // A mesma busca da página de tarefas (ver tarefas-data.ts), pra tela se
  // atualizar em segundo plano sem recarregar.
  if (request?.nextUrl.searchParams.get("view") === "list") {
    const list = await listMemberQueue({ projectIds, listKinds: auth.accessibleListKinds }, auth.id);
    const visible = list.filter((task) => podeAbrirTarefa(auth, task) && (!id || task.projectId === id));
    return NextResponse.json({ tasks: visible }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const tasks = await listTasks({ projectIds, listKinds: auth.accessibleListKinds });
  const byProject = filterTasksByAccess(tasks, projectIds);
  return NextResponse.json({ tasks: filterTasksByListAccess(byProject, auth.accessibleListKinds) });
}

export async function POST(request: NextRequest) {
  const auth = await requireUser(ROLES_DO_TIME);
  if (isResponse(auth)) return auth;
  const body = await request.json();
  if (!body?.name || typeof body.name !== "string" || !body.name.trim()) {
    return NextResponse.json({ error: "Informe o nome da tarefa." }, { status: 400 });
  }
  if (!body?.projectId || typeof body.projectId !== "string") {
    return NextResponse.json({ error: "Selecione um projeto." }, { status: 400 });
  }
  if (body.status !== undefined && !TASK_STATUSES.some((status) => status.value === body.status)) {
    return NextResponse.json({ error: "Status inválido." }, { status: 400 });
  }
  if (auth.accessibleProjectIds !== "all" && !auth.accessibleProjectIds.includes(body.projectId)) {
    return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  }
  if (body.kind !== undefined && !TASK_KINDS.some((kind) => kind.value === body.kind)) {
    return NextResponse.json({ error: "Tipo de tarefa inválido." }, { status: 400 });
  }
  try {
    const task = await createTask({
      projectId: body.projectId,
      createdBy: auth.id,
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
    });
    await notifyTaskAssigned(task, auth.id);
    return NextResponse.json({ task }, { status: 201 });
  } catch (error) {
    if (error instanceof TaskRuleError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiFailure(error, "criar a tarefa");
  }
}
