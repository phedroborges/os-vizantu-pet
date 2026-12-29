import { sortPieceTypes } from "./piece-types";
import { inTest } from "./launch";
import { withClient } from "./contract-client";
import { missingForRound } from "./plan-review";
import { getAutomationSettings, getProjectCommunication, queueTaskNotice } from "./whatsapp/queue";
import { noticeFromKey } from "./whatsapp/messages";
import { approvalDeadlines, waitingSince } from "./approval-deadline";
import { cleanReviewerName, findReviewer, MAX_REVIEWERS } from "./reviewers";
import { approvalBlock, missingForApproval } from "./task-readiness";
import { buildApprovalHistory, type ApprovalHistoryEntry } from "./approval-history";
import { organizeClientPackages, type ClientPackageAssignment } from "./client-packages";
import { currentMonthKey, isOverdue, moveMonth, todayIso } from "./dates";
import { notificationKey, type NotificationTask } from "./notification-groups";
import { canReviewItem, derivePlanStage, needsCapture, isForApproval, nextApprovalReviewVersion, settleApproval, taskStatusAfterClientDecision } from "./approval-workflow";
import { displayStatus, isResolvedForClient } from "./client-steps";
import { mergePreferences, normalizePreferences, type MemberPreferences } from "./preferences";
import { inheritsCaptureEditor } from "./assignee-inheritance";
import { referenceLinks, titleWithoutClient } from "./content-fields";
import { parseDescription } from "./description-sections";
import { isGuideFieldKey } from "./client-guide";
import { getSupabase, getSupabaseStorageBucket } from "./supabase-client";
import { createActivityComments, taskActivity } from "./task-activity";
import { pauseCreation, transitionStatusHistory } from "./task-timer";
import { questionsForTemplate, type SurveyTemplate } from "./survey-templates";
import { isClientPlanAvailable, isPlanClosed, monthlyPlanTitle, planDisplayName } from "./plan-month";
import { DEFAULT_STATUS_COLORS, OVERDUE_STATUSES, TASK_STATUSES } from "./types";
import type {
  Announcement,
  AnnouncementScope,
  ClientSatisfactionScore,
  Contract,
  ContractStatus,
  CredentialKind,
  ProjectCredential,
  ProjectProfile,
  KnowledgeDoc,
  Member,
  Notification,
  NotificationType,
  Plan,
  PlanApprovalEvent,
  PlanApprovalResponse,
  PlanApprovalStatus,
  PlanCaptacao,
  PlanEvent,
  PlanItemApproval,
  PlanKind,
  PlanStage,
  PlanStatus,
  PlanTrack,
  Project,
  StatusColor,
  StatusGroup,
  StatusHistoryEntry,
  Tag,
  TagKind,
  Task,
  TaskKind,
  TaskListKind,
  TaskStatus,
  Survey,
  SurveyAnswer,
  SurveyQuestion,
  UserRole,
  ProjectSource,
  ProjectSourceKind,
} from "./types";

function newId() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

// PostgREST devolve {data, error} em toda chamada — throw no error deixa o
// resto do arquivo lidar só com o caminho feliz, igual antes fazia com fs.
// Devolve `unknown` de propósito: o cliente Supabase sem um Database type
// gerado não infere o formato da linha, então cada chamada faz seu próprio
// cast explícito pro Row correspondente.
export function unwrap(result: { data: unknown; error: { message: string } | null }): unknown {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

function sortByLocale<T>(items: T[], getValue: (item: T) => string): T[] {
  return [...items].sort((a, b) => getValue(a).localeCompare(getValue(b), "pt-BR"));
}

// ---------- Projetos ----------

type ProjectRow = { id: string; name: string; client: string | null; client_role: string | null; client_city: string | null; client_instagram: string | null; avatar_url: string | null; avatar_color: string | null; status: Project["status"]; setup_step?: Project["setupStep"]; created_at: string; updated_at: string };

function mapProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    client: row.client ?? undefined,
    clientRole: row.client_role ?? undefined,
    clientCity: row.client_city ?? undefined,
    clientInstagram: row.client_instagram ?? undefined,
    avatarUrl: row.avatar_url,
    avatarColor: row.avatar_color,
    status: row.status,
    ...(row.setup_step ? { setupStep: row.setup_step } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listProjects(): Promise<Project[]> {
  const rows = unwrap(await getSupabase().from("projects").select("*"));
  return sortByLocale((rows as ProjectRow[]).map(mapProject), (p) => p.name);
}

export async function getProject(id: string): Promise<Project | undefined> {
  const row = unwrap(await getSupabase().from("projects").select("*").eq("id", id).maybeSingle());
  return row ? mapProject(row as ProjectRow) : undefined;
}

export async function createProject(input: Pick<Project, "name"> & Partial<Pick<Project, "client" | "clientRole" | "clientCity" | "clientInstagram" | "avatarUrl" | "avatarColor" | "status" | "setupStep">>): Promise<Project> {
  const now = nowIso();
  const row = unwrap(
    await getSupabase()
      .from("projects")
      .insert({
        id: newId(), name: input.name.trim(), client: input.client?.trim() || null,
        client_role: input.clientRole?.trim() || null, client_city: input.clientCity?.trim() || null,
        client_instagram: input.clientInstagram?.trim().replace(/^@/, "") || null,
        avatar_url: input.avatarUrl || null, avatar_color: input.avatarColor || null,
        status: input.status || "ativo", ...(input.setupStep ? { setup_step: input.setupStep } : {}), created_at: now, updated_at: now,
      })
      .select()
      .single(),
  );
  return mapProject(row as ProjectRow);
}

export async function updateProject(id: string, patch: Partial<Pick<Project, "name" | "client" | "clientRole" | "clientCity" | "clientInstagram" | "avatarUrl" | "avatarColor" | "status" | "setupStep">>): Promise<Project | undefined> {
  const update: Record<string, unknown> = { updated_at: nowIso() };
  if (patch.name !== undefined) update.name = patch.name.trim();
  if (patch.client !== undefined) update.client = patch.client.trim() || null;
  if (patch.clientRole !== undefined) update.client_role = patch.clientRole.trim() || null;
  if (patch.clientCity !== undefined) update.client_city = patch.clientCity.trim() || null;
  if (patch.clientInstagram !== undefined) update.client_instagram = patch.clientInstagram.trim().replace(/^@/, "") || null;
  // null é valor legítimo aqui: é como se remove a foto ou a cor.
  if (patch.avatarUrl !== undefined) update.avatar_url = patch.avatarUrl || null;
  if (patch.avatarColor !== undefined) update.avatar_color = patch.avatarColor || null;
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.setupStep !== undefined) update.setup_step = patch.setupStep;
  const row = unwrap(await getSupabase().from("projects").update(update).eq("id", id).select().maybeSingle());
  return row ? mapProject(row as ProjectRow) : undefined;
}

export async function deleteProject(id: string): Promise<boolean> {
  // tasks.project_id tem "on delete cascade" no schema — apagar o projeto já
  // leva as tarefas dele junto, sem precisar de uma segunda chamada.
  const rows = unwrap(await getSupabase().from("projects").delete().eq("id", id).select("id"));
  return (rows as unknown[]).length > 0;
}

// ---------- Membros ----------

type MemberRow = {
  id: string;
  name: string;
  email: string | null;
  role: UserRole;
  ai_enabled: boolean;
  active: boolean;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
};

function mapMember(row: MemberRow): Member {
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? "",
    role: row.role,
    aiEnabled: row.ai_enabled,
    active: row.active,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listMembers(): Promise<Member[]> {
  const rows = unwrap(await getSupabase().from("members").select("*"));
  return sortByLocale((rows as MemberRow[]).map(mapMember), (m) => m.name);
}

export async function getMember(id: string): Promise<Member | undefined> {
  const row = unwrap(await getSupabase().from("members").select("*").eq("id", id).maybeSingle());
  return row ? mapMember(row as MemberRow) : undefined;
}

// `id` é obrigatório: precisa ser o mesmo id do usuário já criado no Supabase
// Auth (supabase.auth.admin.createUser) — quem orquestra essa ordem é a rota
// de API (src/app/api/members/route.ts), não este módulo.
export async function createMember(input: { id: string; name: string; email: string; role: UserRole; aiEnabled: boolean }): Promise<Member> {
  const now = nowIso();
  const row = unwrap(
    await getSupabase()
      .from("members")
      .insert({
        id: input.id,
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        role: input.role,
        ai_enabled: input.aiEnabled,
        active: true,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single(),
  );
  return mapMember(row as MemberRow);
}

export async function updateMember(
  id: string,
  patch: Partial<Pick<Member, "name" | "active" | "role" | "aiEnabled" | "avatarUrl">>,
): Promise<Member | undefined> {
  const update: Record<string, unknown> = { updated_at: nowIso() };
  if (patch.name !== undefined) update.name = patch.name.trim();
  if (patch.active !== undefined) update.active = patch.active;
  if (patch.role !== undefined) update.role = patch.role;
  if (patch.aiEnabled !== undefined) update.ai_enabled = patch.aiEnabled;
  if (patch.avatarUrl !== undefined) update.avatar_url = patch.avatarUrl || null;
  const row = unwrap(await getSupabase().from("members").update(update).eq("id", id).select().maybeSingle());
  return row ? mapMember(row as MemberRow) : undefined;
}

// ---------- Equipe do projeto ----------
//
// A mesma tabela project_access, lida pelos dois lados: por pessoa (quais
// clientes ela acessa, na tela de Membros) e por cliente (quem trabalha nele,
// na aba Equipe). Pensar por cliente é o jeito que a operação usa — "quem cuida
// da Casa Caramelo?" é a pergunta que se faz, não "em que a Erika mexe?".

export async function listProjectAccess(memberId: string): Promise<string[]> {
  const rows = unwrap(await getSupabase().from("project_access").select("project_id").eq("member_id", memberId)) as { project_id: string }[];
  return rows.map((r) => r.project_id);
}

// Usado pelo painel de usuários (dono) pra montar o mapa completo de acessos
// sem precisar de uma chamada por membro.
export async function listAllProjectAccess(): Promise<Record<string, string[]>> {
  const rows = unwrap(await getSupabase().from("project_access").select("member_id, project_id")) as { member_id: string; project_id: string }[];
  const map: Record<string, string[]> = {};
  for (const row of rows) {
    (map[row.member_id] ??= []).push(row.project_id);
  }
  return map;
}

// Troca o conjunto de acessos. Põe quem entra antes de tirar quem sai: conjunto
// vazio quer dizer "aberto para todos", e apagar primeiro deixaria o cliente
// aberto se o banco falhasse no meio.
async function replaceGrants(table: "project_access" | "member_list_access", owner: Record<string, string>, column: string, wanted: string[]): Promise<void> {
  const db = getSupabase();
  const ids = [...new Set(wanted.filter(Boolean))];
  if (ids.length) unwrap(await db.from(table).upsert(ids.map((id) => ({ ...owner, [column]: id })), { ignoreDuplicates: true }));
  const old = db.from(table).delete().match(owner);
  unwrap(await (ids.length ? old.not(column, "in", `(${ids.join(",")})`) : old));
}

export async function listProjectTeam(projectId: string): Promise<string[]> {
  const rows = unwrap(await getSupabase().from("project_access").select("member_id").eq("project_id", projectId)) as { member_id: string }[];
  return rows.map((r) => r.member_id);
}

// Equipe vazia não é um estado de erro: significa "cliente aberto para o time
// inteiro". Ver a regra em lib/current-user.
export async function setProjectTeam(projectId: string, memberIds: string[]): Promise<void> {
  await replaceGrants("project_access", { project_id: projectId }, "member_id", memberIds);
}

export async function setProjectAccess(memberId: string, projectIds: string[]): Promise<void> {
  await replaceGrants("project_access", { member_id: memberId }, "project_id", projectIds);
}

// ---------- Acesso por lista de tarefas (Interna / Externa) ----------
// Mesmo padrão de listProjectAccess/setProjectAccess acima, só que pra lista.

export async function listMemberListAccess(memberId: string): Promise<TaskListKind[]> {
  const rows = unwrap(await getSupabase().from("member_list_access").select("list_kind").eq("member_id", memberId)) as { list_kind: TaskListKind }[];
  return rows.map((r) => r.list_kind);
}

export async function listAllMemberListAccess(): Promise<Record<string, TaskListKind[]>> {
  const rows = unwrap(await getSupabase().from("member_list_access").select("member_id, list_kind")) as { member_id: string; list_kind: TaskListKind }[];
  const map: Record<string, TaskListKind[]> = {};
  for (const row of rows) {
    (map[row.member_id] ??= []).push(row.list_kind);
  }
  return map;
}

export async function setMemberListAccess(memberId: string, listKinds: TaskListKind[]): Promise<void> {
  await replaceGrants("member_list_access", { member_id: memberId }, "list_kind", listKinds);
}

// Sem deleteMember — desativação é o único caminho, pra tarefas antigas
// continuarem resolvendo o nome do responsável.

// ---------- Etiquetas (Formato / Canal) ----------

type TagRow = { id: string; kind: TagKind; label: string; created_at: string };

function mapTag(row: TagRow): Tag {
  return { id: row.id, kind: row.kind, label: row.label, createdAt: row.created_at };
}

function normalizeTagLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ");
}

export async function listTags(kind?: TagKind): Promise<Tag[]> {
  let query = getSupabase().from("tags").select("*");
  if (kind) query = query.eq("kind", kind);
  const rows = unwrap(await query);
  return sortPieceTypes(sortByLocale((rows as TagRow[]).map(mapTag), (t) => t.label));
}

/** Cada demanda é uma peça só, e só dos tipos da lista fixa. */
async function onePieceType(ids: string[]): Promise<string[]> {
  const [id, ...others] = dedupeIds(ids);
  if (!id) return [];
  if (others.length) throw new TaskRuleError("Escolha só um tipo de peça.");
  if (!(await listTags("formato")).some((tag) => tag.id === id)) throw new TaskRuleError("Esse tipo de peça não existe mais. Escolha um da lista.");
  return [id];
}

export async function createTag(input: { kind: Exclude<TagKind, "formato">; label: string }): Promise<Tag> {
  const label = normalizeTagLabel(input.label);
  // Dedupe por kind + label (case/acento-insensitive): o TagPicker chama
  // "criar" toda vez que o texto digitado não bate exatamente com o cache
  // local, então sem isso duplicaríamos a etiqueta a cada uso.
  const existingRows = unwrap(await getSupabase().from("tags").select("*").eq("kind", input.kind)) as TagRow[];
  const existing = existingRows.find((row) => row.label.localeCompare(label, "pt-BR", { sensitivity: "base" }) === 0);
  if (existing) return mapTag(existing);

  const row = unwrap(await getSupabase().from("tags").insert({ id: newId(), kind: input.kind, label, created_at: nowIso() }).select().single());
  return mapTag(row as TagRow);
}

export async function deleteTag(id: string): Promise<boolean> {
  // As tarefas guardam IDs em arrays, sem cascade: excluir do catálogo retira
  // a etiqueta da exibição sem apagar tarefas ou alterar outros campos.
  const row = unwrap(await getSupabase().from("tags").delete().eq("id", id).eq("kind", "canal").select("id").maybeSingle());
  return Boolean(row);
}

// ---------- Tarefas ----------

export type TaskInput = {
  projectId: string;
  createdBy?: string;
  name: string;
  kind?: TaskKind;
  dueDate?: string;
  assigneeId?: string;
  assigneeSource?: "manual" | "captacao" | "cliente";
  description?: string;
  images?: string[];
  driveLink?: string;
  formatTagIds?: string[];
  channelTagIds?: string[];
  categoryTagIds?: string[];
  status?: TaskStatus;
  planId?: string;
  captacaoId?: string;
  sequenceOrder?: number;
  seasonal?: boolean;
  isAd?: boolean;
};

type TaskRow = {
  id: string;
  project_id: string;
  name: string;
  kind: TaskKind | null;
  due_date: string | null;
  assignee_id: string | null;
  assignee_source: "manual" | "captacao" | "cliente" | null;
  description: string | null;
  images: string[];
  drive_link: string | null;
  format_tag_ids: string[];
  channel_tag_ids: string[];
  category_tag_ids: string[];
  lists: TaskListKind[];
  status: TaskStatus;
  status_history: StatusHistoryEntry[];
  comments: Task["comments"];
  plan_id: string | null;
  captacao_id: string | null;
  sequence_order: number | null;
  seasonal: boolean | null;
  is_ad: boolean | null;
  paid_as: Task["paidAs"] | null;
  created_at: string;
  updated_at: string;
};

function mapTask(row: TaskRow): Task {
  const comments = row.comments ?? [];
  return {
    id: row.id,
    projectId: row.project_id,
    createdBy: comments.find((comment) => comment.kind === "activity" && comment.fieldKey === "created")?.authorMemberId,
    name: row.name,
    kind: row.kind ?? "tarefa",
    dueDate: row.due_date ?? undefined,
    assigneeId: row.assignee_id ?? undefined,
    assigneeSource: row.assignee_source ?? undefined,
    description: row.description ?? undefined,
    images: row.images ?? [],
    driveLink: row.drive_link ?? undefined,
    formatTagIds: row.format_tag_ids ?? [],
    channelTagIds: row.channel_tag_ids ?? [],
    categoryTagIds: row.category_tag_ids ?? [],
    lists: row.lists ?? [],
    status: row.status,
    statusHistory: row.status_history ?? [],
    comments,
    planId: row.plan_id ?? undefined,
    captacaoId: row.captacao_id ?? undefined,
    sequenceOrder: row.sequence_order ?? undefined,
    seasonal: row.seasonal ?? false,
    isAd: row.is_ad ?? false,
    paidAs: row.paid_as ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// O kind do plano dono viaja junto com a tarefa (ver Task.planKind em types).
// É o que decide as seções da descrição: marca não tem roteiro nem legenda.
// Uma consulta só, e nenhuma quando não há item de plano no lote — o caminho
// da tarefa avulsa (inclusive o autosave) não paga nada por isso.
async function attachPlanKind(tasks: Task[]): Promise<Task[]> {
  const planIds = [...new Set(tasks.map((task) => task.planId).filter(Boolean))] as string[];
  if (!planIds.length) return tasks;
  const rows = unwrap(await getSupabase().from("plans").select("id, kind").in("id", planIds)) as { id: string; kind: PlanKind }[];
  const kindByPlan = new Map(rows.map((row) => [row.id, row.kind]));
  return tasks.map((task) => (task.planId ? { ...task, planKind: kindByPlan.get(task.planId) } : task));
}

// ---------- Automação estratégica ⇄ criativa ----------
// 100% derivada do status — não existe mais um valor manual independente.
// Ao entrar em qualquer status dos grupos em_andamento/feita (a partir de
// pronto_para_criacao) pela primeira vez, a tarefa vira "criativa"; ao
// voltar pra qualquer status do grupo nao_iniciada, volta a "estrategica".
const STATUS_GROUP_BY_VALUE: Record<TaskStatus, StatusGroup> = Object.fromEntries(
  TASK_STATUSES.map((s) => [s.value, s.group]),
) as Record<TaskStatus, StatusGroup>;

function deriveListsForStatus(status: TaskStatus): TaskListKind[] {
  return STATUS_GROUP_BY_VALUE[status] === "nao_iniciada" ? ["estrategica"] : ["criativa"];
}

function dedupeIds(ids: string[]): string[] {
  return Array.from(new Set(ids.filter(Boolean)));
}

function openStatusHistory(status: TaskStatus, at: string, assigneeId: string | null): StatusHistoryEntry[] {
  return [{ status, enteredAt: at, exitedAt: null, assigneeId }];
}

export type TaskQueryScope = { projectIds?: string[] | "all"; listKinds?: TaskListKind[] | "all"; includeArchivedPlans?: boolean; assigneeId?: string };

function tasksQuery(columns: string, scope: TaskQueryScope) {
  let query = getSupabase().from("tasks").select(scope.includeArchivedPlans ? columns : `${columns},plan:plans!inner(period_month,status)`);
  if (!scope.includeArchivedPlans) query = query
    .or(`period_month.is.null,period_month.gte.${currentMonthKey()}`, { referencedTable: "plan" })
    .not("plan.status", "in", "(completed,archived)");
  if (scope.projectIds && scope.projectIds !== "all") query = query.in("project_id", scope.projectIds);
  if (scope.assigneeId) query = query.eq("assignee_id", scope.assigneeId);
  if (scope.listKinds && scope.listKinds !== "all") {
    // Sem lista continua visível, como em filterTasksByListAccess. Os valores
    // vêm do enum interno, nunca de uma expressão PostgREST enviada pelo cliente.
    const kinds = scope.listKinds.filter((kind) => kind === "estrategica" || kind === "criativa");
    query = query.or(`lists.is.null,lists.eq.{}${kinds.length ? `,lists.ov.{${kinds.join(",")}}` : ""}`);
  }
  return query;
}

export type TaskSummary = Pick<Task, "projectId" | "status" | "dueDate" | "lists">;

// Cards de projetos só precisam de contagens, nunca comentários, imagens ou copy.
export async function listTaskSummaries(scope: TaskQueryScope = {}): Promise<TaskSummary[]> {
  if (Array.isArray(scope.projectIds) && !scope.projectIds.length) return [];
  const tasks: TaskSummary[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = unwrap(await tasksQuery("id, project_id, status, due_date, lists", scope).order("id").range(offset, offset + 999)) as Pick<TaskRow, "project_id" | "status" | "due_date" | "lists">[];
    tasks.push(...page.map((row) => ({ projectId: row.project_id, status: row.status, dueDate: row.due_date ?? undefined, lists: row.lists ?? [] })));
    if (page.length < 1000) return tasks;
  }
}

// A aba Planos conta inclusive itens históricos sem baixar conteúdo ou comentários.
export async function listPlanProgressItems(scope: TaskQueryScope) {
  const items: Pick<Task, "projectId" | "planId" | "status" | "kind" | "lists" | "formatTagIds" | "assigneeId" | "dueDate">[] = [];
  if (Array.isArray(scope.projectIds) && !scope.projectIds.length) return items;
  for (let offset = 0; ; offset += 1000) {
    const page = unwrap(await tasksQuery("id,project_id,plan_id,status,kind,lists,format_tag_ids,assignee_id,due_date", { ...scope, includeArchivedPlans: true })
      .order("id").range(offset, offset + 999)) as Pick<TaskRow, "project_id" | "plan_id" | "status" | "kind" | "lists" | "format_tag_ids" | "assignee_id" | "due_date">[];
    for (const row of page) {
      if (row.plan_id) items.push({
        planId: row.plan_id, projectId: row.project_id, status: row.status, kind: row.kind ?? "tarefa",
        lists: row.lists ?? [], formatTagIds: row.format_tag_ids ?? [], assigneeId: row.assignee_id ?? undefined,
        dueDate: row.due_date ?? undefined,
      });
    }
    if (page.length < 1000) return items;
  }
}

const TASK_LIST_COLUMNS = "id,project_id,name,kind,due_date,assignee_id,assignee_source,drive_link,format_tag_ids,channel_tag_ids,category_tag_ids,lists,status,plan_id,captacao_id,sequence_order,seasonal,is_ad,created_at,updated_at";
// O Dashboard mede quem mexeu e quando, não o que foi escrito. O histórico chega
// enxuto do banco (ver a migração do dashboard_comments), sem textos nem imagens.
const TASK_METRIC_COLUMNS = TASK_LIST_COLUMNS + ",status_history";
const TASK_PRODUCTION_COLUMNS = "id,project_id,name,kind,due_date,assignee_id,format_tag_ids,paid_as,status,status_history,comments,captacao_id,created_at,updated_at";

export async function listTasks(options: TaskQueryScope & { all?: boolean; projection?: "list" | "production" } = {}): Promise<Task[]> {
  if (Array.isArray(options.projectIds) && !options.projectIds.length) return [];
  const columns = options.projection === "list" ? TASK_LIST_COLUMNS : options.projection === "production" ? TASK_PRODUCTION_COLUMNS : "*";
  const rows: TaskRow[] = [];
  if (options.all) {
    for (let offset = 0; ; offset += 1000) {
      const page = unwrap(await tasksQuery(columns, options).order("id").range(offset, offset + 999)) as TaskRow[];
      rows.push(...page);
      if (page.length < 1000) break;
    }
  } else {
    rows.push(...unwrap(await tasksQuery(columns, options)) as TaskRow[]);
  }
  const mapped = rows.map(mapTask);
  const tasks = options.projection === "list" ? mapped.map((task) => ({
    ...task, preview: true, comments: [], images: [],
  })) : options.projection === "production" ? mapped.map((task) => ({
    ...task, comments: task.comments.filter((comment) => comment.kind === "activity" && ["assigneeId", "status"].includes(comment.fieldKey || "")),
  })) : await attachPlanKind(mapped);
  return tasks.sort((a, b) => (a.dueDate || "9999-99-99").localeCompare(b.dueDate || "9999-99-99"));
}

// A tela de Tarefas: a lista leve mais o histórico só de quem está em criação,
// que é o que o timer lê. Vem à parte para não carregar o de cada demanda.
export async function listTasksWithTimers(scope: TaskQueryScope): Promise<Task[]> {
  if (Array.isArray(scope.projectIds) && !scope.projectIds.length) return [];
  const [tasks, running] = await Promise.all([
    listTasks({ ...scope, all: true, projection: "list" }),
    tasksQuery("id,status_history", scope).eq("status", "em_criacao").then(unwrap),
  ]);
  const histories = new Map((running as Pick<TaskRow, "id" | "status_history">[]).map((row) => [row.id, row.status_history ?? []]));
  return tasks.map((task) => (histories.has(task.id) ? { ...task, statusHistory: histories.get(task.id)! } : task));
}

/** A fila de uma pessoa: o que é dos clientes dela mais o que está no nome dela,
 * mesmo em cliente de outra equipe. É a regra de podeAbrirTarefa (ver authz). */
export async function listMemberQueue(scope: Pick<TaskQueryScope, "projectIds" | "listKinds">, memberId: string): Promise<Task[]> {
  const everything = (scope.projectIds ?? "all") === "all" && (scope.listKinds ?? "all") === "all";
  const [tasks, own] = await Promise.all([listTasksWithTimers(scope), everything ? [] : listTasksWithTimers({ assigneeId: memberId })]);
  const known = new Set(tasks.map((task) => task.id));
  const extra = own.filter((task) => !known.has(task.id));
  return extra.length ? [...tasks, ...extra].sort((a, b) => (a.dueDate || "9999-99-99").localeCompare(b.dueDate || "9999-99-99")) : tasks;
}

// Só o necessário para decidir há quanto tempo cada demanda da pessoa espera o
// play (ver lib/ready-nudge.ts) — sem comentários, imagens ou copy.
export async function listReadyTasksForAssignee(memberId: string): Promise<import("./ready-nudge").ReadyTask[]> {
  const rows = unwrap(await tasksQuery("id,name,project_id,status,status_history,assignee_id,updated_at", {}).eq("assignee_id", memberId).eq("status", "pronto_para_criacao")) as Pick<TaskRow, "id" | "name" | "project_id" | "status" | "status_history" | "assignee_id" | "updated_at">[];
  return rows.map((row) => ({ id: row.id, name: row.name, projectId: row.project_id, status: row.status, statusHistory: row.status_history ?? [], assigneeId: row.assignee_id ?? undefined, updatedAt: row.updated_at }));
}

// Contagens são opcionais no calendário. A fila principal nunca baixa os JSONs
// de comentários/anexos só para mostrar nomes, prazos e responsáveis.
export async function listTaskCounts(scope: TaskQueryScope) {
  if (Array.isArray(scope.projectIds) && !scope.projectIds.length) return [];
  const counts: { id: string; commentCount: number; imageCount: number }[] = [];
  for (let offset = 0; ; offset += 500) {
    const rows = unwrap(await tasksQuery("id,comments,images", scope).order("id").range(offset, offset + 499)) as Pick<TaskRow, "id" | "comments" | "images">[];
    counts.push(...rows.map((row) => ({ id: row.id, commentCount: (row.comments ?? []).filter((comment) => comment.kind !== "activity").length, imageCount: (row.images ?? []).length })));
    if (rows.length < 500) return counts;
  }
}

/** As tarefas do Dashboard, com os planos de meses encerrados. */
export async function listTasksForMetrics(scope: TaskQueryScope): Promise<Task[]> {
  if (Array.isArray(scope.projectIds) && !scope.projectIds.length) return [];
  const read = async (comments: string) => {
    const rows: TaskRow[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await tasksQuery(`${TASK_METRIC_COLUMNS},${comments}`, { ...scope, includeArchivedPlans: true }).order("id").range(offset, offset + 999);
      if (error) return { rows, error };
      rows.push(...(data as unknown as TaskRow[]));
      if (data.length < 1000) return { rows, error: null };
    }
  };
  let result = await read("comments:dashboard_comments");
  // Banco ainda sem a função: lê o histórico inteiro, mais devagar.
  if (result.error?.code === "42703") result = await read("comments");
  if (result.error) throw new Error(result.error.message);
  return result.rows.map(mapTask).sort((a, b) => (a.dueDate || "9999-99-99").localeCompare(b.dueDate || "9999-99-99"));
}

export async function getTask(id: string): Promise<Task | undefined> {
  const row = unwrap(await getSupabase().from("tasks").select("*").eq("id", id).maybeSingle());
  if (!row) return undefined;
  const [task] = await attachPlanKind([mapTask(row as TaskRow)]);
  return task;
}

// ---------- Plano mensal ----------
// O mês da criação é o padrão. Escolhas explícitas permanecem até transferência.

async function findOrCreateMonthlyPlan(projectId: string, month: string, createdBy?: string): Promise<string> {
  const db = getSupabase();
  const find = async () => (unwrap(await db.from("plans").select("id").eq("project_id", projectId).eq("period_month", month).eq("track", "organic").maybeSingle()) as { id: string } | null)?.id;
  const existing = await find();
  if (existing) return existing;
  const project = unwrap(await db.from("projects").select("name").eq("id", projectId).single()) as { name: string };
  const now = nowIso();
  const created = await db.from("plans").insert({
    id: newId(), project_id: projectId, title: monthlyPlanTitle(project.name, month), kind: "content", status: "draft",
    source: "native", period_month: month, track: "organic", created_by: createdBy || null, created_at: now, updated_at: now,
  }).select("id").single();
  // Duas criações ao mesmo tempo: o índice único deixa uma só, a outra usa a que ficou.
  if (created.error) {
    const winner = await find();
    if (winner) return winner;
    throw new Error(created.error.message);
  }
  return (created.data as { id: string }).id;
}

/** O pacote equivalente no plano de destino (mesmo nome e tipo), criado com os
 * mesmos responsáveis e a mesma data quando ainda não existe. */
async function equivalentCaptacao(captacaoId: string, targetPlanId: string): Promise<string | null> {
  const db = getSupabase();
  const source = unwrap(await db.from("plan_captacoes").select("*").eq("id", captacaoId).maybeSingle()) as PlanCaptacaoRow | null;
  if (!source) return null;
  if (source.plan_id === targetPlanId) return source.id;
  const [sourcePlan, targetPlan] = await Promise.all([getPlan(source.plan_id), getPlan(targetPlanId)]);
  if (!sourcePlan || !targetPlan || sourcePlan.projectId !== targetPlan.projectId) throw new TaskRuleError("Escolha um pacote deste cliente.");
  const found = unwrap(await db.from("plan_captacoes").select("id").eq("plan_id", targetPlanId).eq("label", source.label).eq("package_kind", source.package_kind).maybeSingle()) as { id: string } | null;
  if (found) return found.id;
  const created = unwrap(await db.from("plan_captacoes").insert({
    id: newId(), plan_id: targetPlanId, label: source.label, sequence_order: source.sequence_order, package_kind: source.package_kind,
    recording_assignee_id: source.recording_assignee_id, editing_assignee_id: source.editing_assignee_id, ...(source.client_produces ? { client_produces: true } : {}), created_at: nowIso(),
  }).select("id").single()) as { id: string };
  const event = unwrap(await db.from("plan_events").select("*").in("event_type", [`captacao:${source.id}`, `producao:${source.id}`]).limit(1).maybeSingle()) as PlanEventRow | null;
  if (event) {
    unwrap(await db.from("plan_events").insert({
      id: newId(), project_id: event.project_id, title: event.title, event_type: `${event.event_type.split(":")[0]}:${created.id}`,
      event_date: event.event_date, created_by: event.created_by, created_at: nowIso(),
    }));
  }
  return created.id;
}

/** Toda tarefa recebe um plano; escolhas explícitas não dependem do prazo. */
async function monthlyPlacement(task: { projectId: string; kind: string; dueDate?: string | null; planId?: string | null; captacaoId?: string | null }, createdBy?: string): Promise<{ planId: string; captacaoId: string | null }> {
  const planId = task.planId || await findOrCreateMonthlyPlan(task.projectId, currentMonthKey(), createdBy);
  const plan = await getPlan(planId);
  if (!plan || plan.projectId !== task.projectId) throw new TaskRuleError("Escolha um plano deste cliente.");
  if (isPlanClosed(plan)) throw new TaskRuleError("Este plano está encerrado. Escolha o mês atual, um mês futuro ou uma campanha em andamento.");
  return { planId, captacaoId: task.captacaoId ? await equivalentCaptacao(task.captacaoId, planId) : null };
}

/** Garante o orgânico do mês atual e dos dois seguintes, mesmo sem tarefas. O
 * de tráfego pago só existe quando alguém cria: nem todo cliente anuncia. */
export async function ensureMonthlyPlans(projectIds: string[]): Promise<void> {
  if (!projectIds.length) return;
  const month = currentMonthKey();
  const months = [0, 1, 2].map(offset => moveMonth(month, offset));
  const existing = unwrap(await getSupabase().from("plans").select("project_id,period_month").in("project_id", projectIds).in("period_month", months).eq("track", "organic")) as { project_id: string; period_month: string }[];
  const known = new Set(existing.map(p => `${p.project_id}:${p.period_month}`));
  for (const projectId of projectIds) {
    await Promise.all(months.filter(m => !known.has(`${projectId}:${m}`)).map(m => findOrCreateMonthlyPlan(projectId, m)));
  }
}

export async function maintainMonthlyPlans(date = todayIso()): Promise<number> {
  const projects = (await listProjects()).filter(p => p.status === "ativo");
  await ensureMonthlyPlans(projects.map(p => p.id));
  const month = date.slice(0, 7);
  const plans = (await listPlans()).filter(p => p.periodMonth && (p.periodMonth < month || (p.periodMonth === month && Number(date.slice(8)) >= 25)));
  if (!plans.length) return 0;
  const tasks = await listTasks({ projectIds: projects.map(p => p.id), all: true, projection: "list", includeArchivedPlans: true });
  const managers = (await listMembers()).filter(m => m.active && (m.role === "dono" || m.role === "social_media"));
  let count = 0;
  for (const plan of plans) {
    const pending = tasks.filter(t => t.planId === plan.id && t.status !== "finalizado" && t.status !== "problema");
    if (!pending.length) continue;
    const recipients = new Set([...pending.map(t => t.assigneeId).filter((id): id is string => Boolean(id)), ...managers.map(m => m.id)]);
    await createNotifications([...recipients].map(recipientMemberId => ({
      recipientMemberId, type: "task_overdue" as const,
      title: isPlanClosed(plan, month) ? "Pendências de plano encerrado" : "O mês está terminando",
      body: `${plan.title}: ${pending.length} tarefas pendentes. Transfira as que precisam continuar para outro plano.`,
      actionUrl: `/planos?cliente=${plan.projectId}`,
      dedupeKey: `plan-rollover:${month}:${plan.id}:${recipientMemberId}`,
    })));
    count += pending.length;
  }
  return count;
}

export async function createTask(input: TaskInput): Promise<Task> {
  const placement = await monthlyPlacement({ projectId: input.projectId, kind: input.kind || "tarefa", dueDate: input.dueDate, planId: input.planId, captacaoId: input.captacaoId }, input.createdBy);
  if (placement) input = { ...input, planId: placement.planId, captacaoId: placement.captacaoId ?? undefined };
  const name = titleWithoutClient(input.name, (await getProject(input.projectId))?.name ?? "");
  const now = nowIso();
  // Por padrão o conteúdo nasce em rascunho. Um status de aprovação
  // informado explicitamente inicia a rodada correspondente.
  const status = input.status || "rascunho";
  if (status === "aprovacao_copy" || status === "para_aprovacao") {
    const blocked = approvalBlock({
      ...input, status, kind: input.kind || "tarefa", formatTagIds: input.formatTagIds ?? [],
      planKind: input.planId ? (await getPlan(input.planId))?.kind : undefined,
    });
    if (blocked) throw new TaskRuleError(blocked);
  }
  let assigneeId = input.assigneeId || null;
  let assigneeSource = input.assigneeSource || (assigneeId ? "manual" : null);
  if (!assigneeId && input.captacaoId) {
    const capture = unwrap(await getSupabase().from("plan_captacoes").select("*").eq("id", input.captacaoId).maybeSingle()) as PlanCaptacaoRow | null;
    assigneeId = capture?.editing_assignee_id || null;
    assigneeSource = capture?.client_produces ? "cliente" : "captacao";
  }
  const row = unwrap(
    await getSupabase()
      .from("tasks")
      .insert({
        id: newId(),
        project_id: input.projectId,
        name,
        kind: input.kind || "tarefa",
        due_date: input.dueDate || null,
        assignee_id: assigneeId,
        assignee_source: assigneeSource,
        description: input.description?.trim() || null,
        images: dedupeIds(input.images ?? []),
        drive_link: input.driveLink?.trim() || null,
        format_tag_ids: await onePieceType(input.formatTagIds ?? []),
        channel_tag_ids: dedupeIds(input.channelTagIds ?? []),
        category_tag_ids: dedupeIds(input.categoryTagIds ?? []),
        // lists é sempre derivado do status inicial — um valor manual em
        // input.lists seria sobrescrito na primeira troca de status mesmo,
        // então nem aceitamos ele aqui (ver deriveListsForStatus acima).
        lists: deriveListsForStatus(status),
        status,
        status_history: openStatusHistory(status, now, assigneeId),
        // A autoria mora no histórico da tarefa para manter a implantação
        // retrocompatível com bancos que ainda não têm uma coluna dedicada.
        // Também evita confundir a primeira edição com a criação real.
        comments: input.createdBy ? [{
          id: newId(), author: "Sistema", authorMemberId: input.createdBy,
          text: "", createdAt: now, kind: "activity", fieldKey: "created",
          oldValue: null, newValue: name,
        }] : [],
        plan_id: input.planId || null,
        captacao_id: input.captacaoId || null,
        sequence_order: input.sequenceOrder ?? null,
        seasonal: input.seasonal ?? false,
        is_ad: input.isAd ?? false,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single(),
  );
  const [task] = await attachPlanKind([mapTask(row as TaskRow)]);
  await syncApprovalRoundFromTask(task);
  return task;
}

// Cria uma cópia independente da tarefa — mesmos dados, mas id, comentários e
// histórico de status novos (a cópia começa a contar tempo do zero no status
// atual, e não herda os comentários do original).
export async function duplicateTask(id: string, createdBy?: string): Promise<Task | undefined> {
  const current = await getTask(id);
  if (!current) return undefined;
  return createTask({
    projectId: current.projectId,
    createdBy,
    name: `${current.name} (cópia)`,
    kind: current.kind,
    dueDate: current.dueDate,
    assigneeId: current.assigneeId,
    assigneeSource: current.assigneeSource,
    description: current.description,
    images: current.images,
    driveLink: current.driveLink,
    formatTagIds: current.formatTagIds,
    channelTagIds: current.channelTagIds,
    categoryTagIds: current.categoryTagIds,
    // A cópia não vai para o cliente sozinha: quem duplicou ainda vai mexer nela.
    status: current.status === "aprovacao_copy" || current.status === "para_aprovacao" ? "rascunho" : current.status,
    planId: current.planId,
    captacaoId: current.captacaoId,
    sequenceOrder: current.sequenceOrder,
    seasonal: current.seasonal,
    isAd: current.isAd,
  });
}

/** Regra de negócio que impede a alteração e pode ser dita a quem está na tela. */
export class TaskRuleError extends Error {}

export async function updateTask(
  id: string,
  patch: Partial<Omit<TaskInput, "assigneeId">> & { assigneeId?: string | null; timer?: "pausar" | "retomar" },
  actorMemberId?: string,
): Promise<Task | undefined> {
  const current = await getTask(id);
  if (!current) return undefined;

  if (current.planId) {
    const sourcePlan = await getPlan(current.planId);
    if (sourcePlan && isPlanClosed(sourcePlan)) {
      const changes = Object.entries(patch).filter(([, value]) => value !== undefined);
      if (!patch.planId || patch.planId === current.planId || changes.some(([key]) => key !== "planId")) {
        throw new TaskRuleError("Este plano está encerrado. Transfira a tarefa para outro plano para continuar.");
      }
    }
  }

  // Conteúdo incompleto não vai para o cliente, nem no texto nem no material, e
  // quem já está em aprovação não perde o que estava preenchido.
  const blocked = approvalBlock({
    status: patch.status ?? current.status,
    name: patch.name ?? current.name,
    driveLink: patch.driveLink !== undefined ? patch.driveLink : current.driveLink,
    dueDate: patch.dueDate !== undefined ? patch.dueDate : current.dueDate,
    formatTagIds: patch.formatTagIds ?? current.formatTagIds,
    description: patch.description !== undefined ? patch.description : current.description,
    kind: patch.kind ?? current.kind,
    planId: current.planId,
    planKind: current.planKind,
  }, current);
  if (blocked) throw new TaskRuleError(`${blocked} ${patch.status && patch.status !== current.status ? "A tarefa continua no status atual." : "A alteração não foi salva."}`);

  // A data de uma tarefa atrasada já foi travada aqui, pra ninguém "resolver"
  // o atraso empurrando o prazo. Na prática a trava impedia o único conserto
  // que importa: quando o cliente demora pra aprovar, o plano inteiro atrasa
  // junto e replanejar é obrigatório. O atraso continua registrado no aviso ao
  // lado do prazo e no histórico de status, que é onde ele tem que aparecer.

  const changedAt = nowIso();
  const update: Record<string, unknown> = { updated_at: changedAt };
  if (patch.projectId !== undefined) update.project_id = patch.projectId;
  if (patch.name !== undefined) update.name = titleWithoutClient(patch.name, (await getProject(patch.projectId ?? current.projectId))?.name ?? "");
  if (patch.kind !== undefined) update.kind = patch.kind;
  if (patch.dueDate !== undefined) update.due_date = patch.dueDate || null;
  if (patch.assigneeId !== undefined) {
    update.assignee_id = patch.assigneeId || null;
    update.assignee_source = patch.assigneeSource || "manual";
  }
  if (patch.description !== undefined) update.description = patch.description.trim() || null;
  if (patch.images !== undefined) update.images = dedupeIds(patch.images);
  if (patch.driveLink !== undefined) update.drive_link = patch.driveLink.trim() || null;
  if (patch.formatTagIds !== undefined) {
    update.format_tag_ids = await onePieceType(patch.formatTagIds);
    // Trocou o tipo: o valor da peça volta a seguir a tabela.
    if (String(patch.formatTagIds) !== String(current.formatTagIds)) update.paid_as = null;
  }
  if (patch.channelTagIds !== undefined) update.channel_tag_ids = dedupeIds(patch.channelTagIds);
  if (patch.categoryTagIds !== undefined) update.category_tag_ids = dedupeIds(patch.categoryTagIds);
  if (patch.planId !== undefined) update.plan_id = patch.planId || null;
  if (patch.captacaoId !== undefined) {
    update.captacao_id = patch.captacaoId || null;
    if (patch.assigneeId === undefined && inheritsCaptureEditor(current.assigneeId, current.assigneeSource)) {
      const capture = patch.captacaoId
        ? unwrap(await getSupabase().from("plan_captacoes").select("*").eq("id", patch.captacaoId).maybeSingle()) as PlanCaptacaoRow | null
        : null;
      update.assignee_id = capture?.editing_assignee_id || null;
      update.assignee_source = patch.captacaoId ? capture?.client_produces ? "cliente" : "captacao" : null;
    }
  }
  if (patch.sequenceOrder !== undefined) update.sequence_order = patch.sequenceOrder;
  if (patch.seasonal !== undefined) update.seasonal = patch.seasonal;
  if (patch.isAd !== undefined) update.is_ad = patch.isAd;

  // Só a escolha de plano/cliente transfere a tarefa; mudar prazo não transfere.
  if (patch.planId !== undefined || patch.projectId !== undefined) {
    const placement = await monthlyPlacement({
      projectId: patch.projectId ?? current.projectId,
      kind: patch.kind ?? current.kind,
      planId: patch.planId !== undefined ? patch.planId : patch.projectId !== current.projectId ? undefined : current.planId,
      captacaoId: patch.captacaoId !== undefined ? patch.captacaoId : patch.projectId && patch.projectId !== current.projectId ? undefined : current.captacaoId,
    }, actorMemberId);
    update.plan_id = placement.planId;
    update.captacao_id = placement.captacaoId;
  }

  if (patch.timer && current.status !== "em_criacao") throw new TaskRuleError("Só dá para pausar uma tarefa em criação.");
  if (patch.timer) update.status_history = pauseCreation(current.statusHistory, patch.timer === "pausar", changedAt);

  if (patch.status !== undefined && patch.status !== current.status) {
    update.status = patch.status;
    update.status_history = transitionStatusHistory(current.statusHistory, patch.status, changedAt, update.assignee_id !== undefined ? update.assignee_id as string | null : current.assigneeId ?? null);
    // lists é sempre recalculado a partir do novo status — nunca aceito
    // manualmente (ver deriveListsForStatus).
    update.lists = deriveListsForStatus(patch.status);
  }

  const row = unwrap(await getSupabase().from("tasks").update(update).eq("id", id).select().maybeSingle());
  if (!row) return undefined;
  let [updated] = await attachPlanKind([mapTask(row as TaskRow)]);
  if (updated.status === "pronto_para_criacao" && current.status !== updated.status) updated = await keepCaptureEditor(updated, patch.assigneeId);
  const tracked: [string, unknown, unknown][] = [
    ["name", current.name, updated.name], ["projectId", current.projectId, updated.projectId], ["assigneeId", current.assigneeId ?? null, updated.assigneeId ?? null],
    ["status", current.status, updated.status], ["dueDate", current.dueDate ?? null, updated.dueDate ?? null], ["seasonal", current.seasonal, updated.seasonal], ["isAd", current.isAd, updated.isAd],
    ["kind", current.kind, updated.kind], ["description", current.description ?? null, updated.description ?? null], ["driveLink", current.driveLink ?? null, updated.driveLink ?? null],
    ["formatTagIds", current.formatTagIds, updated.formatTagIds], ["channelTagIds", current.channelTagIds, updated.channelTagIds], ["categoryTagIds", current.categoryTagIds, updated.categoryTagIds],
    ["planId", current.planId ?? null, updated.planId ?? null], ["captacaoId", current.captacaoId ?? null, updated.captacaoId ?? null], ["sequenceOrder", current.sequenceOrder ?? null, updated.sequenceOrder ?? null],
    // Registra a alteração sem duplicar URLs ou imagens serializadas no histórico.
    ["images", current.images.length, updated.images.length],
  ];
  const changes = tracked.filter(([, before, after]) => JSON.stringify(before) !== JSON.stringify(after));
  if (changes.length) {
    const createdAt = changedAt;
    const activityRow = await appendComments(id, createActivityComments(changes, actorMemberId, createdAt, newId));
    if (activityRow) [updated] = await attachPlanKind([mapTask(activityRow as TaskRow)]);
  }
  await syncApprovalRoundFromTask(updated);
  // Tarefa completa em "Para aprovação": o grupo do cliente recebe o aviso com
  // o link do material. É o único aviso automático de aprovação.
  if (updated.status !== current.status && updated.status === "para_aprovacao" && !missingForApproval(updated).length) {
    void queueTaskNotice(updated.projectId, updated.id);
  }
  return updated;
}

// O banco passa toda demanda pronta para criação para o design. Vídeo gravado em
// pacote de captação é editado por quem o pacote diz, então volta para essa
// pessoa. O gatilho só age na troca de status, por isso este ajuste permanece.
async function keepCaptureEditor(task: Task, chosen?: string | null): Promise<Task> {
  if (!task.captacaoId) return task;
  const db = getSupabase();
  const pack = unwrap(await db.from("plan_captacoes").select("package_kind, editing_assignee_id, client_produces").eq("id", task.captacaoId).maybeSingle()) as Pick<PlanCaptacaoRow, "package_kind" | "editing_assignee_id" | "client_produces"> | null;
  const editor = chosen || pack?.editing_assignee_id;
  if (pack?.package_kind !== "capture" || pack.client_produces || !editor || editor === task.assigneeId) return task;
  const history = task.statusHistory.map((entry, index) => index === task.statusHistory.length - 1 && !entry.exitedAt ? { ...entry, assigneeId: editor } : entry);
  const row = unwrap(await db.from("tasks").update({ assignee_id: editor, assignee_source: chosen ? "manual" : "captacao", status_history: history }).eq("id", task.id).eq("status", "pronto_para_criacao").select().maybeSingle());
  return row ? (await attachPlanKind([mapTask(row as TaskRow)]))[0] : task;
}

// "timeline": tudo o que aconteceu, com as edições menores sem os valores.
// "full": o histórico completo de edições, com o antes e o depois de cada uma
// — é o que permite restaurar.
export async function listTaskActivity(taskId: string, mode: "timeline" | "full" = "timeline"): Promise<import("./types").TaskActivityEvent[]> {
  const row = unwrap(await getSupabase().from("tasks").select("comments").eq("id", taskId).maybeSingle()) as { comments: Task["comments"] } | null;
  const events = (row?.comments ?? []).filter((comment) => comment.kind === "activity" && comment.fieldKey);
  const actorIds = [...new Set(events.map((event) => event.authorMemberId).filter(Boolean))] as string[];
  const members = actorIds.length ? unwrap(await getSupabase().from("members").select("id, name").in("id", actorIds)) as { id: string; name: string }[] : [];
  const names = new Map(members.map((member) => [member.id, member.name]));
  return taskActivity(row?.comments ?? [], taskId, names, mode);
}

async function syncApprovalRoundFromTask(task: Pick<Task, "id" | "planId" | "status" | "driveLink">, legacyOnly = false) {
  if (!task.planId) return;
  const db = getSupabase();
  const current = unwrap(await db.from("plan_item_approvals").select("status, review_version").eq("task_id", task.id).maybeSingle()) as { status: PlanApprovalStatus; review_version: number } | null;
  // Ler o portal nunca reabre uma decisão de criativo já registrada.
  if (legacyOnly && current && current.review_version >= 100) return;
  const nextVersion = nextApprovalReviewVersion(
    current ? { status: current.status, reviewVersion: current.review_version } : undefined,
    task.status,
    Boolean(task.driveLink?.trim()),
  );
  if (nextVersion === undefined) return;
  const values = { status: "pending", review_version: nextVersion, updated_at: nowIso() };
  // Somente a requisição que ainda encontra a versão lida pode abri-la.
  // Leituras concorrentes do portal não duplicam rodadas nem seu histórico.
  const changed = current
    ? unwrap(await db.from("plan_item_approvals").update(values).eq("task_id", task.id).eq("status", current.status).eq("review_version", current.review_version).select("task_id"))
    : unwrap(await db.from("plan_item_approvals").upsert({ task_id: task.id, ...values }, { onConflict: "task_id", ignoreDuplicates: true }).select("task_id"));
  if ((changed as { task_id: string }[]).length) unwrap(await db.from("plan_approval_events").insert({ id: newId(), task_id: task.id, action: "reopened", status: "pending", previous_status: current?.status || "pending", review_version: nextVersion, created_at: nowIso() }));
}

export class ApprovalResponseError extends Error {
  constructor(message: string, public statusCode = 409) {
    super(message);
  }
}

export class ApprovalRoundError extends Error {
  constructor(message: string, public blockers: string[] = []) {
    super(message);
  }
}

export async function openPlanApprovalRound(planId: string, stage: "copy" | "creative", selection?: string[]) {
  const plan = await getPlan(planId);
  if (!plan || isPlanClosed(plan)) throw new ApprovalRoundError("Este plano está encerrado e não aceita novas aprovações.");
  const tasks = await listPlanTasks(planId);
  if (!tasks.length) throw new ApprovalRoundError("Adicione conteúdos ao plano antes de abrir uma aprovação.");
  const approvals = await listPlanItemApprovals(tasks.map((task) => task.id));
  const byTask = new Map(approvals.map((approval) => [approval.taskId, approval]));

  const queue = tasks.filter(task => !selection || selection.includes(task.id)).map(task => ({ task, missing: missingForRound(task, byTask.get(task.id), stage) }));
  // Nada é pulado em silêncio: um item incompleto segura o envio e diz o que falta.
  const blockers = queue.flatMap(({ task, missing }) => missing?.length ? [`${task.name}: falta ${missing.join(", ")}`] : []);
  if (blockers.length) throw new ApprovalRoundError("Complete os conteúdos antes de enviar para aprovação.", blockers);
  const candidates = queue.filter(({ missing }) => missing).map(({ task }) => task);
  if (!candidates.length || (selection && candidates.length !== selection.length)) throw new ApprovalRoundError("A seleção mudou. Atualize o plano antes de enviar.");
  // A mudança de status já cria a revisão de cada item com controle de concorrência.
  for (const task of candidates) await updateTask(task.id, { status: stage === "copy" ? "aprovacao_copy" : "para_aprovacao" });
  const opened = await listPlanItemApprovals(candidates.map((task) => task.id));
  return { stage, version: Math.max(...opened.map((approval) => approval.reviewVersion)), opened: candidates.length };
}

export async function deleteTask(id: string): Promise<boolean> {
  const rows = unwrap(await getSupabase().from("tasks").delete().eq("id", id).select("id"));
  return (rows as unknown[]).length > 0;
}

// Só entra anexo que aponta para o nosso bucket: o comentário é renderizado
// como <img>/<audio> para o time inteiro, e uma URL de fora viraria rastreador.
function sanitizeAttachments(attachments: unknown): import("./types").CommentAttachment[] {
  if (!Array.isArray(attachments)) return [];
  const prefix = getSupabase().storage.from(getSupabaseStorageBucket()).getPublicUrl("").data.publicUrl;
  return attachments.flatMap((item): import("./types").CommentAttachment[] => {
    if (!item || typeof item !== "object") return [];
    const { type, url, durationMs } = item as Record<string, unknown>;
    if ((type !== "image" && type !== "audio") || typeof url !== "string" || !url.startsWith(prefix)) return [];
    return [{ type, url, ...(typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs > 0 ? { durationMs: Math.round(durationMs) } : {}) }];
  }).slice(0, 6);
}

// Comentário e histórico entram somando à lista no próprio banco, nunca
// regravando a lista lida antes: dois comentários ao mesmo tempo (o cliente
// pedindo ajuste enquanto alguém do time escreve) não apagam um ao outro.
async function appendComments(taskId: string, comments: Task["comments"]): Promise<TaskRow | undefined> {
  return (unwrap(await getSupabase().rpc("append_task_comments", { p_task_id: taskId, p_comments: comments })) as TaskRow[])[0];
}

export async function addComment(taskId: string, input: { author: string; authorMemberId?: string; mentionedMemberIds?: string[]; text: string; attachments?: unknown }): Promise<Task | undefined> {
  const current = await getTask(taskId);
  if (!current) return undefined;
  const commentId = newId();
  const requestedMentions = dedupeIds(input.mentionedMemberIds ?? []).filter((id) => id !== input.authorMemberId);
  const validMembers = requestedMentions.length ? new Set((await listMembers()).filter((member) => member.active).map((member) => member.id)) : new Set<string>();
  const mentionedMemberIds = requestedMentions.filter((id) => validMembers.has(id));
  const attachments = sanitizeAttachments(input.attachments);
  if (!input.text.trim() && !attachments.length) return current;
  const row = await appendComments(taskId, [{ id: commentId, author: input.author.trim() || "Equipe", authorMemberId: input.authorMemberId, mentionedMemberIds, text: input.text.trim(), ...(attachments.length ? { attachments } : {}), createdAt: nowIso() }]);
  if (row && mentionedMemberIds.length) {
    await createNotifications(mentionedMemberIds.map((memberId) => ({
      recipientMemberId: memberId, actorMemberId: input.authorMemberId, type: "mention" as const, taskId,
      title: `${input.author.trim() || "Alguém"} mencionou você`, body: input.text.trim() || "Enviou um anexo.", actionUrl: `/tarefas/${taskId}`,
      dedupeKey: `mention:${commentId}:${memberId}`,
    })));
  }
  return row ? mapTask(row as TaskRow) : undefined;
}

type NotificationRow = {
  id: string; recipient_member_id: string; actor_member_id: string | null; type: NotificationType;
  task_id: string | null; title: string; body: string; action_url: string | null; read_at: string | null; created_at: string;
};

function mapNotification(row: NotificationRow): Notification {
  return { id: row.id, recipientMemberId: row.recipient_member_id, actorMemberId: row.actor_member_id ?? undefined, type: row.type, taskId: row.task_id ?? undefined, title: row.title, body: row.body, actionUrl: row.action_url ?? undefined, readAt: row.read_at ?? undefined, createdAt: row.created_at };
}

export type NotificationInput = {
  recipientMemberId: string; actorMemberId?: string; type: NotificationType; taskId?: string;
  title: string; body?: string; actionUrl?: string; dedupeKey?: string;
};

export function isNotificationsTableMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /could not find the table ['"]?public\.notifications|relation ['"]?public\.notifications['"]? does not exist/i.test(message);
}

export async function createNotifications(inputs: NotificationInput[]): Promise<void> {
  if (!inputs.length || inTest()) return;
  try {
    const db = getSupabase();
    const keys = inputs.map((item) => item.dedupeKey).filter((key): key is string => Boolean(key));
    const existing = keys.length ? unwrap(await db.from("notifications").select("dedupe_key").in("dedupe_key", keys)) as { dedupe_key: string }[] : [];
    const existingKeys = new Set(existing.map((row) => row.dedupe_key));
    const rows = inputs.filter((item) => !item.dedupeKey || !existingKeys.has(item.dedupeKey)).map((item) => ({
      id: newId(), recipient_member_id: item.recipientMemberId, actor_member_id: item.actorMemberId || null,
      type: item.type, task_id: item.taskId || null, title: item.title, body: item.body || "",
      action_url: item.actionUrl || null, dedupe_key: item.dedupeKey || null, created_at: nowIso(),
    }));
    if (rows.length) unwrap(await db.from("notifications").insert(rows));
  } catch (error) {
    // Notificação é efeito secundário: banco desatualizado ou indisponível não
    // pode impedir comentário, criação de tarefa ou publicação de um aviso.
    console.error("[notifications] não foi possível criar notificações:", error);
  }
}

export async function notifyTaskAssigned(task: Task, actorMemberId?: string, previousAssigneeId?: string): Promise<void> {
  if (!task.assigneeId || task.assigneeId === previousAssigneeId || task.assigneeId === actorMemberId) return;
  const project = await getProject(task.projectId);
  await createNotifications([{ recipientMemberId: task.assigneeId, actorMemberId, type: "task_assigned", taskId: task.id, title: "Nova tarefa atribuída a você", body: `${task.name}${project ? ` · ${project.name}` : ""}`, actionUrl: `/tarefas/${task.id}`, dedupeKey: `assigned:${task.id}:${task.assigneeId}:${task.updatedAt}` }]);
}

export async function listNotificationsForMember(memberId: string, limit = 100): Promise<Notification[]> {
  try {
    const rows = unwrap(await getSupabase().from("notifications").select("*").eq("recipient_member_id", memberId).order("created_at", { ascending: false }).limit(limit));
    return (rows as NotificationRow[]).map(mapNotification);
  } catch (error) {
    if (isNotificationsTableMissing(error)) return [];
    throw error;
  }
}

/** Conta assuntos, não avisos: a mesma tarefa atrasada há dez dias vale um. */
export async function countUnreadNotifications(memberId: string): Promise<number> {
  try {
    const rows = unwrap(await getSupabase().from("notifications").select("id, type, task_id").eq("recipient_member_id", memberId).is("read_at", null).order("created_at", { ascending: false }).limit(1000)) as { id: string; type: NotificationType; task_id: string | null }[];
    return new Set(rows.map((row) => notificationKey({ id: row.id, type: row.type, taskId: row.task_id ?? undefined }))).size;
  } catch (error) {
    if (isNotificationsTableMissing(error)) return 0;
    throw error;
  }
}

/** Nome e foto, para mostrar quem fez. */
export async function listFaces(ids: string[]): Promise<{ id: string; name: string; avatarUrl: string | null }[]> {
  if (!ids.length) return [];
  const rows = unwrap(await getSupabase().from("members").select("id, name, avatar_url").in("id", ids)) as { id: string; name: string; avatar_url: string | null }[];
  return rows.map((row) => ({ id: row.id, name: row.name, avatarUrl: row.avatar_url }));
}

/** De que projeto é a tarefa de cada aviso, e se ela continua atrasada. */
export async function listNotificationTasks(taskIds: string[]): Promise<Record<string, NotificationTask>> {
  if (!taskIds.length) return {};
  const rows = unwrap(await getSupabase().from("tasks").select("id, project_id, due_date, status").in("id", dedupeIds(taskIds))) as { id: string; project_id: string; due_date: string | null; status: TaskStatus }[];
  return Object.fromEntries(rows.map((row) => [row.id, { projectId: row.project_id, overdue: isOverdue(row.due_date ?? undefined, row.status) }]));
}

export async function markNotificationsRead(ids: string[], memberId: string): Promise<void> {
  try { unwrap(await getSupabase().from("notifications").update({ read_at: nowIso() }).in("id", ids).eq("recipient_member_id", memberId).is("read_at", null)); }
  catch (error) { if (!isNotificationsTableMissing(error)) throw error; }
}

export async function markNotificationRead(id: string, memberId: string): Promise<boolean> {
  try {
    const rows = unwrap(await getSupabase().from("notifications").update({ read_at: nowIso() }).eq("id", id).eq("recipient_member_id", memberId).select("id"));
    return (rows as { id: string }[]).length > 0;
  } catch (error) { if (isNotificationsTableMissing(error)) return false; throw error; }
}

export async function markAllNotificationsRead(memberId: string): Promise<void> {
  try { unwrap(await getSupabase().from("notifications").update({ read_at: nowIso() }).eq("recipient_member_id", memberId).is("read_at", null)); }
  catch (error) { if (!isNotificationsTableMissing(error)) throw error; }
}

export async function createDailyOverdueNotifications(date = todayIso()): Promise<number> {
  let total = 0;
  for (let offset = 0; ; offset += 500) {
    const overdue = unwrap(await tasksQuery("id, name, due_date, assignee_id", {})
      .not("assignee_id", "is", null).lt("due_date", date)
      .in("status", OVERDUE_STATUSES)
      .order("id").range(offset, offset + 499)) as { id: string; name: string; due_date: string; assignee_id: string }[];
    await createNotifications(overdue.map((task) => ({ recipientMemberId: task.assignee_id, type: "task_overdue" as const, taskId: task.id, title: "Tarefa atrasada", body: `${task.name} venceu em ${task.due_date}`, actionUrl: `/tarefas/${task.id}`, dedupeKey: `overdue:${date}:${task.id}:${task.assignee_id}` })));
    total += overdue.length;
    if (overdue.length < 500) return total;
  }
}

export async function requestTaskDateChange(input: { projectId: string; taskId: string; reviewerName: string; requestedDate: string; reason?: string }): Promise<Task | undefined> {
  const current = await getTask(input.taskId);
  if (!current || current.projectId !== input.projectId || !current.planId) return undefined;
  const plan = await getPlan(current.planId);
  if (!plan || !isClientPlanAvailable(plan) || !isForApproval(current.status)) return undefined;
  const date = new Date(`${input.requestedDate}T12:00:00`).toLocaleDateString("pt-BR");
  const cleanReason = input.reason?.trim();
  const reason = cleanReason ? ` Motivo: ${cleanReason}` : "";
  return addComment(input.taskId, { author: input.reviewerName.trim() || "Cliente", text: `📅 Pedido de alteração de data para ${date}.${reason}` });
}

// ---------- Planos ----------
// Um Plano é só o container (título/projeto/kind) — os itens em si são
// Tasks com plan_id setado (ver createTask/updateTask acima). kind=content
// agrupa itens por PlanCaptacao; kind=process usa sequence_order; kind=
// presentation nunca tem Tasks (fica só no blob do vizantu-planos).

type PlanRow = {
  id: string;
  project_id: string;
  title: string;
  kind: PlanKind;
  status: PlanStatus;
  approval_deadline: string | null;
  approval_period_days: number | null;
  period_month?: string | null;
  track?: PlanTrack | null;
  legacy_slug: string | null;
  html_blob_key: string | null;
  source: "native" | "legacy_blob";
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

function mapPlan(row: PlanRow): Plan {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    kind: row.kind,
    status: row.status,
    approvalDeadline: row.approval_deadline ?? undefined,
    approvalPeriodDays: row.approval_period_days ?? undefined,
    periodMonth: row.period_month ?? undefined,
    track: row.period_month ? row.track ?? "organic" : undefined,
    legacySlug: row.legacy_slug ?? undefined,
    htmlBlobKey: row.html_blob_key ?? undefined,
    source: row.source,
    createdBy: row.created_by ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listPlans(projectId?: string): Promise<Plan[]> {
  let query = getSupabase().from("plans").select("*").order("created_at", { ascending: false });
  if (projectId) query = query.eq("project_id", projectId);
  const rows = unwrap(await query);
  return (rows as PlanRow[]).map(mapPlan);
}

export async function getPlan(id: string): Promise<Plan | undefined> {
  const row = unwrap(await getSupabase().from("plans").select("*").eq("id", id).maybeSingle());
  return row ? mapPlan(row as PlanRow) : undefined;
}

export async function createPlan(input: {
  projectId: string;
  title: string;
  kind: PlanKind;
  approvalDeadline?: string;
  approvalPeriodDays?: number;
  periodMonth?: string;
  track?: PlanTrack;
  createdBy?: string;
}): Promise<Plan> {
  const now = nowIso();
  const row = unwrap(
    await getSupabase()
      .from("plans")
      .insert({
        id: newId(),
        project_id: input.projectId,
        title: input.title.trim(),
        kind: input.kind,
        status: "draft",
        approval_deadline: input.approvalDeadline || null,
        approval_period_days: input.approvalPeriodDays ?? null,
        ...(input.periodMonth ? { period_month: input.periodMonth, track: input.track || "organic" } : {}),
        source: "native",
        created_by: input.createdBy || null,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single(),
  );
  return mapPlan(row as PlanRow);
}

export async function updatePlan(
  id: string,
  patch: Partial<Pick<Plan, "title" | "status" | "approvalDeadline" | "approvalPeriodDays" | "periodMonth" | "track">>,
): Promise<Plan | undefined> {
  const update: Record<string, unknown> = { updated_at: nowIso() };
  if (patch.title !== undefined) update.title = patch.title.trim();
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.periodMonth) update.period_month = patch.periodMonth;
  if (patch.track) update.track = patch.track;
  if (patch.approvalDeadline !== undefined) update.approval_deadline = patch.approvalDeadline || null;
  if (patch.approvalPeriodDays !== undefined) update.approval_period_days = patch.approvalPeriodDays ?? null;
  const row = unwrap(await getSupabase().from("plans").update(update).eq("id", id).select().maybeSingle());
  return row ? mapPlan(row as PlanRow) : undefined;
}

export async function deletePlan(id: string): Promise<boolean> {
  // plan_id em tasks tem "on delete cascade" — apagar o plano já leva os
  // itens (tasks) dele junto.
  const rows = unwrap(await getSupabase().from("plans").delete().eq("id", id).select("id"));
  return (rows as unknown[]).length > 0;
}

// ---------- Captações (agrupamento livre dentro de um Plano de conteúdo) ----------

type PlanCaptacaoRow = { id: string; plan_id: string; label: string; sequence_order: number; package_kind: "capture" | "creation"; recording_assignee_id: string | null; editing_assignee_id: string | null; client_produces?: boolean | null; created_at: string };

function mapPlanCaptacao(row: PlanCaptacaoRow): PlanCaptacao {
  return { id: row.id, planId: row.plan_id, label: row.label, sequenceOrder: row.sequence_order, packageKind: row.package_kind || "creation", recordingAssigneeId: row.recording_assignee_id ?? undefined, editingAssigneeId: row.editing_assignee_id ?? undefined, clientProduces: row.client_produces || undefined, createdAt: row.created_at };
}

export async function listPlanCaptacoes(planId: string): Promise<PlanCaptacao[]> {
  const rows = unwrap(await getSupabase().from("plan_captacoes").select("*").eq("plan_id", planId).order("sequence_order"));
  return (rows as PlanCaptacaoRow[]).map(mapPlanCaptacao);
}

export async function createPlanCaptacao(input: { planId: string; label: string; packageKind?: "capture" | "creation"; sequenceOrder?: number; recordingAssigneeId?: string; editingAssigneeId?: string }): Promise<PlanCaptacao> {
  const row = unwrap(
    await getSupabase()
      .from("plan_captacoes")
      .insert({ id: newId(), plan_id: input.planId, label: input.label.trim(), package_kind: input.packageKind || "creation", sequence_order: input.sequenceOrder ?? 0, recording_assignee_id: input.packageKind === "capture" ? input.recordingAssigneeId || null : null, editing_assignee_id: input.editingAssigneeId || null, created_at: nowIso() })
      .select()
      .single(),
  );
  return mapPlanCaptacao(row as PlanCaptacaoRow);
}

export async function createReadyPackage(input: { planId: string; label: string; packageKind: "capture" | "creation"; itemCount: number; formatTagId: string; editingAssigneeId?: string; recordingAssigneeId?: string; clientProduces?: boolean; names?: string[]; actorId: string }) {
  const plan = input.names?.length ? await getPlan(input.planId) : undefined;
  const client = plan ? (await getProject(plan.projectId))?.name ?? "" : "";
  const id = unwrap(await getSupabase().rpc("create_ready_package", {
    p_plan: input.planId, p_label: input.label, p_kind: input.packageKind, p_count: input.itemCount,
    p_format: input.formatTagId, p_editor: input.clientProduces ? null : input.editingAssigneeId || null,
    p_recorder: input.recordingAssigneeId || null, p_actor: input.actorId,
    ...(input.names?.length ? { p_names: input.names.map((name) => titleWithoutClient(name, client)) } : {}),
  })) as string;
  if (input.clientProduces) await updatePlanCaptacao(id, { clientProduces: true });
  const [captacoes, tasks] = await Promise.all([listPlanCaptacoes(input.planId), listPlanTasks(input.planId)]);
  return { captacao: captacoes.find(p => p.id === id)!, tasks: tasks.filter(t => t.captacaoId === id) };
}

export async function updatePlanCaptacao(id: string, patch: { label?: string; packageKind?: "capture" | "creation"; recordingAssigneeId?: string | null; editingAssigneeId?: string | null; clientProduces?: boolean }): Promise<PlanCaptacao | undefined> {
  const db = getSupabase();
  const update: Record<string, unknown> = {};
  if (patch.label !== undefined) update.label = patch.label.trim();
  if (patch.packageKind !== undefined) {
    update.package_kind = patch.packageKind;
    if (patch.packageKind === "creation") update.recording_assignee_id = null;
  }
  if (patch.recordingAssigneeId !== undefined) update.recording_assignee_id = patch.recordingAssigneeId || null;
  // Ou alguém da equipe produz, ou o cliente. Escolher um desfaz o outro.
  const editorChanged = patch.editingAssigneeId !== undefined || patch.clientProduces !== undefined;
  const editor = patch.clientProduces ? null : patch.editingAssigneeId || null;
  if (editorChanged) {
    update.editing_assignee_id = editor;
    update.client_produces = Boolean(patch.clientProduces);
  }
  if (!Object.keys(update).length) return undefined;
  const row = unwrap(await db.from("plan_captacoes").update(update).eq("id", id).select().maybeSingle()) as PlanCaptacaoRow | null;
  if (!row) return undefined;
  // O nome do pacote também aparece no evento de agenda do projeto — renomear
  // o pacote (ou trocar o tipo) precisa arrastar o título do evento junto.
  if (patch.label !== undefined || patch.packageKind !== undefined) {
    const eventType = `${row.package_kind === "capture" ? "captacao" : "producao"}:${id}`;
    const existingEvent = unwrap(await db.from("plan_events").select("id").in("event_type", [`captacao:${id}`, `producao:${id}`]).maybeSingle()) as { id: string } | null;
    if (existingEvent) unwrap(await db.from("plan_events").update({ event_type: eventType, title: row.package_kind === "capture" ? `Sugestão de captação: ${row.label}` : `Prazo de criação: ${row.label}` }).eq("id", existingEvent.id));
  }
  if (editorChanged) {
    const source = patch.clientProduces ? "cliente" : "captacao";
    // Legado sem responsável também passa a herdar. Exceções manuais nunca
    // são sobrescritas, inclusive quando foram deixadas "Sem responsável".
    const inherited = await db.from("tasks").update({ assignee_id: editor, assignee_source: source, updated_at: nowIso() }).eq("captacao_id", id).in("assignee_source", ["captacao", "cliente"]);
    unwrap(inherited);
    if (editor || patch.clientProduces) unwrap(await db.from("tasks").update({ assignee_id: editor, assignee_source: source, updated_at: nowIso() }).eq("captacao_id", id).is("assignee_id", null).is("assignee_source", null));
  }
  return mapPlanCaptacao(row);
}

export async function planIdOfCaptacao(id: string): Promise<string | undefined> {
  const row = unwrap(await getSupabase().from("plan_captacoes").select("plan_id").eq("id", id).maybeSingle()) as { plan_id: string } | null;
  return row?.plan_id;
}

export async function deletePlanCaptacao(id: string): Promise<boolean> {
  const rows = unwrap(await getSupabase().from("plan_captacoes").delete().eq("id", id).select("id"));
  return (rows as unknown[]).length > 0;
}

// Lista as tasks de um plano já agrupadas — usado tanto pela view interna do
// Plano quanto pelo dashboard do cliente no vizantu-planos.
export async function listPlanTasks(planId: string): Promise<Task[]> {
  const rows = unwrap(await getSupabase().from("tasks").select("*").eq("plan_id", planId)) as TaskRow[];
  const tasks = await attachPlanKind(rows.map(mapTask));
  return tasks.sort((a, b) => (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0));
}

// Itens de plano de um projeto, enriquecidos com formato/categoria/captação
// e o status de aprovação do CLIENTE — é o que alimenta o painel público
// em /c/[token]. Nunca usa o status interno de produção.
export type ProjectPlanItem = Partial<ClientPackageAssignment> & {
  planId?: string;
  planTitle?: string;
  /** Mês do plano mensal ("2026-10"); nulo no plano de campanha. */
  planPeriod?: string | null;
  planKind?: string;
  captacaoId?: string | null;
  sequenceOrder?: number;
  id: string;
  name: string;
  status: string;
  dueDate: string | null;
  captacaoLabel: string | null;
  formatLabel: string | null;
  channelLabel: string | null;
  categoryLabel: string | null;
  reference: string | null;
  description: string | null;
  materialLink: string | null;
  approvalStatus: PlanApprovalStatus;
  reviewVersion: number;
  /** O que o cliente já pediu neste conteúdo e o que a equipe fez depois. */
  history: ApprovalHistoryEntry[];
  updatedAt: string;
  /** Quando entrou na etapa atual, em milissegundos. */
  waitingSince: number;
};

function planName(plan?: { title: string; period_month?: string | null; track?: string | null }) {
  return plan ? planDisplayName({ title: plan.title, periodMonth: plan.period_month, track: plan.track }) : undefined;
}

export async function clientPlanView(projectId: string, requestedPlanId?: string, requestedItemId?: string) {
  await ensureMonthlyPlans([projectId]);
  const plans = (await listPlans(projectId)).filter(p => p.source === "native" && isClientPlanAvailable(p))
    // O orgânico é o plano principal: abre primeiro quando o mês tem os dois.
    .sort((a, b) => Number(a.track === "paid") - Number(b.track === "paid"));
  const [reviewers, communication, automation, sent] = await Promise.all([
    listClientReviewers(projectId),
    getProjectCommunication(projectId),
    getAutomationSettings(),
    getSupabase().from("whatsapp_messages").select("sent_at, dedupe_key").eq("project_id", projectId).eq("status", "sent").in("kind", ["approval", "reminder", "last_day"]).then((result) => unwrap(result) as { sent_at: string | null; dedupe_key: string | null }[]),
  ]);
  const linkedTask = !requestedPlanId && requestedItemId ? unwrap(await getSupabase().from("tasks").select("plan_id").eq("id", requestedItemId).eq("project_id", projectId).maybeSingle()) as { plan_id: string } | null : null;
  const selected = plans.find(p => p.id === (requestedPlanId || linkedTask?.plan_id)) || plans.find(p => p.periodMonth === currentMonthKey());
  const planItems = selected ? await listProjectPlanItems(projectId, selected.id) : [];
  const items = planItems.filter((item) => isForApproval(item.status));
  // Mesma regra da cobrança: só o que o cliente consegue responder agora, e o
  // que já devia ter ido ao ar não tem prazo.
  const waiting = items.filter((item) => canReviewItem(item) && !(item.dueDate && item.dueDate < todayIso()))
    .map((item) => ({ id: item.id, since: item.waitingSince, stage: item.status === "para_aprovacao" ? "creative" as const : "text" as const }));
  const deadlines = approvalDeadlines(waiting, sent.flatMap((row) => {
    const notice = row.sent_at ? noticeFromKey(row.dedupe_key, new Date(row.sent_at).getTime()) : undefined;
    return notice ? [notice] : [];
  }), communication.approvalDeadlineDays);
  return {
    plans: plans.map(p => ({ id: p.id, title: planDisplayName(p), period: p.periodMonth || null })),
    selectedPlanId: selected?.id || "",
    reviewers,
    approvalDeadlineDays: communication.approvalDeadlineDays,
    // Só prometemos a liberação automática quando ela está ligada de verdade.
    approvalAutoRelease: automation.reminders && Boolean(communication.whatsappGroupId) && communication.notifyEnabled,
    items: items.map((item) => ({ ...item, approvalDeadline: deadlines.get(item.id) ?? null })),
    // Do que ele já respondeu vai só a conta, para o "Faltam N" continuar certo.
    answered: planItems.filter((item) => !isForApproval(item.status) && isResolvedForClient(item)).map((item) => ({ id: item.id, result: displayStatus(item) })),
    // As datas de captação e entrega continuam no calendário.
    captures: [...new Set(planItems.flatMap((item) => item.captacaoId || []))],
  };
}

export async function listProjectPlanItems(projectId: string, selectedPlanId?: string): Promise<ProjectPlanItem[]> {
  const db = getSupabase();
  const plans = unwrap(await db.from("plans").select("*").eq("project_id", projectId).eq("source", "native")) as { id: string; kind: string; title: string; period_month?: string | null; status?: string }[];
  const planIds = plans.filter(p => isClientPlanAvailable({ ...p, periodMonth: p.period_month }) && (!selectedPlanId || p.id === selectedPlanId)).map(p => p.id);
  if (!planIds.length) return [];

  const rows = unwrap(
    await db
      .from("tasks")
      .select("id, plan_id, captacao_id, sequence_order, name, status, due_date, format_tag_ids, channel_tag_ids, category_tag_ids, description, drive_link, updated_at, status_history, comments")
      .in("plan_id", planIds),
  ) as {
    status_history: TaskRow["status_history"] | null;
    comments: TaskRow["comments"] | null;
    id: string;
    plan_id: string;
    captacao_id: string | null;
    sequence_order: number;
    name: string;
    status: TaskStatus;
    due_date: string | null;
    format_tag_ids: string[];
    channel_tag_ids: string[];
    category_tag_ids: string[];
    description: string | null;
    drive_link: string | null;
    updated_at: string;
  }[];
  if (!rows.length) return [];

  const taskIds = rows.map((t) => t.id);
  const tagIds = Array.from(new Set(rows.flatMap((t) => [...t.format_tag_ids, ...t.channel_tag_ids, ...t.category_tag_ids])));

  const [captacoes, tags, approvals, events, decisions] = await Promise.all([
    db.from("plan_captacoes").select("id, plan_id, label, package_kind, sequence_order").in("plan_id", planIds).then((result) => unwrap(result) as { id: string; plan_id: string; label: string; package_kind: "capture" | "creation"; sequence_order: number }[]),
    tagIds.length ? db.from("tags").select("id, label, kind").in("id", tagIds).then((result) => unwrap(result) as { id: string; label: string; kind: string }[]) : Promise.resolve([]),
    db.from("plan_item_approvals").select("task_id, status, review_version").in("task_id", taskIds).then((result) => unwrap(result) as { task_id: string; status: PlanApprovalStatus; review_version: number }[]),
    listPlanEvents(projectId),
    db.from("plan_approval_events").select("*").in("task_id", taskIds).neq("action", "reopened").then((result) => (unwrap(result) as PlanApprovalEventRow[]).map(mapPlanApprovalEvent)),
  ]);
  const decisionsByTask = new Map<string, PlanApprovalEvent[]>();
  for (const decision of decisions) decisionsByTask.set(decision.taskId, [...(decisionsByTask.get(decision.taskId) || []), decision]);

  const captacaoById = new Map(captacoes.map((c) => [c.id, c.label]));
  const tagById = new Map(tags.map((t) => [t.id, t]));
  const approvalByTask = new Map(approvals.map((a) => [a.task_id, a]));

  // Recupera conteúdos antigos somente quando ainda falta abrir a criação.
  // Rodadas já sincronizadas não geram consultas individuais a cada atualização.
  const legacyTasks = rows.filter((task) => task.status === "para_aprovacao" && task.drive_link?.trim() && (approvalByTask.get(task.id)?.review_version ?? 1) < 100);
  if (legacyTasks.length) {
    await Promise.all(legacyTasks.map((task) => syncApprovalRoundFromTask({ id: task.id, planId: task.plan_id, status: task.status, driveLink: task.drive_link || undefined }, true)));
    const refreshed = unwrap(await db.from("plan_item_approvals").select("task_id, status, review_version").in("task_id", legacyTasks.map((task) => task.id))) as typeof approvals;
    for (const approval of refreshed) approvalByTask.set(approval.task_id, approval);
  }

  const items = rows.map((t) => {
    const formatId = t.format_tag_ids.find((id) => tagById.get(id)?.kind === "formato");
    const channelId = t.channel_tag_ids.find((id) => tagById.get(id)?.kind === "canal");
    // Conteúdo finalizado conta como aprovado para o cliente também.
    const approval = settleApproval({ status: approvalByTask.get(t.id)?.status || "pending", reviewVersion: approvalByTask.get(t.id)?.review_version || 1 }, t.status);
    const reference = referenceLinks(parseDescription(t.description || undefined).referencia).join("\n") || null;
    return {
      id: t.id,
      planId: t.plan_id,
      planTitle: planName(plans.find((plan) => plan.id === t.plan_id)),
      planPeriod: plans.find((plan) => plan.id === t.plan_id)?.period_month ?? null,
      planKind: plans.find((plan) => plan.id === t.plan_id)?.kind,
      captacaoId: t.captacao_id,
      sequenceOrder: t.sequence_order,
      name: t.name,
      status: t.status,
      dueDate: t.due_date,
      captacaoLabel: t.captacao_id ? captacaoById.get(t.captacao_id) || null : null,
      formatLabel: formatId ? tagById.get(formatId)?.label || null : null,
      channelLabel: channelId ? tagById.get(channelId)?.label || null : null,
      categoryLabel: t.category_tag_ids[0] ? tagById.get(t.category_tag_ids[0])?.label || null : null,
      reference,
      description: t.description,
      materialLink: t.drive_link,
      approvalStatus: approval.status,
      reviewVersion: approval.reviewVersion,
      // Só o resumo vai para o cliente; os comentários internos ficam aqui.
      history: buildApprovalHistory({ description: t.description, statusHistory: t.status_history ?? [], comments: t.comments ?? [] }, decisionsByTask.get(t.id) || []),
      updatedAt: t.updated_at,
      waitingSince: waitingSince({ status: t.status, statusHistory: t.status_history, updatedAt: t.updated_at }),
    };
  }).sort((a, b) => (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31") || a.name.localeCompare(b.name, "pt-BR"));
  return organizeClientPackages(items, captacoes.map((capture) => ({
    id: capture.id, planId: capture.plan_id, label: capture.label,
    packageKind: capture.package_kind, sequenceOrder: capture.sequence_order,
    date: events.find((event) => event.eventType === `${capture.package_kind === "capture" ? "captacao" : "producao"}:${capture.id}`)?.eventDate,
  })));
}

// ---------- Aprovação do cliente (eixo separado de tasks.status) ----------

type PlanItemApprovalRow = { task_id: string; status: PlanApprovalStatus; review_version: number; updated_at: string };

function mapPlanItemApproval(row: PlanItemApprovalRow): PlanItemApproval {
  return { taskId: row.task_id, status: row.status, reviewVersion: row.review_version, updatedAt: row.updated_at };
}

// Etapa derivada de vários planos de uma vez — a lista de /planos precisa disso
// pra todos os planos visíveis, então são 3 queries em lote, não N por plano.
export async function listPlanStages(plans: { id: string; projectId: string }[]): Promise<Record<string, PlanStage>> {
  if (!plans.length) return {};
  const db = getSupabase();
  const projectIds = Array.from(new Set(plans.map((plan) => plan.projectId)));

  const [linkRows, taskRows] = await Promise.all([
    db.from("client_links").select("project_id, revoked_at, expires_at").in("project_id", projectIds).then((result) => unwrap(result) as { project_id: string; revoked_at: string | null; expires_at: string | null }[]),
    db.from("tasks").select("id, plan_id, status").in("plan_id", plans.map((plan) => plan.id)).then((result) => unwrap(result) as { id: string; plan_id: string; status: TaskStatus }[]),
  ]);
  const approvalRows = taskRows.length
    ? (unwrap(await db.from("plan_item_approvals").select("task_id, status, review_version").in("task_id", taskRows.map((task) => task.id))) as { task_id: string; status: PlanApprovalStatus; review_version: number }[])
    : [];

  // Mesma validade que resolveClientLink aplica na porta do portal do cliente:
  // um link revogado ou vencido não abre nada, então não deixa o plano ativo.
  const now = Date.now();
  const projectsWithLink = new Set(
    linkRows
      .filter((link) => !link.revoked_at && (!link.expires_at || new Date(link.expires_at).getTime() > now))
      .map((link) => link.project_id),
  );

  const taskCounts = new Map<string, number>();
  taskRows.forEach((task) => taskCounts.set(task.plan_id, (taskCounts.get(task.plan_id) || 0) + 1));
  const approvalsByPlan = new Map<string, { status: PlanApprovalStatus; reviewVersion: number }[]>();
  // Tarefa finalizada conta como criativo aprovado, mesmo sem resposta do
  // cliente registrada — senão um plano todo publicado nunca fecharia.
  const approvalRowByTask = new Map(approvalRows.map((row) => [row.task_id, row]));
  taskRows.forEach((task) => {
    const row = approvalRowByTask.get(task.id);
    if (!row && task.status !== "finalizado") return;
    const approval = settleApproval({ status: row?.status || "pending", reviewVersion: row?.review_version || 1 }, task.status);
    approvalsByPlan.set(task.plan_id, [...(approvalsByPlan.get(task.plan_id) || []), approval]);
  });

  return Object.fromEntries(plans.map((plan) => [
    plan.id,
    derivePlanStage({
      hasClientLink: projectsWithLink.has(plan.projectId),
      approvals: approvalsByPlan.get(plan.id) || [],
      taskCount: taskCounts.get(plan.id) || 0,
    }),
  ]));
}

export async function listPlanItemApprovals(taskIds: string[]): Promise<PlanItemApproval[]> {
  if (!taskIds.length) return [];
  const rows = unwrap(await getSupabase().from("plan_item_approvals").select("*").in("task_id", taskIds));
  return (rows as PlanItemApprovalRow[]).map(mapPlanItemApproval);
}

// Recalcula o status agregado do item a partir das respostas de todos os
// revisores daquela versão — pior status vence: rejected > changes_requested
// > approved (mesma regra que o vizantu-planos já usava em cima do blob).
type PlanApprovalResponseRow = {
  id: string;
  task_id: string;
  reviewer_name: string;
  status: PlanApprovalResponse["status"];
  comment: string | null;
  review_version: number;
  created_at: string;
};

function mapPlanApprovalResponse(row: PlanApprovalResponseRow): PlanApprovalResponse {
  return {
    id: row.id,
    taskId: row.task_id,
    reviewerName: row.reviewer_name,
    status: row.status,
    comment: row.comment ?? undefined,
    reviewVersion: row.review_version,
    createdAt: row.created_at,
  };
}

export async function listPlanApprovalResponses(taskId: string): Promise<PlanApprovalResponse[]> {
  const rows = unwrap(await getSupabase().from("plan_approval_responses").select("*").eq("task_id", taskId).order("created_at"));
  return (rows as PlanApprovalResponseRow[]).map(mapPlanApprovalResponse);
}

export async function listPlanApprovalResponsesForTasks(taskIds: string[]): Promise<PlanApprovalResponse[]> {
  if (!taskIds.length) return [];
  const rows = unwrap(
    await getSupabase().from("plan_approval_responses").select("*").in("task_id", taskIds).order("created_at", { ascending: false }),
  );
  return (rows as PlanApprovalResponseRow[]).map(mapPlanApprovalResponse);
}

export async function submitPlanApprovalResponse(input: {
  expectedPlanId?: string;
  projectId: string;
  taskId: string;
  clientId?: string;
  reviewerName: string;
  status: PlanApprovalResponse["status"];
  comment?: string;
  reviewVersion?: number;
}): Promise<PlanItemApproval & { taskStatus: TaskStatus }> {
  if ((input.status === "rejected" || input.status === "changes_requested") && !input.comment?.trim()) {
    throw new ApprovalResponseError("Informe o motivo da reprovação ou o ajuste necessário.", 400);
  }
  const db = getSupabase();
  // O cookie público autoriza somente o projeto do link. Sem esta checagem,
  // alguém que descobrisse outro UUID poderia responder por outro cliente.
  const taskRow = unwrap(await db.from("tasks").select("*").eq("id", input.taskId).eq("project_id", input.projectId).maybeSingle()) as TaskRow | null;
  const task = taskRow ? mapTask(taskRow) : undefined;
  if (!task || !task.planId || (input.expectedPlanId && task.planId !== input.expectedPlanId)) throw new ApprovalResponseError("Conteúdo não encontrado neste projeto.", 404);
  const plan = await getPlan(task.planId);
  if (!plan || !isClientPlanAvailable(plan)) throw new ApprovalResponseError("Este plano está encerrado e não aceita mais respostas.");
  await syncApprovalRoundFromTask(task, true);
  const existingRow = unwrap(await db.from("plan_item_approvals").select("*").eq("task_id", input.taskId).maybeSingle()) as PlanItemApprovalRow | null;
  const reviewVersion = existingRow?.review_version ?? 1;
  const previousStatus = existingRow?.status ?? "pending";

  // Uma decisão encerra a participação do cliente naquela versão. A equipe
  // precisa reabrir uma nova rodada para que o conteúdo volte a aceitar uma
  // resposta — isso preserva o histórico e impede trocar uma reprovação por
  // aprovação (ou vice-versa) dentro da mesma revisão.
  if (previousStatus !== "pending") {
    throw new ApprovalResponseError("Este conteúdo já foi revisado nesta rodada.");
  }

  if ((reviewVersion >= 100 && input.reviewVersion === undefined) || (input.reviewVersion !== undefined && input.reviewVersion !== reviewVersion)) {
    throw new ApprovalResponseError("Este conteúdo mudou de rodada. Atualize o plano e revise o material novamente.");
  }
  if (!existingRow || !canReviewItem({ status: task.status, materialLink: task.driveLink || null, approvalStatus: previousStatus, reviewVersion })) {
    throw new ApprovalResponseError("Este conteúdo ainda não está disponível para aprovação.");
  }

  // A decisão toma a rodada antes de qualquer outra gravação: só a requisição
  // que ainda a encontra pendente segue. Dois cliques, ou duas pessoas do
  // cliente ao mesmo tempo, viram uma resposta só; a outra recebe o aviso.
  const claimed = unwrap(
    await db
      .from("plan_item_approvals")
      .update({ status: input.status, updated_at: nowIso() })
      .eq("task_id", input.taskId)
      .eq("status", "pending")
      .eq("review_version", reviewVersion)
      .select("task_id"),
  ) as { task_id: string }[];
  if (!claimed.length) throw new ApprovalResponseError("Este conteúdo já foi revisado nesta rodada.");
  unwrap(
    await db.from("plan_approval_responses").insert({
      id: newId(),
      task_id: input.taskId,
      reviewer_name: input.reviewerName,
      status: input.status,
      comment: input.comment?.trim() || null,
      review_version: reviewVersion,
      created_at: nowIso(),
    }),
  );

  const isCreativeStage = reviewVersion >= 100;
  const formatRows = task.formatTagIds.length
    ? unwrap(await db.from("tags").select("label").eq("kind", "formato").in("id", task.formatTagIds)) as { label: string }[]
    : [];
  const pack = task.captacaoId
    ? unwrap(await db.from("plan_captacoes").select("package_kind").eq("id", task.captacaoId).maybeSingle()) as { package_kind: "capture" | "creation" } | null
    : null;
  const nextTaskStatus = taskStatusAfterClientDecision(
    isCreativeStage ? "creative" : "copy",
    input.status,
    needsCapture(formatRows.map((format) => format.label), pack?.package_kind),
  );
  await updateTask(task.id, { status: nextTaskStatus });
  if (input.comment?.trim()) {
    const stage = isCreativeStage ? "criação" : "texto";
    await addComment(task.id, { author: input.reviewerName, text: input.status === "approved" ? `✅ Aprovação de ${stage}: ${input.comment.trim()}` : input.status === "rejected" ? `❌ Reprovação de ${stage}: ${input.comment.trim()}` : `✏️ Ajuste de ${stage} solicitado pelo cliente: ${input.comment.trim()}` });
  }

  unwrap(
    await db.from("plan_approval_events").insert({
      id: newId(),
      task_id: input.taskId,
      action: input.status,
      status: input.status,
      previous_status: previousStatus,
      comment: input.comment?.trim() || null,
      reviewer_name: input.reviewerName,
      review_version: reviewVersion,
      created_at: nowIso(),
    }),
  );

  return { taskId: input.taskId, status: input.status, reviewVersion, taskStatus: nextTaskStatus, updatedAt: nowIso() };
}

type PlanApprovalEventRow = {
  id: string;
  task_id: string;
  action: PlanApprovalEvent["action"];
  status: string;
  previous_status: string;
  comment: string | null;
  reviewer_name: string | null;
  review_version: number | null;
  created_at: string;
};

function mapPlanApprovalEvent(row: PlanApprovalEventRow): PlanApprovalEvent {
  return {
    id: row.id,
    taskId: row.task_id,
    action: row.action,
    status: row.status,
    previousStatus: row.previous_status,
    comment: row.comment ?? undefined,
    reviewerName: row.reviewer_name ?? undefined,
    reviewVersion: row.review_version ?? undefined,
    createdAt: row.created_at,
  };
}

export async function listPlanApprovalEvents(taskId: string): Promise<PlanApprovalEvent[]> {
  const rows = unwrap(await getSupabase().from("plan_approval_events").select("*").eq("task_id", taskId).order("created_at"));
  return (rows as PlanApprovalEventRow[]).map(mapPlanApprovalEvent);
}

// O que os clientes responderam pelo link, em todos os projetos: aprovar,
// pedir ajuste, recusar. As reaberturas são do time e ficam de fora. Alimenta
// os rankings de clientes do dashboard.
export async function listClientApprovalActivity(): Promise<PlanApprovalEvent[]> {
  const events: PlanApprovalEvent[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = unwrap(
      await getSupabase().from("plan_approval_events").select("*").neq("action", "reopened").order("created_at").order("id").range(offset, offset + 999),
    ) as PlanApprovalEventRow[];
    events.push(...page.map(mapPlanApprovalEvent));
    if (page.length < 1000) return events;
  }
}

// ---------- Dashboard do cliente ----------

type ClientSatisfactionScoreRow = { id: string; project_id: string; score: number; created_at: string };

function mapSatisfactionScore(row: ClientSatisfactionScoreRow): ClientSatisfactionScore {
  return { id: row.id, projectId: row.project_id, score: row.score, createdAt: row.created_at };
}

export async function listSatisfactionScores(projectId: string): Promise<ClientSatisfactionScore[]> {
  const rows = unwrap(
    await getSupabase().from("client_satisfaction_scores").select("*").eq("project_id", projectId).order("created_at", { ascending: false }),
  );
  return (rows as ClientSatisfactionScoreRow[]).map(mapSatisfactionScore);
}

// ---------- Quem responde pelo cliente ----------

export async function listClientReviewers(projectId: string): Promise<string[]> {
  const rows = unwrap(await getSupabase().from("client_reviewers").select("name").eq("project_id", projectId).order("name").limit(MAX_REVIEWERS)) as { name: string }[];
  return rows.map((row) => row.name);
}

/** Guarda a pessoa e devolve o nome como já estava na lista, se ela já existia. */
export async function addClientReviewer(projectId: string, name: string): Promise<string> {
  const clean = cleanReviewerName(name);
  const known = await listClientReviewers(projectId);
  const existing = findReviewer(known, clean);
  if (existing || known.length >= MAX_REVIEWERS) return existing || clean;
  const { error } = await getSupabase().from("client_reviewers").insert({ id: newId(), project_id: projectId, name: clean, created_at: nowIso() });
  // 23505: a mesma pessoa se apresentou em dois aparelhos ao mesmo tempo.
  if (error && error.code !== "23505") throw new Error(error.message);
  return clean;
}

/** Link do material, só de conteúdo deste cliente que já chegou na fase da arte. */
export async function clientMaterialLink(projectId: string, taskId: string): Promise<string | null> {
  if (!/^[\w-]{1,64}$/.test(taskId)) return null;
  const task = unwrap(await getSupabase().from("tasks").select("drive_link, status").eq("id", taskId).eq("project_id", projectId).maybeSingle()) as { drive_link: string | null; status: TaskStatus } | null;
  // Aprovado continua abrindo: o vídeo pode estar tocando na hora da resposta.
  if (!task?.drive_link?.trim() || !["para_aprovacao", "aprovado", "finalizado"].includes(task.status)) return null;
  const approval = unwrap(await getSupabase().from("plan_item_approvals").select("review_version").eq("task_id", taskId).maybeSingle()) as { review_version: number } | null;
  return approval && approval.review_version >= 100 ? task.drive_link.trim() : null;
}

export async function addSatisfactionScore(input: { projectId: string; score: number }): Promise<ClientSatisfactionScore> {
  const row = unwrap(
    await getSupabase()
      .from("client_satisfaction_scores")
      .insert({ id: newId(), project_id: input.projectId, score: input.score, created_at: nowIso() })
      .select()
      .single(),
  );
  return mapSatisfactionScore(row as ClientSatisfactionScoreRow);
}

type PlanEventRow = {
  id: string;
  project_id: string;
  title: string;
  event_type: string;
  event_date: string;
  created_by: string | null;
  created_at: string;
};

function mapPlanEvent(row: PlanEventRow): PlanEvent {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    eventType: row.event_type,
    eventDate: row.event_date,
    createdBy: row.created_by ?? undefined,
    createdAt: row.created_at,
  };
}

export async function listPlanEvents(projectId: string): Promise<PlanEvent[]> {
  const rows = unwrap(await getSupabase().from("plan_events").select("*").eq("project_id", projectId).order("event_date"));
  return (rows as PlanEventRow[]).map(mapPlanEvent);
}

export async function createPlanEvent(input: { projectId: string; title: string; eventType?: string; eventDate: string; createdBy?: string }): Promise<PlanEvent> {
  const row = unwrap(
    await getSupabase()
      .from("plan_events")
      .insert({
        id: newId(),
        project_id: input.projectId,
        title: input.title.trim(),
        event_type: input.eventType || "reuniao",
        event_date: input.eventDate,
        created_by: input.createdBy || null,
        created_at: nowIso(),
      })
      .select()
      .single(),
  );
  return mapPlanEvent(row as PlanEventRow);
}

export async function setCaptureSuggestion(captacaoId: string, eventDate?: string): Promise<PlanEvent | undefined> {
  const db = getSupabase();
  const captacao = unwrap(await db.from("plan_captacoes").select("id, label, plan_id, package_kind").eq("id", captacaoId).maybeSingle()) as { id: string; label: string; plan_id: string; package_kind: "capture" | "creation" } | null;
  if (!captacao) return undefined;
  const plan = unwrap(await db.from("plans").select("project_id").eq("id", captacao.plan_id).single()) as { project_id: string };
  const eventType = `${captacao.package_kind === "capture" ? "captacao" : "producao"}:${captacao.id}`;
  const alternateEventType = `${captacao.package_kind === "capture" ? "producao" : "captacao"}:${captacao.id}`;
  const existingRows = unwrap(await db.from("plan_events").select("*").eq("project_id", plan.project_id).in("event_type", [eventType, alternateEventType])) as PlanEventRow[];
  const existing = existingRows[0] || null;
  if (!eventDate) {
    if (existing) unwrap(await db.from("plan_events").delete().eq("id", existing.id));
    return undefined;
  }
  if (existing) {
    const row = unwrap(await db.from("plan_events").update({ title: captacao.package_kind === "capture" ? `Sugestão de captação: ${captacao.label}` : `Prazo de criação: ${captacao.label}`, event_type: eventType, event_date: eventDate }).eq("id", existing.id).select().single());
    return mapPlanEvent(row as PlanEventRow);
  }
  return createPlanEvent({ projectId: plan.project_id, title: captacao.package_kind === "capture" ? `Sugestão de captação: ${captacao.label}` : `Prazo de criação: ${captacao.label}`, eventType, eventDate });
}

// ---------- Base de conhecimento ----------

type KnowledgeDocRow = { id: string; title: string; content: string; area?: string | null; topic?: string | null; shared?: boolean | null; created_at: string; updated_at: string };

// Documento de antes da base nova não tem assunto nem foi liberado: continua
// sendo da Vizantu e só do dono, até ele abrir para a equipe.
function mapKnowledgeDoc(row: KnowledgeDocRow): KnowledgeDoc {
  return {
    id: row.id, title: row.title, content: row.content,
    area: row.area === "pet" ? "pet" : "vizantu", topic: row.topic || "processos", shared: Boolean(row.shared),
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

export async function listKnowledgeDocs(): Promise<KnowledgeDoc[]> {
  const rows = unwrap(await getSupabase().from("knowledge_docs").select("*"));
  return sortByLocale((rows as KnowledgeDocRow[]).filter((row) => !row.title.startsWith("__survey__:")).map(mapKnowledgeDoc), (d) => d.title);
}

export async function createKnowledgeDoc(input: Pick<KnowledgeDoc, "title" | "area" | "topic"> & { content?: string }): Promise<KnowledgeDoc> {
  const now = nowIso();
  const row = unwrap(
    await getSupabase()
      .from("knowledge_docs")
      .insert({ id: newId(), title: input.title, content: input.content || "", area: input.area, topic: input.topic, shared: true, created_at: now, updated_at: now })
      .select()
      .single(),
  );
  return mapKnowledgeDoc(row as KnowledgeDocRow);
}

// O prefixo reservado separa as pesquisas, que moram na mesma tabela: por aqui
// não se lê, muda nem apaga uma delas.
export async function updateKnowledgeDoc(id: string, patch: Partial<Pick<KnowledgeDoc, "title" | "content" | "area" | "topic" | "shared">>): Promise<KnowledgeDoc | undefined> {
  const row = unwrap(await getSupabase().from("knowledge_docs").update({ ...patch, updated_at: nowIso() }).eq("id", id).not("title", "like", `${SURVEY_PREFIX}%`).select().maybeSingle());
  return row ? mapKnowledgeDoc(row as KnowledgeDocRow) : undefined;
}

export async function deleteKnowledgeDoc(id: string): Promise<boolean> {
  const rows = unwrap(await getSupabase().from("knowledge_docs").delete().eq("id", id).select("id"));
  return (rows as unknown[]).length > 0;
}

// ---------- Pesquisas ----------
// A instalação atual já possui knowledge_docs em produção. Pesquisas usam a
// mesma camada persistente com um marcador reservado, mas nunca aparecem na
// Base de conhecimento. Isso mantém o módulo funcional sem DDL adicional.
const SURVEY_PREFIX = "__survey__:";
type SurveyPayload = Omit<Survey, "id" | "createdAt" | "updatedAt">;

function mapSurvey(row: KnowledgeDocRow): Survey | null {
  if (!row.title.startsWith(SURVEY_PREFIX)) return null;
  try {
    const payload = JSON.parse(row.content) as SurveyPayload;
    return { ...payload, id: row.id, createdAt: row.created_at, updatedAt: row.updated_at };
  } catch { return null; }
}

async function allSurveyRows(): Promise<KnowledgeDocRow[]> {
  return unwrap(await getSupabase().from("knowledge_docs").select("*").like("title", `${SURVEY_PREFIX}%`)) as KnowledgeDocRow[];
}

export async function listSurveys(projectId?: string): Promise<Survey[]> {
  const surveys = (await allSurveyRows()).map(mapSurvey).filter(Boolean) as Survey[];
  return surveys.filter((survey) => !projectId || survey.projectId === projectId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getSurvey(id: string): Promise<Survey | undefined> {
  const row = unwrap(await getSupabase().from("knowledge_docs").select("*").eq("id", id).maybeSingle());
  return row ? mapSurvey(row as KnowledgeDocRow) ?? undefined : undefined;
}

export async function getSurveyByToken(token: string): Promise<Survey | undefined> {
  return (await listSurveys()).find((survey) => survey.token === token);
}

export async function createSurvey(input: { projectId: string; title: string; description?: string; template?: SurveyTemplate }): Promise<Survey> {
  const now = nowIso();
  const questions = questionsForTemplate(input.template, newId);
  const payload: SurveyPayload = { projectId: input.projectId, title: input.title.trim(), description: input.description?.trim() || "", status: "draft", token: newId(), questions, responses: [] };
  const row = unwrap(await getSupabase().from("knowledge_docs").insert({ id: newId(), title: `${SURVEY_PREFIX}${input.projectId}:${payload.title}`, content: JSON.stringify(payload), created_at: now, updated_at: now }).select().single());
  return mapSurvey(row as KnowledgeDocRow)!;
}

export async function updateSurvey(id: string, patch: Partial<Pick<Survey, "title" | "description" | "status" | "questions">>): Promise<Survey | undefined> {
  return saveSurvey(id, (current) => ({ projectId: current.projectId, title: patch.title?.trim() ?? current.title, description: patch.description?.trim() ?? current.description, status: patch.status ?? current.status, token: current.token, questions: patch.questions ?? current.questions, responses: current.responses }));
}

// As respostas moram dentro do mesmo registro da pesquisa. Quem grava só vence se
// ninguém gravou desde a leitura; senão lê de novo e tenta outra vez. Sem isso,
// duas respostas no mesmo instante viravam uma.
async function saveSurvey(id: string, change: (current: Survey) => SurveyPayload | undefined): Promise<Survey | undefined> {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, Math.random() * 40 * attempt));
    const current = await getSurvey(id);
    const payload = current && change(current);
    if (!payload) return undefined;
    // A hora também é a versão: precisa andar mesmo entre duas gravações no mesmo milissegundo.
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString();
    const row = unwrap(await getSupabase().from("knowledge_docs").update({ title: `${SURVEY_PREFIX}${payload.projectId}:${payload.title}`, content: JSON.stringify(payload), updated_at: updatedAt })
      .eq("id", id).eq("updated_at", current.updatedAt).select().maybeSingle());
    if (row) return mapSurvey(row as KnowledgeDocRow) ?? undefined;
  }
  throw new Error("A pesquisa recebeu muitas respostas ao mesmo tempo. Tente de novo.");
}

export async function deleteSurvey(id: string): Promise<boolean> {
  const survey = await getSurvey(id);
  return survey ? deleteKnowledgeDoc(id) : false;
}

export async function submitSurveyResponse(token: string, input: { respondentName?: string; answers: SurveyAnswer[] }): Promise<{ survey: Survey; score?: number } | undefined> {
  const current = await getSurveyByToken(token);
  if (!current || current.status !== "published") return undefined;
  const now = nowIso();
  const response = { id: newId(), respondentName: input.respondentName?.trim() || undefined, answers: input.answers, createdAt: now };
  const survey = await saveSurvey(current.id, ({ projectId, title, description, status, token, questions, responses }) =>
    status === "published" ? { projectId, title, description, status, token, questions, responses: [...responses, response] } : undefined);
  if (!survey) return undefined;
  const npsIds = new Set(current.questions.filter((question: SurveyQuestion) => question.type === "nps").map((question) => question.id));
  const score = input.answers.find((answer) => npsIds.has(answer.questionId) && typeof answer.value === "number")?.value as number | undefined;
  if (score !== undefined) await addSatisfactionScore({ projectId: current.projectId, score });
  return { survey, score };
}

// ---------- Cores por etapa do status ----------
// A tabela só guarda o que foi customizado — o resto sai de DEFAULT_STATUS_COLORS,
// então a lista devolvida aqui SEMPRE tem as 12 etapas, customizadas ou não.

type StatusColorRow = { status: TaskStatus; color: string };

// ---------- Preferências de exibição (por pessoa) ----------

// Sempre normalizado na saída: o jsonb é dado solto, e uma coluna que deixe de
// existir numa versão futura não pode quebrar a tela de quem tinha ela salva.
export async function getMemberPreferences(memberId: string): Promise<MemberPreferences> {
  return (await readMemberPreferences(memberId)).preferences;
}

// `saved` separa "nunca configurou" de "configurou e deu no padrão". Só a
// primeira aceita a migração do que ficou no localStorage da versão antiga —
// senão um navegador desatualizado sobrescreveria a escolha feita em outra
// máquina.
export async function readMemberPreferences(memberId: string): Promise<{ preferences: MemberPreferences; saved: boolean }> {
  const row = unwrap(
    await getSupabase().from("member_preferences").select("preferences").eq("member_id", memberId).maybeSingle(),
  ) as { preferences: unknown } | null;
  return { preferences: normalizePreferences(row?.preferences), saved: Boolean(row) };
}

// Faz o merge sobre o que já está salvo, então um PATCH parcial ("só mudei pra
// calendário") não apaga as colunas que a pessoa tinha escolhido.
export async function saveMemberPreferences(memberId: string, patch: unknown): Promise<MemberPreferences> {
  const current = await getMemberPreferences(memberId);
  const next = mergePreferences(current, patch);
  unwrap(
    await getSupabase()
      .from("member_preferences")
      .upsert({ member_id: memberId, preferences: next, updated_at: nowIso() }, { onConflict: "member_id" }),
  );
  return next;
}

export async function listStatusColors(): Promise<StatusColor[]> {
  const rows = unwrap(await getSupabase().from("status_colors").select("status, color")) as StatusColorRow[];
  const overrides = new Map(rows.map((row) => [row.status, row.color]));
  return TASK_STATUSES.map((status) => ({ status: status.value, color: overrides.get(status.value) || DEFAULT_STATUS_COLORS[status.value] }));
}

export async function setStatusColors(colors: Partial<Record<TaskStatus, string>>): Promise<StatusColor[]> {
  const entries = Object.entries(colors) as [TaskStatus, string][];
  if (entries.length) {
    unwrap(
      await getSupabase()
        .from("status_colors")
        .upsert(entries.map(([status, color]) => ({ status, color, updated_at: nowIso() }))),
    );
  }
  return listStatusColors();
}

// ---------- Aviso (broadcast com confirmação obrigatória) ----------
// Nunca some da tela do destinatário por timeout ou fechar sem clicar — só
// quando ele confirma explicitamente (ver acknowledgeAnnouncement). Ver
// AdminShell (o único componente presente em toda página autenticada) pra
// onde isso é renderizado como modal bloqueante.

type AnnouncementRow = {
  id: string;
  title: string | null;
  body: string;
  created_by: string | null;
  scope: AnnouncementScope;
  scope_role: UserRole | null;
  scope_member_id: string | null;
  active: boolean;
  expires_at: string | null;
  created_at: string;
};

function mapAnnouncement(row: AnnouncementRow): Announcement {
  return {
    id: row.id,
    title: row.title ?? undefined,
    body: row.body,
    createdBy: row.created_by ?? undefined,
    scope: row.scope,
    scopeRole: row.scope_role ?? undefined,
    scopeMemberId: row.scope_member_id ?? undefined,
    active: row.active,
    expiresAt: row.expires_at ?? undefined,
    createdAt: row.created_at,
  };
}

export async function listAnnouncements(): Promise<Announcement[]> {
  const rows = unwrap(await getSupabase().from("announcements").select("*").order("created_at", { ascending: false }));
  return (rows as AnnouncementRow[]).map(mapAnnouncement);
}

export async function createAnnouncement(input: {
  title?: string;
  body: string;
  createdBy?: string;
  scope: AnnouncementScope;
  scopeRole?: UserRole;
  scopeMemberId?: string;
  expiresAt?: string;
}): Promise<Announcement> {
  const row = unwrap(
    await getSupabase()
      .from("announcements")
      .insert({
        id: newId(),
        title: input.title?.trim() || null,
        body: input.body.trim(),
        created_by: input.createdBy || null,
        scope: input.scope,
        scope_role: input.scope === "role" ? input.scopeRole : null,
        scope_member_id: input.scope === "member" ? input.scopeMemberId : null,
        active: true,
        expires_at: input.expiresAt || null,
        created_at: nowIso(),
      })
      .select()
      .single(),
  );
  return mapAnnouncement(row as AnnouncementRow);
}

export async function deactivateAnnouncement(id: string): Promise<void> {
  unwrap(await getSupabase().from("announcements").update({ active: false }).eq("id", id));
}

// Só os avisos ainda pendentes de confirmação PARA ESTE usuário específico —
// escopo (all/role/member) e ack já filtrados, é isso que o AdminShell busca
// no mount pra decidir se mostra o modal bloqueante.
export async function listPendingAnnouncementsForMember(member: { id: string; role: UserRole }): Promise<Announcement[]> {
  const db = getSupabase();
  const now = nowIso();
  const activeRows = unwrap(await db.from("announcements").select("*").eq("active", true)) as AnnouncementRow[];
  const notExpired = activeRows.filter((row) => !row.expires_at || row.expires_at > now);
  const inScope = notExpired.filter(
    (row) => row.scope === "all" || (row.scope === "role" && row.scope_role === member.role) || (row.scope === "member" && row.scope_member_id === member.id),
  );
  if (!inScope.length) return [];

  const ackRows = unwrap(
    await db
      .from("announcement_acknowledgements")
      .select("announcement_id")
      .eq("member_id", member.id)
      .in("announcement_id", inScope.map((row) => row.id)),
  ) as { announcement_id: string }[];
  const ackedIds = new Set(ackRows.map((r) => r.announcement_id));

  return inScope.filter((row) => !ackedIds.has(row.id)).map(mapAnnouncement).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function acknowledgeAnnouncement(announcementId: string, memberId: string): Promise<void> {
  unwrap(
    await getSupabase()
      .from("announcement_acknowledgements")
      .upsert({ announcement_id: announcementId, member_id: memberId, acknowledged_at: nowIso() }),
  );
}

// ---------- Contratos ----------

type ContractRow = {
  id: string;
  project_id: string | null;
  title: string;
  template_id: string;
  payment_mode: "pre" | "pos";
  payment_structure: "mensal" | "escalonado" | "projeto";
  status: ContractStatus;
  fields: Record<string, string> | null;
  body: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

function mapContract(row: ContractRow): Contract {
  return {
    id: row.id,
    projectId: row.project_id ?? undefined,
    title: row.title,
    templateId: row.template_id,
    paymentMode: row.payment_mode,
    paymentStructure: row.payment_structure || "mensal",
    status: row.status,
    fields: row.fields ?? {},
    body: row.body,
    createdBy: row.created_by ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listContracts(projectId?: string): Promise<Contract[]> {
  let query = getSupabase().from("contracts").select("*").order("updated_at", { ascending: false });
  if (projectId) query = query.eq("project_id", projectId);
  const rows = unwrap(await query);
  return (rows as ContractRow[]).map(mapContract);
}

export async function getContract(id: string): Promise<Contract | undefined> {
  const row = unwrap(await getSupabase().from("contracts").select("*").eq("id", id).maybeSingle());
  return row ? mapContract(row as ContractRow) : undefined;
}

export async function createContract(input: {
  title: string;
  templateId: string;
  paymentMode: "pre" | "pos";
  paymentStructure: "mensal" | "escalonado" | "projeto";
  body: string;
  fields?: Record<string, string>;
  projectId?: string | null;
  createdBy?: string;
}): Promise<Contract> {
  const now = nowIso();
  const row = unwrap(
    await getSupabase()
      .from("contracts")
      .insert({
        id: newId(),
        project_id: input.projectId || null,
        title: input.title.trim(),
        template_id: input.templateId,
        payment_mode: input.paymentMode,
        payment_structure: input.paymentStructure,
        status: "rascunho",
        fields: input.fields ?? {},
        body: input.body,
        created_by: input.createdBy || null,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single(),
  );
  return mapContract(row as ContractRow);
}

export async function updateContract(
  id: string,
  patch: Partial<Pick<Contract, "title" | "status" | "fields" | "body" | "paymentMode" | "paymentStructure" | "projectId">>,
): Promise<Contract | undefined> {
  const update: Record<string, unknown> = { updated_at: nowIso() };
  if (patch.title !== undefined) update.title = patch.title.trim();
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.fields !== undefined) update.fields = patch.fields;
  if (patch.body !== undefined) update.body = patch.body;
  if (patch.paymentMode !== undefined) update.payment_mode = patch.paymentMode;
  if (patch.paymentStructure !== undefined) update.payment_structure = patch.paymentStructure;
  if (patch.projectId !== undefined) update.project_id = patch.projectId || null;
  const row = unwrap(await getSupabase().from("contracts").update(update).eq("id", id).select().maybeSingle());
  return row ? mapContract(row as ContractRow) : undefined;
}

export async function deleteContract(id: string): Promise<boolean> {
  const rows = unwrap(await getSupabase().from("contracts").delete().eq("id", id).select("id"));
  return (rows as unknown[]).length > 0;
}

// ---------- Perfil do cliente e credenciais ----------

type ProfileRow = {
  project_id: string; razao_social: string | null; documento: string | null; endereco: string | null;
  cidade: string | null; segmento: string | null; site: string | null;
  responsavel_nome: string | null; responsavel_telefone: string | null; responsavel_email: string | null;
  objetivos: string | null; publico: string | null; historico: string | null; observacoes: string | null;
  guide_manual_fields: string[] | null; guide_generated_at: string | null;
  updated_at: string;
} & Record<string, unknown>;

const PROFILE_FIELDS = [
  ["razaoSocial", "razao_social"], ["documento", "documento"], ["endereco", "endereco"],
  ["representanteNome", "representante_nome"], ["representanteCpf", "representante_cpf"],
  ["cidade", "cidade"], ["segmento", "segmento"], ["site", "site"],
  ["responsavelNome", "responsavel_nome"], ["responsavelTelefone", "responsavel_telefone"],
  ["responsavelEmail", "responsavel_email"], ["objetivos", "objetivos"], ["publico", "publico"],
  ["historico", "historico"], ["observacoes", "observacoes"],
  // Guia do cliente — ver CLIENT_GUIDE_BLOCKS em src/lib/client-guide.ts.
  ["quemEh", "quem_eh"], ["deOndeVeio", "de_onde_veio"], ["oQueFaz", "o_que_faz"],
  ["produtoServico", "produto_servico"], ["historiaDele", "historia_dele"], ["comoTrabalha", "como_trabalha"],
  ["desejo", "desejo"], ["porQueNosProcurou", "por_que_nos_procurou"],
  ["perfilDoCliente", "perfil_do_cliente"], ["pontosDePrecisao", "pontos_de_precisao"],
  ["problemasAnteriores", "problemas_anteriores"],
  ["estrategia", "estrategia"], ["comoExecutar", "como_executar"], ["temasSugeridos", "temas_sugeridos"],
  ["formatosSugeridos", "formatos_sugeridos"], ["referencias", "referencias"],
  ["metas", "metas"], ["verbaAnuncio", "verba_anuncio"], ["regiaoPublico", "regiao_publico"],
  ["chamadaParaAcao", "chamada_para_acao"], ["naoPodeFalar", "nao_pode_falar"], ["contasFerramentas", "contas_ferramentas"],
  ["tamanhoCamiseta", "tamanho_camiseta"], ["gostosPessoais", "gostos_pessoais"],
] as const;

function mapProfile(row: ProfileRow): ProjectProfile {
  const profile: ProjectProfile = { projectId: row.project_id, updatedAt: row.updated_at };
  for (const [chave, coluna] of PROFILE_FIELDS) {
    const valor = row[coluna];
    if (valor) profile[chave] = valor as string;
  }
  profile.guideManualFields = row.guide_manual_fields ?? [];
  if (row.guide_generated_at) profile.guideGeneratedAt = row.guide_generated_at;
  return profile;
}

export async function getProjectProfile(projectId: string): Promise<ProjectProfile | undefined> {
  const row = unwrap(await getSupabase().from("project_profiles").select("*").eq("project_id", projectId).maybeSingle());
  return row ? mapProfile(row as ProfileRow) : undefined;
}

/** As fichas de vários projetos de uma vez, para a lista de contratos. */
export async function listProjectProfiles(projectIds: string[]): Promise<ProjectProfile[]> {
  if (!projectIds.length) return [];
  const rows = unwrap(await getSupabase().from("project_profiles").select("*").in("project_id", projectIds));
  return (rows as ProfileRow[]).map(mapProfile);
}

/** Os contratos como a tela deve mostrar: o rascunho com os dados atuais da ficha. */
export async function contractsWithClient(contracts: Contract[]): Promise<Contract[]> {
  const ids = dedupeIds(contracts.filter((item) => item.status === "rascunho" && item.projectId).map((item) => item.projectId!));
  if (!ids.length) return contracts;
  const [projects, profiles] = await Promise.all([listProjects(), listProjectProfiles(ids)]);
  return contracts.map((item) => withClient(item, projects.find((project) => project.id === item.projectId), profiles.find((profile) => profile.projectId === item.projectId)));
}

// Upsert: o perfil nasce no primeiro salvamento, sem alguém precisar "criar
// ficha" antes de escrever nela.
//
// Edição humana marca o campo como manual. A partir daí a geração por IA não
// encosta mais nele (ver saveGeneratedGuide): quem corrigiu à mão corrigiu
// porque a IA errou, e regerar em cima disso seria desfazer o trabalho.
export async function saveProjectProfile(projectId: string, patch: Partial<ProjectProfile>): Promise<ProjectProfile> {
  const update: Record<string, unknown> = { project_id: projectId, updated_at: nowIso() };
  for (const [chave, coluna] of PROFILE_FIELDS) {
    if (patch[chave] !== undefined) update[coluna] = String(patch[chave] ?? "").trim() || null;
  }

  const tocados = Object.keys(patch).filter((chave) => isGuideFieldKey(chave));
  if (tocados.length) {
    const atual = await getProjectProfile(projectId);
    update.guide_manual_fields = dedupeIds([...(atual?.guideManualFields ?? []), ...tocados]);
  }

  const row = unwrap(await getSupabase().from("project_profiles").upsert(update, { onConflict: "project_id" }).select().single());
  return mapProfile(row as ProfileRow);
}

// Grava o guia que a IA montou a partir das fontes. Só escreve nos campos que
// ninguém corrigiu à mão, e só quando a IA de fato trouxe conteúdo — campo em
// branco na resposta não apaga o que já estava lá.
export async function saveGeneratedGuide(projectId: string, guia: Partial<ProjectProfile>): Promise<ProjectProfile> {
  const atual = await getProjectProfile(projectId);
  const manuais = new Set(atual?.guideManualFields ?? []);
  const update: Record<string, unknown> = { project_id: projectId, updated_at: nowIso(), guide_generated_at: nowIso() };

  for (const [chave, coluna] of PROFILE_FIELDS) {
    if (!isGuideFieldKey(chave) || manuais.has(chave)) continue;
    const valor = String(guia[chave] ?? "").trim();
    if (valor) update[coluna] = valor;
  }

  const row = unwrap(await getSupabase().from("project_profiles").upsert(update, { onConflict: "project_id" }).select().single());
  return mapProfile(row as ProfileRow);
}

// ---------- Fontes do guia ----------

type SourceRow = {
  id: string; project_id: string; title: string; kind: ProjectSourceKind;
  content: string; happened_on: string | null; created_by: string | null; created_at: string;
};

function mapSource(row: SourceRow): ProjectSource {
  return {
    id: row.id, projectId: row.project_id, title: row.title, kind: row.kind,
    content: row.content, happenedOn: row.happened_on ?? undefined,
    createdBy: row.created_by ?? undefined, createdAt: row.created_at,
  };
}

export async function listProjectSources(projectId: string): Promise<ProjectSource[]> {
  const rows = unwrap(await getSupabase().from("project_sources").select("*").eq("project_id", projectId).order("created_at", { ascending: true }));
  return ((rows ?? []) as SourceRow[]).map(mapSource);
}

export async function createProjectSource(input: {
  projectId: string; title: string; kind?: ProjectSourceKind; content: string; happenedOn?: string; createdBy?: string;
}): Promise<ProjectSource> {
  const row = unwrap(await getSupabase().from("project_sources").insert({
    project_id: input.projectId,
    title: input.title.trim(),
    kind: input.kind ?? "reuniao",
    content: input.content,
    happened_on: input.happenedOn || null,
    created_by: input.createdBy || null,
  }).select().single());
  return mapSource(row as SourceRow);
}

export async function deleteProjectSource(projectId: string, id: string): Promise<void> {
  unwrap(await getSupabase().from("project_sources").delete().eq("id", id).eq("project_id", projectId));
}

type CredentialRow = {
  id: string; project_id: string; label: string; kind: CredentialKind;
  username: string | null; url: string | null; notes: string | null;
  secret_encrypted: string | null; created_at: string; updated_at: string;
};

// O segredo cifrado nunca entra no objeto devolvido. Quem quiser ler chama
// revealCredentialSecret, que é uma porta só, fácil de auditar.
function mapCredential(row: CredentialRow): ProjectCredential {
  return {
    id: row.id, projectId: row.project_id, label: row.label, kind: row.kind,
    username: row.username ?? undefined, url: row.url ?? undefined, notes: row.notes ?? undefined,
    hasSecret: Boolean(row.secret_encrypted),
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

export async function listProjectCredentials(projectId: string): Promise<ProjectCredential[]> {
  const rows = unwrap(
    await getSupabase().from("project_credentials").select("*").eq("project_id", projectId).order("created_at"),
  );
  return (rows as CredentialRow[]).map(mapCredential);
}

export async function createProjectCredential(input: {
  projectId: string; label: string; kind: CredentialKind;
  username?: string; url?: string; notes?: string; secretEncrypted?: string; createdBy?: string;
}): Promise<ProjectCredential> {
  const now = nowIso();
  const row = unwrap(
    await getSupabase().from("project_credentials").insert({
      id: newId(), project_id: input.projectId, label: input.label.trim(), kind: input.kind,
      username: input.username?.trim() || null, url: input.url?.trim() || null, notes: input.notes?.trim() || null,
      secret_encrypted: input.secretEncrypted || null, created_by: input.createdBy || null,
      created_at: now, updated_at: now,
    }).select().single(),
  );
  return mapCredential(row as CredentialRow);
}

export async function updateProjectCredential(
  id: string,
  patch: { label?: string; kind?: CredentialKind; username?: string; url?: string; notes?: string; secretEncrypted?: string | null },
): Promise<ProjectCredential | undefined> {
  const update: Record<string, unknown> = { updated_at: nowIso() };
  if (patch.label !== undefined) update.label = patch.label.trim();
  if (patch.kind !== undefined) update.kind = patch.kind;
  if (patch.username !== undefined) update.username = patch.username.trim() || null;
  if (patch.url !== undefined) update.url = patch.url.trim() || null;
  if (patch.notes !== undefined) update.notes = patch.notes.trim() || null;
  // undefined mantém o segredo que já está lá; null apaga; string troca.
  if (patch.secretEncrypted !== undefined) update.secret_encrypted = patch.secretEncrypted;
  const row = unwrap(await getSupabase().from("project_credentials").update(update).eq("id", id).select().maybeSingle());
  return row ? mapCredential(row as CredentialRow) : undefined;
}

export async function deleteProjectCredential(id: string): Promise<boolean> {
  const rows = unwrap(await getSupabase().from("project_credentials").delete().eq("id", id).select("id"));
  return (rows as unknown[]).length > 0;
}

// A única leitura do segredo no sistema inteiro.
export async function readCredentialSecret(id: string): Promise<{ projectId: string; secret: string | null } | undefined> {
  const row = unwrap(
    await getSupabase().from("project_credentials").select("project_id, secret_encrypted").eq("id", id).maybeSingle(),
  ) as { project_id: string; secret_encrypted: string | null } | null;
  if (!row) return undefined;
  return { projectId: row.project_id, secret: row.secret_encrypted };
}
