// As tarefas da prévia, as mesmas em Tarefas, Projetos, Planos e Financeiro.
import { isOverdue, isoDateInSaoPaulo } from "@/lib/dates";
import { emptySections, serializeDescription } from "@/lib/description-sections";
import { OVERDUE_STATUSES, type Task } from "@/lib/types";
import { demoProjects } from "./demo-contracts";
import { dropOldDemo, readDemo as read } from "./demo-store";
import { demoContents } from "./planos/demo";
import { sampleReport } from "./sample";

export function demoData() {
  const { tasks, nowIso } = sampleReport();
  const now = Date.parse(nowIso);
  dropOldDemo(nowIso);
  let next = 0;
  const examples = tasks.map((task) => ({
    ...task,
    driveLink: undefined,
    description: task.name.endsWith("Dia de adoção")
      ? serializeDescription({
          ...emptySections(),
          direcionamento:
            "Apresentar os animais que vão participar da feira de adoção. Confirmar o local e o horário com a equipe antes de publicar.",
          roteiro:
            "Abrir com um retrato de cada animal. Na sequência, mostrar o nome, a idade e uma curiosidade. Fechar com o endereço da feira.",
          legenda: "Quem vai ganhar um novo amigo neste sábado? Conheça a turma que está esperando por uma família.",
          referencia: "Retratos da última feira, com fundo claro e o nome de cada pet em destaque.",
        })
      : task.description,
    dueDate:
      task.dueDate &&
      OVERDUE_STATUSES.includes(task.status) &&
      !isOverdue(task.dueDate, task.status) &&
      task.status !== "aprovacao_copy"
        ? isoDateInSaoPaulo(now + (next++ % 9) * 86400000)
        : task.dueDate,
  }));
  // Uma peça aprovada sem formato: o Financeiro avisa que ela ficou sem valor.
  const loose = examples.findLast((task) => task.status === "finalizado" && task.assigneeId === "m5")?.id;
  const all = examples.map((t, i) => ({
    ...t,
    ...(t.id === loose ? { formatTagIds: [] } : {}),
    planId: t.projectId + (t.status === "finalizado" && i < examples.length - 72 ? "-old" : "-now"),
  }));
  return {
    projects: demoProjects(),
    tasks: read<Task[]>("demo-tasks-" + nowIso, demoContents(all)),
    key: "demo-tasks-" + nowIso,
    nowIso,
  };
}
export const demoTasks = () => demoData().tasks;
