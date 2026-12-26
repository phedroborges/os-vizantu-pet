import { CLOSED_TASK_STATUSES, OVERDUE_STATUSES } from "./types";
import { todayIso } from "./dates";
import type { TaskSummary } from "./storage";
import type { ProjectTab } from "./permissions";

export type ProjectSection = ProjectTab | "gestao";
export function projectSection(value: string | undefined, allowed: ProjectTab[]): ProjectSection {
  if (value === "gestao") return "gestao";
  // O atendimento mora dentro de Resultados, no caminho Físico. Link antigo ainda abre.
  if (value === "atendimento") value = "resultados";
  return allowed.find((t) => t === value && t !== "linha_do_tempo") ?? "informacoes";
}

export function projectStats(tasks: TaskSummary[], today = todayIso()) {
  let open = 0,
    waiting = 0,
    late = 0,
    next = "";
  for (const { status, dueDate } of tasks) {
    if (CLOSED_TASK_STATUSES.includes(status)) continue;
    open++;
    if (status === "para_aprovacao" || status === "aprovacao_copy") waiting++;
    if (dueDate && dueDate < today && OVERDUE_STATUSES.includes(status)) late++;
    if (dueDate && dueDate >= today && (!next || dueDate < next)) next = dueDate;
  }
  return {
    open,
    waiting,
    late,
    next:
      next === today
        ? "Hoje"
        : next
          ? next.slice(0, 10).split("-").reverse().slice(0, 2).join("/")
          : "Sem prazo futuro",
  };
}
