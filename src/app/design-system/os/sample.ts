import type { Project, Task, TaskStatus } from "@/lib/types";
import { todayIso, isoDateInSaoPaulo } from "@/lib/dates";
import type { DashboardClientActivity } from "@/lib/dashboard-metrics";

// Histórico sintético e determinístico. Não usa o banco nem os canais do cliente.
export function sampleReport() {
  const hour = 3600000;
  const base = Date.parse(todayIso() + "T18:00:00-03:00");
  const at = (hours: number) => new Date(base - hours * hour).toISOString();
  const projects: Project[] = [
    "Casa Caramelo",
    "Clínica VetVida",
    "Mundo Animal",
    "Pet do Bairro",
    "Clube das Patas",
    "Auê Pet",
    "Bicho Feliz",
    "Villa Vet",
  ].map((name, i) => ({
    id: "pet-" + i,
    avatarUrl: "/os/projects/" + i + (i ? ".svg" : ".webp"),
    name,
    client: name,
    status: "ativo",
    createdAt: at(2000),
    updatedAt: at(0),
    avatarColor: ["#BC621D", "#227C77", "#7143CF", "#305BA8", "#B1466B"][i % 5],
  }));
  const titles = [
    "Banho e tosa sem estresse",
    "Campanha de vacinação",
    "Bastidores da creche",
    "Check-up do seu pet",
    "Agenda de dezembro",
    "Primeira consulta do filhote",
    "Clube de vantagens",
    "Cuidados com as patinhas",
    "Novidades da loja",
    "Conheça a equipe",
    "Dia de adoção",
    "Depoimento de tutor",
  ];
  const tasks: Task[] = [];
  const events: DashboardClientActivity["events"] = [];
  function add(day: number, client: number, status: TaskStatus, age: number, late = 0) {
    const i = tasks.length;
    const id = "demo-" + i;
    const closed = status === "finalizado";
    const format = i % 3;
    const trail: TaskStatus[] = ["rascunho", "aprovacao_copy", "pronto_para_criacao", "em_criacao", "revisao"];
    if (i % 7 === 0 || status === "ajuste") trail.push("ajuste", "revisao");
    trail.push("para_aprovacao", "aprovado", "finalizado");
    const steps = trail.slice(0, trail.indexOf(status) + 1);
    let offset = day * 24 + age;
    const statusHistory = steps
      .toReversed()
      .map((s) => {
        const enteredAt = at(offset);
        offset += 3 + ((i * 7 + trail.indexOf(s) * 5) % 18);
        return { status: s, enteredAt };
      })
      .reverse()
      .map(({ enteredAt }, j, all) => ({ status: steps[j], enteredAt, exitedAt: all[j + 1]?.enteredAt ?? null }));
    const createdAt = statusHistory[0].enteredAt;
    const creative = client > 4 ? "m5" : "m2";
    const createdBy = ["m1", "m3", "m1", "m4"][i % 4];
    const handoff = statusHistory.find((s) => s.status === "pronto_para_criacao");
    const dueDate = isoDateInSaoPaulo(
      base + (closed ? (i % 8 === 0 ? -1 : 1) - day : late ? -late : 3 + (i % 5)) * 24 * hour,
    );
    const comments: Task["comments"] = [];
    if (handoff)
      comments.push({
        id: id + "-assign",
        author: "Sistema",
        authorMemberId: createdBy,
        kind: "activity",
        fieldKey: "assigneeId",
        oldValue: createdBy,
        newValue: creative,
        createdAt: handoff.enteredAt,
        text: "",
      });
    for (let j = 0; j < (i % 4 === 1 ? 1 + (Math.floor(i / 4) % 6) : 0); j++)
      comments.push({
        id: id + "-msg" + j,
        author: "Equipe",
        authorMemberId: createdBy,
        createdAt,
        text: "Conferir a data da publicação.",
      });
    if (closed && i % 11 === 1)
      comments.push({
        id: id + "-date",
        author: "Sistema",
        authorMemberId: createdBy,
        kind: "activity",
        fieldKey: "dueDate",
        oldValue: isoDateInSaoPaulo(base - (day + (i % 7) - 3) * 24 * hour),
        newValue: dueDate,
        createdAt,
        text: "",
      });
    tasks.push({
      id,
      name:
        ["V", "C", "E"][format] +
        (Math.floor(i / 3) + 1) +
        " · " +
        titles[(i * 2 + client + Math.floor(i / 8)) % titles.length],
      projectId: projects[client].id,
      kind: "conteudo",
      status,
      createdAt,
      createdBy,
      updatedAt: at(day * 24 + age),
      statusHistory,
      assigneeId: handoff ? creative : createdBy,
      dueDate: status === "revisao" && age === 42 ? undefined : dueDate,
      comments,
      images: [],
      formatTagIds: ["f" + (format + 1)],
      channelTagIds: status === "rascunho" && age === 21 ? [] : ["c1"],
      categoryTagIds: [],
      lists: ["criativa"],
      driveLink: status === "para_aprovacao" && age === 26 ? undefined : "/demo",
    });
    if (closed)
      events.push({
        taskId: id,
        action: i % 7 ? "approved" : "changes_requested",
        createdAt: at(day * 24 + age),
        reviewerName: ["Marina Prado", "Pedro Silva", "Lara Reis", "Felipe Cruz"][client % 4],
      });
  }
  const volumes = [6, 8, 7, 4, 3, 6, 9, 7, 5, 3, 4, 7, 6, 4, 2, 5, 8, 6, 5, 2, 1, 4, 7, 5, 3, 4, 6, 5, 2, 3];
  for (let d = 64; d >= 0; d--) {
    const n = volumes[d % 30] - (d >= 30 ? 1 : 0);
    for (let j = 0; j < n; j++) add(d, (d + j) % projects.length, "finalizado", j);
  }
  [
    [103, 62, 26, 7],
    [74, 38, 18],
    [51, 16],
    [29, 21, 15],
    [12, 8],
  ].forEach((ages, p) => ages.forEach((age, i) => add(0, p, i === 1 ? "aprovacao_copy" : "para_aprovacao", age)));
  const stages: TaskStatus[] = ["em_criacao", "rascunho", "ajuste", "revisao", "pronto_para_criacao"];
  for (let i = 0; i < 23; i++) add(0, i % 8, stages[i % 5], i * 3 + 3, i < 7 ? 1 + Math.floor(i / 2) : 0);
  // Algumas tarefas em aberto são de quem usa a prévia: é delas que os avisos falam.
  const mine = tasks.filter((task) => task.status !== "finalizado").slice(-23);
  for (const i of [0, 2, 4, 6, 8, 11, 13, 16]) mine[i].assigneeId = "m4";
  return {
    tasks,
    projects,
    nowIso: at(0),
    clientActivity: { events, links: projects.map((p) => ({ projectId: p.id, lastUsedAt: at(7) })) },
  };
}
