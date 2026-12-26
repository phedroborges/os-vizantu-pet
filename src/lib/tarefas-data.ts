import type { CurrentUser } from "@/lib/current-user";
import { podeAbrirTarefa } from "@/lib/authz";
import { listMembers, listProjects, listStatusColors, listTags, listMemberQueue } from "@/lib/storage";

// Compartilhado entre /tarefas e /tarefas/[id] — mesma busca + filtro por
// acesso, pra não divergir entre as duas rotas.
export async function loadTarefasData(user: CurrentUser) {
  const [tasks, projects, members, tags, statusColors] = await Promise.all([
    listMemberQueue({ projectIds: user.accessibleProjectIds, listKinds: user.accessibleListKinds }, user.id),
    listProjects(),
    listMembers(),
    listTags(),
    listStatusColors(),
  ]);

  const visibleProjects = user.accessibleProjectIds === "all" ? projects : projects.filter((p) => user.accessibleProjectIds.includes(p.id));
  const visibleTasks = tasks.filter((task) => podeAbrirTarefa(user, task));
  // De cliente que não é da pessoa, mas em que ela tem tarefa, só vai o que a
  // lista mostra: o nome e a foto.
  const own = new Set(visibleProjects.map((project) => project.id));
  const visiting = new Set(visibleTasks.map((task) => task.projectId).filter((id) => !own.has(id)));
  const guestProjects = projects.filter((project) => visiting.has(project.id)).map(({ id, name, avatarUrl, avatarColor, status, createdAt, updatedAt }) => ({ id, name, avatarUrl, avatarColor, status, createdAt, updatedAt }));

  return { tasks: visibleTasks, projects: visibleProjects, guestProjects, members, categoryTags: tags.filter((tag) => tag.kind === "categoria"), formatTags: tags.filter((tag) => tag.kind === "formato"), channelTags: tags.filter((tag) => tag.kind === "canal"), statusColors };
}
