// Junta, no servidor, o que a base e o MCP precisam ler e gravar em cada lugar.
import { filterByAccess, filterTasksByAccess, filterTasksByListAccess, podeAbrirProjeto, podeAbrirTarefa } from "../authz";
import { contractFigures, currentFigures } from "../contract-client";
import { contractTemplate } from "../contract-templates";
import { memberScope, type CurrentUser } from "../current-user";
import { isOverdue, todayIso } from "../dates";
import { contractBook } from "../finance/book";
import { brl, monthName } from "../finance/calculations";
import { loadFinanceContracts, loadFinanceProduction } from "../finance/storage";
import { readTeam } from "../finance/team";
import { podeApagarTarefa, podeVer } from "../permissions";
import {
  addComment,
  createTask,
  deleteTask,
  getMember,
  getPlan,
  getProject,
  getProjectProfile,
  getTask,
  listContracts,
  listKnowledgeDocs,
  listMembers,
  listPlanApprovalResponses,
  listPlanCaptacoes,
  listPlanItemApprovals,
  listPlans,
  listProjectProfiles,
  listProjects,
  listProjectSources,
  listProjectTeam,
  listTags,
  listTasks,
  notifyTaskAssigned,
  TaskRuleError,
  updateTask,
} from "../storage";
import { listTimeline } from "../timeline/store";
import type { Member, Tag, Task } from "../types";
import type { AiAction, AiConnection } from "./connections";
import type { McpAccess, McpTaskSummary } from "./mcp";
import { buildBrief, clientAnswers, currentTimeline, fold, KnowledgeInputError, latestApproved, parseLearning, redact, searchBase, type Brief, type ClientFacts } from "./model";
import { countPendingFrom, createLearning, listLearnings, listReviewEvents, logAccess } from "./store";
import { knowledgeData, type KnowledgeData } from "./view";

type Scope = Pick<CurrentUser, "accessibleProjectIds">;
const MAX_PENDING = 50;
const WAITING_APPROVAL = new Set(["aprovacao_copy", "para_aprovacao"]);

async function clientsOf(scope: Scope) {
  return filterByAccess(await listProjects(), scope.accessibleProjectIds).filter((project) => project.status !== "concluido");
}

export async function loadKnowledge(user: CurrentUser): Promise<KnowledgeData> {
  const canEdit = user.role === "dono";
  const [docs, learnings, events, projects, formats] = await Promise.all([listKnowledgeDocs(), listLearnings(), canEdit ? listReviewEvents() : [], clientsOf(user), listTags("formato")]);
  const profiles = await listProjectProfiles(projects.map((project) => project.id));
  return knowledgeData({ docs, learnings, events, projects, profiles, formats: formats.map((tag) => tag.label), userId: user.id, canEdit });
}

export async function loadClient(projectId: string): Promise<ClientFacts | undefined> {
  const [project, profile, timeline, tasks, formats] = await Promise.all([getProject(projectId), getProjectProfile(projectId), listTimeline(projectId), listTasks({ projectIds: [projectId], projection: "production" }), listTags("formato")]);
  if (!project) return undefined;
  return { project, profile, timeline, approved: latestApproved(tasks, formats) };
}

export async function loadBrief(projectId: string, format: string): Promise<Brief | undefined> {
  const [client, docs, learnings] = await Promise.all([loadClient(projectId), listKnowledgeDocs(), listLearnings()]);
  return client && buildBrief({ client, docs, learnings, format, today: todayIso() });
}

function findTagId(tags: Tag[], kind: Tag["kind"], wanted?: string): string | undefined {
  if (!wanted?.trim()) return undefined;
  const query = fold(wanted);
  const pool = tags.filter((tag) => tag.kind === kind);
  const exact = pool.find((tag) => tag.id === wanted || fold(tag.label) === query);
  if (exact) return exact.id;
  const stem = query.replace(/(s|eis)$/, "");
  return pool.find((tag) => fold(tag.label).includes(stem) || stem.includes(fold(tag.label).replace(/(s|eis)$/, "")))?.id;
}

function findMemberId(members: Member[], wanted: string, selfId: string): Member | undefined {
  const query = fold(wanted);
  if (query === "eu" || query === "mim" || query === "me") return members.find((item) => item.id === selfId);
  const exact = members.find((item) => item.id === wanted || fold(item.name) === query || fold(item.email) === query);
  if (exact) return exact;
  return members.find((item) => fold(item.name).includes(query));
}

function toTaskSummary(task: Task, projectNames: Map<string, string>, memberNames: Map<string, string>, tagNames: Map<string, string>): McpTaskSummary {
  return {
    id: task.id,
    name: task.name,
    projectId: task.projectId,
    projectName: projectNames.get(task.projectId) ?? "Projeto",
    status: task.status,
    dueDate: task.dueDate,
    assigneeId: task.assigneeId,
    assigneeName: task.assigneeId ? memberNames.get(task.assigneeId) : undefined,
    planId: task.planId,
    formats: (task.formatTagIds ?? []).map((id) => tagNames.get(id)).filter((item): item is string => Boolean(item)),
    overdue: isOverdue(task.dueDate, task.status),
  };
}

export type MemberMcpOptions = {
  connectionId?: string;
  connectionName?: string;
  canSuggest: boolean;
  canWrite: boolean;
  log?: (action: string, detail: string, projectId?: string) => Promise<void>;
};

/** Monta o acesso MCP completo de um membro ativo, espelhando cargo e escopo em tempo real. */
export async function memberMcpAccess(member: Member, options: MemberMcpOptions): Promise<McpAccess> {
  const scope = await memberScope(member.id, member.role);
  const user: CurrentUser = { ...member, ...scope };
  const canSeeContracts = podeVer(member.role, "contratos");
  const canSeeFinance = podeVer(member.role, "financeiro");
  const canSeeMyFinance = podeVer(member.role, "meu_financeiro");
  const log = options.log ?? (async () => {});

  return {
    member: { id: member.id, name: member.name, role: member.role },
    canSuggest: options.canSuggest,
    canWrite: options.canWrite,
    async clients() {
      const projects = await clientsOf(scope);
      return projects.map((project) => ({
        id: project.id,
        name: project.name,
        status: project.status,
        city: project.clientCity,
        instagram: project.clientInstagram,
      }));
    },
    async brief(clientId, format) {
      if (!podeAbrirProjeto(user, clientId)) throw new Error("Cliente fora do seu acesso.");
      const brief = await loadBrief(clientId, format);
      if (!brief) throw new Error("Cliente não encontrado.");
      return brief;
    },
    async clientDetails(clientId) {
      if (!podeAbrirProjeto(user, clientId)) return "Cliente fora do seu acesso.";
      const [client, learnings, sources, teamIds, members] = await Promise.all([
        loadClient(clientId),
        listLearnings(),
        listProjectSources(clientId),
        listProjectTeam(clientId),
        listMembers(),
      ]);
      if (!client) return "Cliente não encontrado.";
      const { answers, missing } = clientAnswers(client.profile);
      const learned = learnings.filter((item) => item.status === "valendo" && item.projectId === clientId).map((item) => `- ${redact(item.text)}`);
      const memberMap = new Map(members.map((item) => [item.id, item]));
      const team = teamIds.map((id) => memberMap.get(id)).filter((item): item is Member => Boolean(item?.active));
      const timeline = currentTimeline(client.timeline, todayIso());
      const sections = [
        `## ${client.project.name} (id: ${client.project.id})`,
        [
          client.project.client ? `Contato principal: ${client.project.client}` : "",
          client.project.clientCity ? `Cidade: ${client.project.clientCity}` : "",
          client.project.clientInstagram ? `Instagram: ${client.project.clientInstagram}` : "",
        ].filter(Boolean).join(" | "),
        team.length ? `Equipe do cliente: ${team.map((item) => `${item.name} (${item.role})`).join(", ")}` : "",
        "",
        "### Guia do cliente",
        ...(answers.length ? answers.map((item) => `- **${item.question}** ${item.text}`) : ["(Guia ainda não preenchido)"]),
        missing.length ? `\nCampos ainda pendentes no guia: ${missing.join(" ")}` : "",
        timeline ? `\n### Linha do tempo\n${timeline}` : "",
        learned.length ? `\n### Aprendizados ativos\n${learned.join("\n")}` : "",
        client.approved.length ? `\n### Últimos conteúdos aprovados\n${client.approved.map((item) => `- ${item.title}${item.format ? ` (${item.format})` : ""}`).join("\n")}` : "",
        sources.length
          ? `\n### Fontes e reuniões recentes (${sources.length})\n${sources.slice(0, 6).map((source) => `- [${source.kind}] ${source.title}: ${redact(source.content).slice(0, 260)}`).join("\n")}`
          : "",
      ];
      return sections.filter(Boolean).join("\n");
    },
    async search(query) {
      const [docs, learnings, projects] = await Promise.all([listKnowledgeDocs(), listLearnings(), clientsOf(scope)]);
      const profiles = new Map((await listProjectProfiles(projects.map((project) => project.id))).map((profile) => [profile.projectId, profile]));
      const visible = new Set(projects.map((project) => project.id));
      return searchBase(query, {
        docs,
        learnings: learnings.filter((item) => !item.projectId || visible.has(item.projectId)),
        clients: projects.map((project) => ({ project, profile: profiles.get(project.id), timeline: [], approved: [] })),
      });
    },
    async team(projectId) {
      const members = (await listMembers()).filter((item) => item.active);
      if (!projectId) return members.map(({ id, name, role, active }) => ({ id, name, role, active }));
      if (!podeAbrirProjeto(user, projectId)) return [];
      const ids = new Set(await listProjectTeam(projectId));
      return members.filter((item) => ids.has(item.id)).map(({ id, name, role, active }) => ({ id, name, role, active }));
    },
    async plans(projectId) {
      if (projectId && !podeAbrirProjeto(user, projectId)) return [];
      const [projects, allPlans, allTasks] = await Promise.all([
        clientsOf(scope),
        listPlans(projectId),
        listTasks({ projectIds: projectId ? [projectId] : scope.accessibleProjectIds, listKinds: scope.accessibleListKinds, projection: "list" }),
      ]);
      const projectMap = new Map(projects.map((project) => [project.id, project.name]));
      const visiblePlans = allPlans.filter((plan) => projectMap.has(plan.projectId) && plan.status !== "archived").slice(0, 20);
      const packagesList = await Promise.all(visiblePlans.map((plan) => listPlanCaptacoes(plan.id)));
      return visiblePlans.map((plan, index) => {
        const tasks = allTasks.filter((task) => task.planId === plan.id);
        const done = tasks.filter((task) => task.status === "aprovado" || task.status === "finalizado").length;
        return {
          id: plan.id,
          projectId: plan.projectId,
          projectName: projectMap.get(plan.projectId) ?? "Projeto",
          title: plan.title,
          month: plan.periodMonth,
          status: plan.status,
          packages: packagesList[index].map((pkg) => ({ id: pkg.id, label: pkg.label, kind: pkg.packageKind })),
          totalTasks: tasks.length,
          doneTasks: done,
        };
      });
    },
    async tasks(filter) {
      if (filter.projectId && !podeAbrirProjeto(user, filter.projectId)) return [];
      const projectIds = filter.projectId ? [filter.projectId] : scope.accessibleProjectIds;
      const [projects, members, tags, rawTasks] = await Promise.all([
        clientsOf(scope),
        listMembers(),
        listTags(),
        listTasks({ all: true, projection: "list", projectIds, listKinds: scope.accessibleListKinds }),
      ]);
      const projectNames = new Map(projects.map((project) => [project.id, project.name]));
      const memberNames = new Map(members.map((item) => [item.id, item.name]));
      const tagNames = new Map(tags.map((tag) => [tag.id, tag.label]));
      const assigneeMember = filter.assignee ? findMemberId(members, filter.assignee, member.id) : undefined;
      if (filter.assignee && !assigneeMember) return [];

      const query = filter.query ? fold(filter.query) : "";
      const visible = filterTasksByListAccess(filterTasksByAccess(rawTasks, projectIds), scope.accessibleListKinds);
      const filtered = visible.filter((task) => {
        if (filter.planId && task.planId !== filter.planId) return false;
        if (filter.status && task.status !== filter.status) return false;
        if (assigneeMember && task.assigneeId !== assigneeMember.id) return false;
        if (filter.onlyOverdue && !isOverdue(task.dueDate, task.status)) return false;
        if (filter.onlyWaitingApproval && !WAITING_APPROVAL.has(task.status)) return false;
        if (query && !fold(`${task.name} ${task.description ?? ""}`).includes(query)) return false;
        return true;
      });
      filtered.sort((a, b) => (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99"));
      return filtered.slice(0, filter.limit ?? 30).map((task) => toTaskSummary(task, projectNames, memberNames, tagNames));
    },
    async task(taskId) {
      const existing = await getTask(taskId);
      if (!existing || !podeAbrirTarefa(user, existing)) return undefined;
      const [project, members, tags, plan, approvals, responses] = await Promise.all([
        getProject(existing.projectId),
        listMembers(),
        listTags(),
        existing.planId ? getPlan(existing.planId) : Promise.resolve(undefined),
        listPlanItemApprovals([existing.id]),
        listPlanApprovalResponses(existing.id),
      ]);
      const memberNames = new Map(members.map((item) => [item.id, item.name]));
      const tagNames = new Map(tags.map((tag) => [tag.id, tag.label]));
      const approvalItems = [
        ...approvals.map((item) => ({
          stage: `v${item.reviewVersion}`,
          status: item.status,
          updatedAt: item.updatedAt,
        })),
        ...responses.map((item) => ({
          stage: `v${item.reviewVersion}`,
          status: item.status,
          comment: item.comment ? redact(item.comment) : undefined,
          reviewer: item.reviewerName,
          updatedAt: item.createdAt,
        })),
      ];
      return {
        id: existing.id,
        name: existing.name,
        projectId: existing.projectId,
        projectName: project?.name ?? "Projeto",
        status: existing.status,
        dueDate: existing.dueDate,
        assigneeId: existing.assigneeId,
        assigneeName: existing.assigneeId ? memberNames.get(existing.assigneeId) : undefined,
        planId: existing.planId,
        planTitle: plan?.title,
        formats: (existing.formatTagIds ?? []).map((id) => tagNames.get(id)).filter((item): item is string => Boolean(item)),
        channels: (existing.channelTagIds ?? []).map((id) => tagNames.get(id)).filter((item): item is string => Boolean(item)),
        categories: (existing.categoryTagIds ?? []).map((id) => tagNames.get(id)).filter((item): item is string => Boolean(item)),
        overdue: isOverdue(existing.dueDate, existing.status),
        description: redact(existing.description ?? ""),
        driveLink: existing.driveLink,
        comments: (existing.comments ?? []).map((item) => ({ author: item.author, text: redact(item.text), createdAt: item.createdAt })),
        approvals: approvalItems,
        createdBy: existing.createdBy,
      };
    },
    async createTask(input) {
      if (!options.canWrite) return { error: "Escrita desativada nesta conexão." };
      if (!podeAbrirProjeto(user, input.projectId)) return { error: "Sem acesso a este projeto." };
      const [project, members, tags, plans] = await Promise.all([getProject(input.projectId), listMembers(), listTags(), listPlans(input.projectId)]);
      if (!project) return { error: "Projeto não encontrado." };
      const formatId = findTagId(tags, "formato", input.format);
      if (input.format && !formatId) {
        const available = tags.filter((tag) => tag.kind === "formato").map((tag) => tag.label).join(", ");
        return { error: `Formato "${input.format}" não encontrado. Formatos cadastrados: ${available || "nenhum"}.` };
      }
      const channelId = findTagId(tags, "canal", input.channel);
      let assigneeId: string | undefined;
      if (input.assignee) {
        const found = findMemberId(members.filter((item) => item.active), input.assignee, member.id);
        if (!found) return { error: `Responsável "${input.assignee}" não encontrado.` };
        assigneeId = found.id;
      }
      let planId: string | undefined;
      if (input.plan) {
        const q = fold(input.plan);
        const foundPlan = plans.find((plan) => plan.id === input.plan || plan.periodMonth === input.plan || fold(plan.title).includes(q));
        if (!foundPlan) return { error: `Plano "${input.plan}" não encontrado para ${project.name}.` };
        planId = foundPlan.id;
      }
      try {
        const created = await createTask({
          projectId: input.projectId,
          createdBy: member.id,
          name: input.title,
          description: input.description,
          status: input.status ?? "rascunho",
          dueDate: input.dueDate,
          assigneeId,
          formatTagIds: formatId ? [formatId] : undefined,
          channelTagIds: channelId ? [channelId] : undefined,
          planId,
          driveLink: input.driveLink,
        });
        await notifyTaskAssigned(created, member.id);
        const memberNames = new Map(members.map((item) => [item.id, item.name]));
        const tagNames = new Map(tags.map((tag) => [tag.id, tag.label]));
        return { task: toTaskSummary(created, new Map([[project.id, project.name]]), memberNames, tagNames) };
      } catch (error) {
        if (error instanceof TaskRuleError) return { error: error.message };
        throw error;
      }
    },
    async updateTask(input) {
      if (!options.canWrite) return { error: "Escrita desativada nesta conexão." };
      const existing = await getTask(input.taskId);
      if (!existing || !podeAbrirTarefa(user, existing)) return { error: "Tarefa não encontrada ou sem acesso." };
      const [project, members, tags, plans] = await Promise.all([getProject(existing.projectId), listMembers(), listTags(), listPlans(existing.projectId)]);
      let formatTagIds: string[] | undefined;
      if (input.format !== undefined) {
        const id = findTagId(tags, "formato", input.format);
        if (!id) return { error: `Formato "${input.format}" não encontrado.` };
        formatTagIds = [id];
      }
      let channelTagIds: string[] | undefined;
      if (input.channel !== undefined) {
        const id = findTagId(tags, "canal", input.channel);
        if (!id) return { error: `Canal "${input.channel}" não encontrado.` };
        channelTagIds = [id];
      }
      let assigneeId: string | null | undefined;
      if (input.assignee === null) assigneeId = null;
      else if (input.assignee !== undefined) {
        const found = findMemberId(members.filter((item) => item.active), input.assignee, member.id);
        if (!found) return { error: `Responsável "${input.assignee}" não encontrado.` };
        assigneeId = found.id;
      }
      let planId: string | null | undefined;
      if (input.plan === null) planId = null;
      else if (input.plan !== undefined) {
        const q = fold(input.plan);
        const foundPlan = plans.find((plan) => plan.id === input.plan || plan.periodMonth === input.plan || fold(plan.title).includes(q));
        if (!foundPlan) return { error: `Plano "${input.plan}" não encontrado.` };
        planId = foundPlan.id;
      }
      try {
        const updated = await updateTask(
          input.taskId,
          {
            name: input.title,
            description: input.description,
            status: input.status,
            dueDate: input.dueDate === null ? "" : input.dueDate,
            assigneeId: assigneeId === null ? "" : assigneeId,
            formatTagIds,
            channelTagIds,
            planId: planId === null ? "" : planId,
            driveLink: input.driveLink === null ? "" : input.driveLink,
          },
          member.id,
        );
        if (!updated) return { error: "Tarefa não encontrada." };
        if (assigneeId !== undefined) await notifyTaskAssigned(updated, member.id, existing.assigneeId);
        const memberNames = new Map(members.map((item) => [item.id, item.name]));
        const tagNames = new Map(tags.map((tag) => [tag.id, tag.label]));
        return { task: toTaskSummary(updated, new Map([[existing.projectId, project?.name ?? "Projeto"]]), memberNames, tagNames) };
      } catch (error) {
        if (error instanceof TaskRuleError) return { error: error.message };
        throw error;
      }
    },
    async commentTask(taskId, text) {
      if (!options.canWrite) return { ok: false, error: "Escrita desativada nesta conexão." };
      const existing = await getTask(taskId);
      if (!existing || !podeAbrirTarefa(user, existing)) return { ok: false, error: "Tarefa não encontrada ou sem acesso." };
      await addComment(taskId, { author: member.name, authorMemberId: member.id, text });
      return { ok: true };
    },
    async deleteTask(taskId) {
      if (!options.canWrite) return { ok: false, error: "Escrita desativada nesta conexão." };
      const existing = await getTask(taskId);
      if (!existing || !podeAbrirTarefa(user, existing) || !podeAbrirProjeto(user, existing.projectId)) {
        return { ok: false, error: "Tarefa não encontrada ou sem acesso." };
      }
      if (!podeApagarTarefa(member.role, member.id, existing)) {
        return { ok: false, error: "Seu cargo não tem permissão para apagar esta tarefa." };
      }
      const project = await getProject(existing.projectId);
      const removed = await deleteTask(taskId);
      if (!removed) return { ok: false, error: "Tarefa não encontrada." };
      return { ok: true, removedName: existing.name, projectId: existing.projectId, projectName: project?.name };
    },
    async suggest(input) {
      if (options.connectionId && (await countPendingFrom(options.connectionId)) >= MAX_PENDING) {
        return `Já há ${MAX_PENDING} sugestões esperando. O dono precisa revisar antes de receber mais.`;
      }
      try {
        const learning = parseLearning(input);
        await createLearning({
          ...learning,
          origin: [options.connectionName || member.name, learning.origin].filter(Boolean).join(", "),
          status: "pendente",
          source: "ia",
          createdBy: member.id,
          connectionId: options.connectionId,
        });
        return "";
      } catch (error) {
        if (error instanceof KnowledgeInputError) return error.message;
        throw error;
      }
    },
    ...(canSeeContracts
      ? {
          async contracts(projectId?: string) {
            const [contracts, projects] = await Promise.all([listContracts(projectId), listProjects()]);
            const projectNames = new Map(projects.map((project) => [project.id, project.name]));
            if (!contracts.length) return "Nenhum contrato encontrado.";
            return [
              `## Contratos (${contracts.length})`,
              ...contracts.map((contract) => {
                const fig = contractFigures(contract);
                const tpl = contractTemplate(contract.templateId)?.label || contract.title;
                const value = currentFigures(contract, todayIso().slice(0, 7)).value;
                const period = [contract.fields.vigencia_inicio, fig.end].filter(Boolean).join(" até ");
                return `- ${projectNames.get(contract.projectId ?? "") ?? "Sem projeto"} · ${tpl} | status: ${contract.status}${value ? ` | valor: ${value}` : ""}${period ? ` | vigência: ${period}` : ""}`;
              }),
            ].join("\n");
          },
        }
      : {}),
    ...(canSeeFinance
      ? {
          async finance(month?: string) {
            const competence = month || todayIso().slice(0, 7);
            const [bookData, prodData] = await Promise.all([loadFinanceContracts(), loadFinanceProduction()]);
            const [monthBook] = contractBook(bookData, [competence]);
            const projectNames = new Map(bookData.projects.map((project) => [project.id, project.name]));
            const team = readTeam(prodData).people(competence);
            const teamTotal = team.reduce((sum, item) => sum + item.month.total, 0);
            const totalRevenue = (monthBook?.total ?? 0) + (monthBook?.extraTotal ?? 0);
            const lines = [
              `## Financeiro — ${monthName(competence)} (${competence})`,
              `Receita recorrente prevista: ${brl(monthBook?.total ?? 0)} (garantida em contrato vigente: ${brl(monthBook?.secured ?? 0)})`,
              monthBook?.extraTotal ? `Projetos fechados / avulsos no mês: ${brl(monthBook.extraTotal)}` : "",
              `Receita total do mês: ${brl(totalRevenue)}`,
              `Custo de produção da equipe no mês: ${brl(teamTotal)}`,
              `Saldo bruto (receita - produção): ${brl(totalRevenue - teamTotal)}`,
              "",
              "### Mensalidades por cliente",
              ...(monthBook?.rows.length
                ? monthBook.rows.map((row) => `- ${projectNames.get(row.projectId) ?? "Cliente"} · ${row.service}: ${brl(row.amount)}${row.secured ? "" : " (mês a mês)"}`)
                : ["- Nenhuma mensalidade registrada neste mês."]),
            ];
            if (monthBook?.extras.length) {
              lines.push("", "### Avulsos / projetos fechados", ...monthBook.extras.map((row) => `- ${projectNames.get(row.projectId) ?? "Cliente"} · ${row.service}: ${brl(row.amount)}`));
            }
            lines.push(
              "",
              "### Produção da equipe",
              ...(team.length
                ? team.map(({ member: person, month: pm }) => `- ${person.name}: ${brl(pm.total)} (${pm.pieces.length} peça(s), estado: ${pm.state})`)
                : ["- Nenhuma produção registrada neste mês."]),
            );
            return lines.filter((line) => line !== undefined).join("\n");
          },
        }
      : {}),
    ...(canSeeMyFinance
      ? {
          async myFinance(month?: string) {
            const prodData = await loadFinanceProduction();
            const person = readTeam(prodData).person(member, todayIso());
            const selected = month ? person.months.filter((item) => item.month === month) : person.months.slice(0, 3);
            const lines = [
              `## Meu financeiro — ${member.name}`,
              `Em andamento: ${person.waiting.inProgress} | Em ajuste: ${person.waiting.adjusting.length}`,
              "",
              ...selected.flatMap((pm) => [
                `### ${monthName(pm.month)} (${pm.month}) — ${brl(pm.total)} (${pm.state})`,
                ...(pm.pieces.length
                  ? pm.pieces.map((piece) => `- ${piece.name} (${piece.client}): ${piece.amount !== null ? brl(piece.amount) : piece.issue || "sem valor"}`)
                  : ["- Nenhuma peça contabilizada neste mês."]),
              ]),
            ];
            return lines.join("\n");
          },
        }
      : {}),
    log,
  };
}

/** O que uma conexão pode fazer. O acesso é o da pessoa dona dela, lido na hora:
 * saiu do cliente ou foi desativada, a IA para junto. */
export async function connectionAccess(connection: AiConnection): Promise<McpAccess | undefined> {
  const member = await getMember(connection.memberId);
  if (!member?.active) return undefined;
  return memberMcpAccess(member, {
    connectionId: connection.id,
    connectionName: connection.name,
    canSuggest: connection.canSuggest,
    canWrite: connection.canWrite !== false,
    log: (action, detail, projectId) => logAccess(connection.id, action as AiAction, detail, projectId),
  });
}
