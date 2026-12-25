// As tarefas da prévia, as mesmas em Tarefas, Projetos, Planos e Financeiro.
import { isOverdue, isoDateInSaoPaulo } from "@/lib/dates";
import { emptySections, serializeDescription } from "@/lib/description-sections";
import { OVERDUE_STATUSES, type Task } from "@/lib/types";
import { demoProjects } from "./demo-contracts";
import { dropOldDemo, readDemo as read } from "./demo-store";
import { demoContents } from "./planos/demo";
import { sampleReport } from "./sample";

/** Uma tarefa com história: o mesmo volume de salvamentos que uma tarefa real tem. */
function demoStory(task: Task, now: number): Task["comments"] {
  const at = (hoursAgo: number, seconds = 0) => new Date(now - hoursAgo * 3_600_000 + seconds * 1000).toISOString();
  const change = (id: string, who: string, fieldKey: string, oldValue: unknown, newValue: unknown, createdAt: string): Task["comments"][number] => ({ id: `${task.id}-${id}`, author: "Sistema", authorMemberId: who, kind: "activity", fieldKey, oldValue, newValue, createdAt, text: "" });
  const full = task.description ?? "";
  const start = full.indexOf("**Legenda**");
  const typing = Array.from({ length: 24 }, (_, i) => {
    const cut = (step: number) => full.slice(0, start + Math.round(((full.length - start) * step) / 24)).trim();
    return change(`t${i}`, "m1", "description", cut(i), cut(i + 1), at(50, i * 40));
  });
  return [
    change("new", "m1", "created", null, task.name, at(96)),
    ...typing,
    change("tag", "m1", "formatTagIds", [], task.formatTagIds, at(49.4)),
    change("who", "m1", "assigneeId", "m1", "m2", at(49)),
    change("s1", "m1", "status", "aguardando_captacao", "pronto_para_criacao", at(48.9)),
    change("due", "m1", "dueDate", isoDateInSaoPaulo(now - 86400000), task.dueDate, at(26)),
    { id: `${task.id}-c1`, author: "Erika Iorrana", authorMemberId: "m2", createdAt: at(25), text: "Faltou a foto de um dos cães. @Cynthia Almeida, consegue pedir para o cliente?" },
    change("fix", "m2", "description", full.replace("Fechar com o endereço da feira", "Fechar com a logo"), full, at(3)),
    change("s2", "m2", "status", "em_criacao", task.status, at(2)),
    { id: `${task.id}-c2`, author: "Cynthia Almeida", authorMemberId: "m1", createdAt: at(1), text: "Chegou! Já coloquei na pasta do Drive." },
  ];
}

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
  for (const task of examples) if (task.name.endsWith("Dia de adoção")) task.comments = demoStory(task as Task, Math.min(now, Date.now()));
  // O timer usa a hora de verdade, e a prévia se passa às 18h: sem isto, a criação
  // começaria no futuro. A segunda aparece pausada.
  examples.filter((task) => task.status === "em_criacao").forEach((task, i) => {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    task.statusHistory = task.statusHistory.map((entry) =>
      entry.status === "em_criacao" && !entry.exitedAt
        ? { ...entry, enteredAt: ago(38 + i * 97), ...(i === 1 ? { pauses: [{ from: ago(50), to: null }] } : {}) }
        : entry,
    );
  });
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
