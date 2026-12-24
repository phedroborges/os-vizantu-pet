// Exemplos de Relacionamento. Clientes, conversas e respostas são fictícios, e
// nada daqui fala com o banco ou com o WhatsApp.
import { isOverdue, isoDateInSaoPaulo } from "@/lib/dates";
import type { NotificationTask } from "@/lib/notification-groups";
import { questionsForTemplate } from "@/lib/survey-templates";
import type { Notification, Survey, SurveyAnswer, SurveyQuestion } from "@/lib/types";
import { DEFAULT_AUTOMATION, messageVariables, renderTemplate, type AutomationSettings, type MessageKind, type WaitingItem } from "@/lib/whatsapp/messages";
import type { CommunicationOverview, OverviewClient, OverviewMessage } from "@/lib/whatsapp/overview";
import type { Broadcast } from "@/lib/whatsapp/service";
import { USUARIO } from "../previa/mock";
import { sampleReport } from "./sample";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();

export function sampleNotifications(): { items: Notification[]; tasks: Record<string, NotificationTask> } {
  const { tasks, projects } = sampleReport();
  const items: Notification[] = [];
  const add = (hours: number, read: boolean, item: Omit<Notification, "id" | "recipientMemberId" | "createdAt" | "readAt">) =>
    items.push({ ...item, id: "aviso-" + items.length, recipientMemberId: USUARIO.id, createdAt: ago(hours), readAt: read ? ago(hours - 0.5) : undefined });
  const open = tasks.filter((task) => task.status !== "finalizado");
  const late = open.filter((task) => task.dueDate && isOverdue(task.dueDate, task.status));
  const mine = open.filter((task) => task.assigneeId === USUARIO.id && !late.includes(task));
  const onTime = open.filter((task) => task.assigneeId !== USUARIO.id && !late.includes(task));
  // O servidor grava um aviso de atraso por dia: aqui também, para a tela agrupar.
  for (const task of late.filter((task) => task.assigneeId === USUARIO.id)) {
    const days = Math.floor((Date.now() - Date.parse(task.dueDate!)) / DAY);
    for (let day = 0; day < Math.max(1, days); day++) add(6 + day * 24, day > 2, { type: "task_overdue", taskId: task.id, title: "Tarefa atrasada", body: `${task.name} venceu em ${task.dueDate}`, actionUrl: "/tarefas/" + task.id });
  }
  const mention = (hours: number, read: boolean, task: (typeof tasks)[number], actorMemberId: string, name: string, body: string) =>
    add(hours, read, { type: "mention", actorMemberId, taskId: task.id, title: `${name} mencionou você`, body, actionUrl: "/tarefas/" + task.id });
  const assign = (hours: number, read: boolean, task: (typeof tasks)[number], actorMemberId: string) =>
    add(hours, read, { type: "task_assigned", actorMemberId, taskId: task.id, title: "Nova tarefa atribuída a você", body: `${task.name} · ${projects.find((project) => project.id === task.projectId)?.name}`, actionUrl: "/tarefas/" + task.id });
  mention(0.4, false, onTime.find((task) => task.projectId === "pet-0")!, "m2", "Erika Iorrana", "A capa ficou pronta, consegue ver se a foto do Caramelo está boa?");
  assign(1.5, false, mine[0], "m1");
  mention(3, false, onTime[9], "m1", "Cynthia Almeida", "O cliente pediu para trocar a data. Pode confirmar se dá?");
  add(20, false, { type: "announcement", actorMemberId: "m3", title: "Recesso de fim de ano", body: "Fechamos no dia 24 ao meio-dia e voltamos dia 2. Deixem os agendamentos prontos até amanhã.", actionUrl: "/notificacoes" });
  assign(26, false, mine[1], "m3");
  add(27, true, { type: "finance_closing", title: "Fechamento do mês liberado", body: "Confira os seus lançamentos antes do pagamento.", actionUrl: "/notificacoes" });
  mention(30, true, onTime[4], "m2", "Erika Iorrana", "Subi a segunda versão com a tarja menor.");
  add(52, false, { type: "contract_ending", title: "Contrato termina em 20 dias", body: "Clínica VetVida · Performance anual", actionUrl: "/contratos?contrato=demo-contrato-1-pet_performance_anual" });
  const solved = tasks.findLast((task) => task.status === "finalizado" && task.dueDate)!;
  add(54, true, { type: "task_overdue", taskId: solved.id, title: "Tarefa atrasada", body: `${solved.name} venceu em ${solved.dueDate}`, actionUrl: "/tarefas/" + solved.id });
  assign(76, true, mine[2], "m1");
  mention(100, true, onTime[15], "m3", "Luis Fontes", "Aprovado por aqui, pode seguir.");
  return {
    items: items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    tasks: Object.fromEntries(tasks.map((task) => [task.id, { projectId: task.projectId, overdue: late.includes(task) }])),
  };
}

export const GROUPS = [
  { id: "g-equipe", name: "Vizantu · Equipe" },
  { id: "g-criacao", name: "Vizantu · Criação" },
  { id: "g-gestao", name: "Vizantu · Gestão" },
];

export function sampleSettings(): AutomationSettings {
  return { ...DEFAULT_AUTOMATION, enabled: true, reminders: true, team: { ...DEFAULT_AUTOMATION.team, enabled: true, groupId: GROUPS[0].id, groupName: GROUPS[0].name } };
}

const withoutGroup = new Set(["pet-6"]);
export function sampleClients() {
  return sampleReport().projects.map(({ id, name, avatarUrl, avatarColor }) => ({ id, name, avatarUrl, avatarColor, groupName: withoutGroup.has(id) ? undefined : "Vizantu × " + name }));
}

const PLAN = { planId: "mes", planName: "Plano do mês", planLink: "https://os.vizantu.pet/portal/exemplo?plan=mes" };
const ITEMS: WaitingItem[] = [
  { name: "Primeira consulta do filhote", stage: "creative", format: "Carrossel", caption: "Separe a carteirinha de vacinação e anote suas dúvidas. 🐾", materialLink: "https://drive.google.com/exemplo", ...PLAN },
  { name: "Conheça a equipe", stage: "text", format: "Reels", ...PLAN },
];
const textOf = (kind: MessageKind, clientName: string) =>
  renderTemplate(DEFAULT_AUTOMATION.templates[kind][0], messageVariables({ items: kind === "content" ? ITEMS.slice(0, 1) : ITEMS, link: "https://os.vizantu.pet/portal/exemplo", clientName, deadlineIso: new Date(Date.now() + 3 * DAY).toISOString(), daysLeft: 3, deadlineDays: 7 }));

export function sampleOverview(): CommunicationOverview {
  const clients = sampleClients();
  const state = (index: number, rest: Omit<OverviewClient, "id" | "name" | "groupName">): OverviewClient => ({ id: clients[index].id, name: clients[index].name, groupName: clients[index].groupName, ...rest });
  const deadline = (days: number) => ({ deadlineIso: new Date(Date.now() + days * DAY).toISOString(), daysLeft: days });
  const rows: OverviewClient[] = [
    state(1, { state: "falta_avisar", text: 1, creative: 3, notNotified: 2, lastNotice: { kind: "content", at: ago(50) }, ...deadline(5) }),
    state(3, { state: "falta_avisar", text: 2, creative: 0, notNotified: 2 }),
    state(2, { state: "sem_link", text: 0, creative: 2, notNotified: 2 }),
    state(0, { state: "avisado", text: 1, creative: 3, notNotified: 0, lastNotice: { kind: "reminder", at: ago(4) }, ...deadline(1) }),
    state(4, { state: "avisado", text: 0, creative: 2, notNotified: 0, lastNotice: { kind: "content", at: ago(7) }, ...deadline(6) }),
    state(5, { state: "avisos_desligados", text: 1, creative: 0, notNotified: 1 }),
    state(6, { state: "sem_grupo", text: 0, creative: 1, notNotified: 1 }),
    state(7, { state: "em_dia", text: 0, creative: 0, notNotified: 0, lastNotice: { kind: "content", at: ago(130) } }),
  ];
  const daily = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.now() - (6 - index) * DAY);
    const day = isoDateInSaoPaulo(date);
    const weekend = [0, 6].includes(new Date(day + "T12:00:00Z").getUTCDay());
    return { date: day, sent: weekend ? 0 : [6, 9, 4, 11, 7, 8, 5][index], failed: !weekend && index === 4 ? 1 : 0 };
  });
  const message = (id: number, client: number, kind: string, status: string, hours: number, body?: string, error?: string): OverviewMessage => ({ id: "msg-" + id, projectName: clients[client].name, kind, status, at: ago(hours), body, error });
  const recent = [
    message(1, 1, "content", "pending", -0.2, textOf("content", clients[1].name)),
    message(2, 3, "approval", "pending", -0.3),
    message(3, 0, "reminder", "sent", 4, textOf("reminder", clients[0].name)),
    message(4, 4, "content", "sent", 7, textOf("content", clients[4].name)),
    message(5, 2, "content", "failed", 26, textOf("content", clients[2].name), "O WhatsApp estava desconectado na hora do envio."),
    message(6, 1, "content", "sent", 50, textOf("content", clients[1].name)),
    message(7, 7, "content", "sent", 130, textOf("content", clients[7].name)),
  ];
  const waiting = rows.filter((row) => ["falta_avisar", "sem_link", "avisado"].includes(row.state));
  return {
    totals: {
      sentToday: daily[6].sent,
      sent7d: daily.reduce((sum, day) => sum + day.sent, 0),
      failed7d: daily.reduce((sum, day) => sum + day.failed, 0),
      queued: 2,
      clients: rows.length,
      clientsWithGroup: rows.length - 1,
      clientsWaiting: waiting.length,
      clientsNotNotified: waiting.filter((row) => row.notNotified).length,
      contentsWaiting: waiting.reduce((sum, row) => sum + row.text + row.creative, 0),
    },
    daily,
    clients: rows,
    recent,
  };
}

export function sampleBroadcasts(): Broadcast[] {
  const reach = sampleClients().filter((client) => client.groupName);
  return [
    {
      id: "com-1",
      title: "Recesso de fim de ano",
      variations: [
        "Oi, pessoal! Passando para avisar do nosso recesso: paramos no dia 24 ao meio-dia e voltamos no dia 2.\n\nOs posts desse período já ficam *agendados*. 🐾",
        "Olá! Nosso recesso vai do dia 24, ao meio-dia, até o dia 2.\n\nFiquem tranquilos: os conteúdos desses dias já estão *agendados*.",
      ],
      intervalSeconds: 240,
      status: "done",
      createdAt: ago(49),
      deliveries: reach.map((client, i) => (i === 2 ? { projectId: client.id, status: "failed", scheduledAt: ago(48.8), error: "O WhatsApp estava desconectado na hora do envio." } : { projectId: client.id, status: "sent", scheduledAt: ago(49 - i * 0.08), sentAt: ago(49 - i * 0.08) })),
    },
    {
      id: "com-2",
      title: "Novo horário de atendimento",
      variations: ["Oi! A partir de segunda, nosso atendimento por aqui será das *9h às 18h*, de segunda a sexta."],
      intervalSeconds: 240,
      status: "done",
      createdAt: ago(24 * 12),
      deliveries: reach.slice(0, 5).map((client, i) => ({ projectId: client.id, status: "sent", scheduledAt: ago(24 * 12 - i * 0.08), sentAt: ago(24 * 12 - i * 0.08) })),
    },
  ];
}

const SERVICES = ["Qualidade do material", "Prazos", "Atendimento", "Resultado"];
const GOALS = ["Encher a agenda do banho e tosa", "Vender mais ração", "Trazer clientes novos", "Ficar mais conhecida no bairro"];
/** Notas por item, ordem dos objetivos, tom dos vídeos, clientes novos e campanha. */
const CLOSED: [number[], number[], number, number, string][] = [
  [[5, 5, 5, 4], [0, 2, 1, 3], 4, 32, "Sim"],
  [[5, 4, 5, 4], [2, 0, 3, 1], 5, 28, "Sim"],
  [[4, 4, 3, 3], [0, 1, 2, 3], 2, 15, "Sim"],
  [[5, 5, 5, 5], [2, 0], 5, 40, "Sim"],
  [[3, 4, 4, 2], [0, 2, 3, 1], 4, 12, "Não"],
];
const closedAnswers = (prefix: string, i: number): SurveyAnswer[] => {
  const [scores, order, tone, clients, keep] = CLOSED[i % CLOSED.length];
  return [
    { questionId: prefix + "2", value: Object.fromEntries(SERVICES.map((item, j) => [item, scores[j]])) },
    { questionId: prefix + "ordem", value: order.map((j) => GOALS[j]) },
    { questionId: prefix + "tom", value: tone },
    { questionId: prefix + "vendas", value: clients },
    { questionId: prefix + "segue", value: keep },
  ];
};
const satisfaction = (prefix: string): SurveyQuestion[] => {
  let n = 0;
  return [
    ...questionsForTemplate("satisfaction", () => prefix + n++),
    { id: prefix + "canal", title: "Por onde você prefere falar com a gente?", type: "single_choice", required: true, options: ["WhatsApp", "Ligação", "Reunião por vídeo", "Outro"] },
    { id: prefix + "prazo", title: "Como está o nosso ritmo de publicação?", type: "scale", required: false },
    { id: prefix + "ordem", title: "O que mais importa para a loja nos próximos meses?", type: "ranking", required: true, options: GOALS },
    { id: prefix + "tom", title: "Como os próximos vídeos deveriam ser?", type: "spectrum", required: true, options: ["Informativos", "Divertidos"] },
    { id: prefix + "vendas", title: "Quantos clientes novos chegaram pelas redes este mês?", type: "number", unit: "clientes", required: false },
    { id: prefix + "segue", title: "Você quer continuar com a campanha de adoção?", type: "yes_no", required: true },
  ];
};
const replies = (prefix: string, rows: [string | undefined, number, string, string, string, number][]) =>
  rows.map(([respondentName, nps, reason, better, channel, time], i) => ({
    id: prefix + "r" + i,
    respondentName,
    createdAt: ago((rows.length - i) * 31),
    answers: [nps, reason, better, channel, time].flatMap((value, q): SurveyAnswer[] => (value === "" ? [] : [{ questionId: prefix + [0, 1, 3, "canal", "prazo"][q], value }])).concat(closedAnswers(prefix, i)),
  }));

export function sampleSurveys(): Survey[] {
  const base = { createdAt: ago(24 * 20), updatedAt: ago(24) };
  let n = 0;
  const next = (prefix: string) => () => prefix + n++;
  const care = (id: string, title: string, type: SurveyQuestion["type"], section: string, rest: Partial<SurveyQuestion> = {}): SurveyQuestion => ({ id, title, type, section, required: true, ...rest });
  return [
    {
      ...base,
      id: "satisfacao",
      projectId: "pet-0",
      title: "Como está sendo trabalhar com a gente?",
      description: "São dez perguntas rápidas, quase todas de marcar. Pode ser sincero: é assim que a gente melhora.",
      status: "published",
      token: "casa-caramelo",
      questions: satisfaction("s"),
      responses: replies("s", [
        ["Marina Prado", 10, "Os vídeos têm a nossa cara. Os tutores comentam no balcão.", "Mandar o plano do mês um pouco antes.", "WhatsApp", 4],
        ["Bruno Lima", 9, "Resposta rápida e tudo organizado.", "", "WhatsApp", 5],
        ["Carla Nunes", 7, "Gosto do resultado, mas às vezes demoro a entender o que preciso aprovar.", "Avisar quando falta pouco para o prazo.", "Reunião por vídeo", 4],
        [undefined, 10, "A campanha de adoção lotou a loja.", "", "WhatsApp", 5],
        ["Rafael Dias", 6, "Faltou mostrar mais o banho e tosa.", "Gravar mais na parte da tarde, quando tem movimento.", "Outro: visita na loja", 3],
      ]),
    },
    {
      ...base,
      id: "conhecer",
      projectId: "pet-1",
      title: "Conhecendo a VetVida",
      description: "Com estas respostas a gente monta a apresentação da clínica sem precisar de uma reunião longa.",
      status: "published",
      token: "vetvida",
      questions: [
        care("c1", "Como a clínica começou?", "long_text", "A clínica", { description: "Quem fundou, quando e por quê." }),
        care("c2", "Em que cidade vocês atendem?", "short_text", "A clínica"),
        care("c3", "Quais serviços vocês oferecem hoje?", "multiple_choice", "O atendimento", { options: ["Consulta", "Vacinação", "Cirurgia", "Exames", "Internação", "Banho e tosa"] }),
        care("c4", "Qual serviço vocês querem vender mais?", "long_text", "O atendimento"),
        care("c5", "Quem costuma levar o pet à clínica?", "long_text", "Quem atendemos"),
        care("c7", "Quando vocês querem inaugurar a nova recepção?", "date", "A clínica", { required: false }),
        care("c8", "Quanto pretendem investir em anúncios por mês?", "number", "O atendimento", { unit: "R$" }),
        care("c6", "O que os tutores mais elogiam?", "long_text", "Quem atendemos", { required: false }),
      ],
      responses: [
        {
          id: "cr1",
          respondentName: "Pedro Silva",
          createdAt: ago(70),
          answers: [
            { questionId: "c1", value: "Abrimos em 2015, eu e a Dra. Helena. Na época não havia atendimento veterinário à noite na cidade." },
            { questionId: "c2", value: "Rio Verde" },
            { questionId: "c3", value: ["Consulta", "Vacinação", "Cirurgia", "Exames"] },
            { questionId: "c4", value: "Check-up anual. Quase todo mundo só aparece quando o pet já está doente." },
            { questionId: "c5", value: "Famílias com cachorro de porte pequeno e, cada vez mais, gente com gato." },
            { questionId: "c7", value: `${new Date().getFullYear() + 1}-03-14` },
            { questionId: "c8", value: 3500 },
          ],
        },
      ],
    },
    { ...base, id: "extrator", projectId: "pet-3", title: "Extrator de negócio", description: "", status: "published", token: "pet-do-bairro", questions: questionsForTemplate("business_extraction", next("x")), responses: [] },
    { ...base, id: "marca", projectId: "pet-2", title: "Diagnóstico de marca", description: "", status: "draft", token: "mundo-animal", questions: questionsForTemplate("brand_diagnosis", next("d")), responses: [] },
    {
      ...base,
      id: "semestre",
      projectId: "pet-4",
      title: "Balanço do semestre",
      description: "",
      status: "closed",
      token: "clube-das-patas",
      questions: satisfaction("b"),
      responses: replies("b", [
        ["Lara Reis", 9, "O clube de vantagens cresceu bastante.", "", "WhatsApp", 4],
        ["Igor Matos", 8, "Bom trabalho, prazos certos.", "Mais opções de arte para stories.", "Outro: e-mail", 5],
        ["Sônia Freitas", 10, "Equipe atenciosa.", "", "Ligação", 5],
      ]),
    },
  ];
}
