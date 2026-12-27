// Configurações da prévia: pessoas, base e conexões inventadas. As regras são as
// mesmas do servidor e nada sai do navegador.
import type { People } from "@/components/settings-members";
import type { CurrentUser } from "@/lib/current-user";
import type { Office } from "@/lib/ai/office";
import { todayIso } from "@/lib/dates";
import { parseConnection, parseConnectionPatch, type AiAccess, type AiConnection } from "@/lib/knowledge/connections";
import { buildBrief, KnowledgeInputError, latestApproved, parseDoc, parseLearning, suggestionsFromReviews, type ClientFacts, type Learning, type ReviewEvent } from "@/lib/knowledge/model";
import { clientKnowledge, knowledgeData } from "@/lib/knowledge/view";
import { projetosDoMembro, veTodosOsProjetos } from "@/lib/permissions";
import type { SendRequest } from "@/lib/send-request";
import { USER_ROLES, type KnowledgeDoc, type Member, type ProjectProfile } from "@/lib/types";
import { FORMATOS, MEMBROS } from "../previa/mock";
import { demoHistory, demoProfile, demoProjects, demoTeam } from "./demo-contracts";
import { agendaRequest, googleRequest, metaRequest } from "./demo-files";
import { readDemo, writeDemo } from "./demo-store";
import { demoTasks } from "./demo-tasks";

const KEY = () => "demo-knowledge-2-" + todayIso();
const ago = (days: number, hour = 14) => new Date(Date.parse(`${todayIso()}T${String(hour).padStart(2, "0")}:20:00-03:00`) - days * 86_400_000).toISOString();

type Base = { docs: KnowledgeDoc[]; learnings: Learning[]; connections: AiConnection[]; access: AiAccess[] };

const doc = (id: string, topic: string, title: string, content: string, shared = true): KnowledgeDoc => ({
  id, topic, title, content, shared, area: ["publico", "temas", "objecoes", "datas"].includes(topic) ? "pet" : "vizantu", createdAt: ago(30), updatedAt: ago(4),
});
const DOCS = (): KnowledgeDoc[] => [
  doc("escrita", "escrita", "Como a Vizantu escreve", "Frase curta, do jeito que a gente fala com o cliente no balcão.\n\n### Faz\n- Começa pela situação do tutor, não pelo serviço.\n- Usa **você** e o nome do pet quando tiver.\n- Termina com um convite simples: chamar no WhatsApp.\n\n### Não faz\n- Palavra difícil quando existe uma simples.\n- Três elogios seguidos.\n- Emoji no lugar de informação."),
  doc("reels", "formatos", "Padrão de Reels", "- Os 2 primeiros segundos mostram o pet ou a dúvida do tutor.\n- Uma ideia por vídeo.\n- Legenda na tela o tempo todo, porque muita gente assiste sem som.\n- Fecha com o nome da empresa e o convite."),
  doc("carrossel", "formatos", "Padrão de carrossel", "- Capa com até 7 palavras.\n- Uma informação por tela.\n- A última tela diz o que fazer agora."),
  doc("legenda", "passos", "Como criar uma legenda", "1. Leia o guia do cliente e o que ele busca agora.\n2. Abra com a situação do tutor, em uma frase.\n3. Explique uma ideia só, em até três frases curtas.\n4. Diga o próximo passo: chamar no WhatsApp ou passar na loja.\n5. Releia em voz alta e corte o que ninguém falaria no balcão."),
  doc("roteiro", "passos", "Como criar um roteiro de Reels", "1. Escolha uma dúvida real do tutor.\n2. Escreva a primeira fala, com até 10 palavras.\n3. Divida em 3 a 5 cenas. Para cada uma: o que aparece, o que é dito e o texto na tela.\n4. Feche com o convite e o nome da empresa.\n5. Leia cronometrando: até 40 segundos."),
  doc("montar-carrossel", "passos", "Como montar um carrossel", "1. Escreva a última tela primeiro: o que a pessoa deve fazer.\n2. Liste de 3 a 6 informações, uma por tela.\n3. Faça a capa por último, com até 7 palavras."),
  doc("nunca", "nunca", "O que nunca fazer", "- Prometer cura ou resultado de tratamento.\n- Mostrar animal com dor ou com medo.\n- Usar foto de cliente sem autorização.\n- Inventar depoimento, preço ou número."),
  doc("captacao", "processos", "Dia de gravação", "Roteiro aprovado antes de sair. Conferir bateria, luz e autorização de imagem. O material sobe no mesmo dia.", false),
  doc("tutor", "publico", "Quem é o tutor", "Trata o pet como família e sente culpa quando demora para cuidar. Decide pela confiança em quem vai atender, não só pelo preço. Pergunta muito antes de marcar."),
  doc("temas", "temas", "Temas que puxam conversa", "- Sinais que o pet dá e o tutor não percebe.\n- Bastidor do atendimento, com o nome de quem cuida.\n- Antes e depois do banho, sem pressa no corte.\n- Primeira vez: filhote, primeira consulta, primeiro banho."),
  doc("objecoes", "objecoes", "O que trava a compra", "**“Está caro.”** Mostrar o que está incluído, sem comparar com concorrente.\n\n**“Ele fica nervoso.”** Mostrar como a equipe recebe o pet.\n\n**“Depois eu marco.”** Facilitar: horário pronto e um toque no WhatsApp."),
];

const learning = (id: string, input: Partial<Learning> & Pick<Learning, "area" | "text" | "origin">): Learning => ({ id, status: "valendo", source: "equipe", createdAt: ago(9), decidedAt: ago(8), ...input });
const LEARNINGS = (): Learning[] => [
  learning("l-ia", { area: "cliente", projectId: "pet-0", text: "Chamar a equipe pelo nome nos vídeos. O dono conta que é isso que os tutores comentam no balcão.", origin: "Claude de Cynthia, reunião de alinhamento", status: "pendente", source: "ia", createdBy: "m1", createdAt: ago(0, 9), decidedAt: undefined }),
  learning("l-erika", { area: "pet", text: "Gravar o banho no fim da manhã. A luz da vitrine ajuda e o pet já está mais calmo.", origin: "Erika Iorrana", status: "pendente", createdBy: "m2", createdAt: ago(1), decidedAt: undefined }),
  learning("l-capa", { area: "cliente", projectId: "pet-0", text: "Capa com pouco texto. Eles preferem a foto do pet grande.", origin: "Pediu em 3 conteúdos", source: "aprovacao" }),
  learning("l-sabado", { area: "cliente", projectId: "pet-0", text: "Sempre lembrar que atendem aos sábados.", origin: "Reunião de alinhamento" }),
  learning("l-vet", { area: "cliente", projectId: "pet-1", text: "Chamar de médico-veterinário, nunca só de doutor.", origin: "Phedro Borges" }),
  learning("l-casa", { area: "vizantu", text: "Antes de falar de promoção, mostrar por que o cuidado importa.", origin: "Phedro Borges" }),
];

const CONNECTIONS = (): AiConnection[] => [
  { id: "c-phedro", name: "Claude de Phedro", provider: "claude", memberId: "m4", keyHint: "9xLp", canSuggest: true, canWrite: true, active: true, createdAt: ago(15), lastUsedAt: ago(0, 11) },
  { id: "c-cynthia", name: "Claude de Cynthia", provider: "claude", memberId: "m1", keyHint: "k7Qd", canSuggest: true, canWrite: true, active: true, createdAt: ago(12), lastUsedAt: ago(0, 9) },
];
const ACCESS = (): AiAccess[] => [
  { id: "a4", connectionId: "c-cynthia", action: "sugeriu", detail: "", projectId: "pet-0", createdAt: ago(0, 9) },
  { id: "a3", connectionId: "c-cynthia", action: "leu", detail: "Reels", projectId: "pet-0", createdAt: ago(0, 9) },
  { id: "a2", connectionId: "c-cynthia", action: "buscou", detail: "vacina de filhote", createdAt: ago(1, 16) },
  { id: "a1", connectionId: "c-cynthia", action: "listou", detail: "", createdAt: ago(1, 16) },
];

const EVENTS = (): ReviewEvent[] => {
  const event = (projectId: string, at: number, taskName: string, action: ReviewEvent["action"], comment: string): ReviewEvent => ({ taskId: `${projectId}-${at}`, taskName, projectId, action, comment, createdAt: ago(at) });
  return [
    event("pet-0", 2, "Banho e tosa sem estresse", "changes_requested", "Vídeo muito longo: dá para cortar a parte da recepção?"),
    event("pet-0", 11, "Conheça a equipe", "changes_requested", "Vídeo muito longo, Corrigir a legenda"),
    event("pet-0", 6, "Novidades da loja", "rejected", "Prefiro outro tema: não queremos falar de ração, a loja parou de vender"),
    event("pet-1", 3, "Campanha de vacinação", "changes_requested", "Preço ou condição errada"),
    event("pet-1", 16, "Check-up do seu pet", "changes_requested", "Preço ou condição errada: o valor mudou"),
  ];
};

const base = (): Base => readDemo<Base | null>(KEY(), null) ?? { docs: DOCS(), learnings: LEARNINGS(), connections: CONNECTIONS(), access: ACCESS() };
const save = (patch: Partial<Base>) => writeDemo(KEY(), { ...base(), ...patch });

export function demoPeople(): People {
  const projects = demoProjects();
  const projectAccess: People["projectAccess"] = {};
  for (const project of projects) for (const memberId of demoTeam(project.id)) (projectAccess[memberId] ??= []).push(project.id);
  return readDemo<People | null>("demo-people", null) ?? { members: MEMBROS, projects, projectAccess, listAccess: { m2: ["criativa"], m5: ["criativa"] } };
}
export function demoMe(id: string): CurrentUser {
  const { name, email, role, aiEnabled, active, avatarUrl } = demoPeople().members.find((member) => member.id === id)!;
  return { id, name, email, role, aiEnabled, active, avatarUrl, accessibleProjectIds: veTodosOsProjetos(role) ? "all" : visible(id), accessibleListKinds: "all" };
}
function visible(memberId: string): string[] {
  const { projects, projectAccess, members } = demoPeople();
  const ids = projects.map((project) => project.id);
  if (veTodosOsProjetos(members.find((member) => member.id === memberId)!.role)) return ids;
  return projetosDoMembro(memberId, Object.entries(projectAccess).flatMap(([id, list]) => list.map((projectId) => ({ projectId, memberId: id }))), ids);
}

function facts(projectId: string): ClientFacts | undefined {
  const project = demoProjects().find((item) => item.id === projectId);
  if (!project) return undefined;
  return { project, profile: demoProfile(project), timeline: demoHistory(projectId), approved: latestApproved(demoTasks().filter((task) => task.projectId === projectId), FORMATOS) };
}

/** O que a IA alcança para esta pessoa: só os clientes dela, e só o que está liberado. */
export function demoOffice(userId: string): Office {
  const role = (value: string) => USER_ROLES.find((item) => item.value === value)?.label ?? value;
  const me = demoMe(userId), mine = visible(userId), { docs, learnings } = base();
  return {
    me: { id: me.id, name: me.name, role: role(me.role) },
    people: demoPeople().members.filter((member) => member.active).map((member) => ({ id: member.id, name: member.name, role: role(member.role) })),
    clients: mine.flatMap((id) => facts(id) ?? []),
    tasks: demoTasks().filter((task) => mine.includes(task.projectId)),
    docs: docs.filter((doc) => doc.shared),
    learnings: learnings.filter((item) => !item.projectId || mine.includes(item.projectId)),
    formats: FORMATOS,
    today: todayIso(),
  };
}

/** Responde no lugar do servidor, com os mesmos formatos, para quem está logado na prévia. */
export const settingsRequest = (userId: string): SendRequest => async (url, init) => {
  const method = init?.method || "GET";
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  const { pathname, searchParams } = new URL(url, window.location.origin);
  const [section, id = "", part = ""] = pathname.replace("/api/", "").split("/").map(decodeURIComponent);
  await new Promise((resolve) => window.setTimeout(resolve, 160));
  const ok = (value: unknown, status = 200) => Response.json(value, { status });
  const fail = (error: string, status = 400) => Response.json({ error }, { status });
  const me = demoMe(userId);
  const owner = me.role === "dono";
  const now = new Date().toISOString();
  const people = demoPeople();
  const { docs, learnings, connections, access } = base();
  const savePeople = (patch: Partial<People>) => writeDemo("demo-people", { ...people, ...patch });
  const changeMember = (memberId: string, patch: Partial<Member>) => {
    const members = people.members.map((member) => (member.id === memberId ? { ...member, ...patch, updatedAt: now } : member));
    savePeople({ members });
    return members.find((member) => member.id === memberId);
  };

  try {
    if (section === "me" && id === "password") return body.current === "vizantu-demo" ? ok({ ok: true }) : fail("A senha atual não confere. Na prévia, ela é vizantu-demo.");
    if (section === "me") return ok({ member: changeMember(userId, body) });
    if (section === "members" && method === "POST") {
      if (people.members.some((member) => member.email === body.email.trim().toLowerCase())) return fail("Já existe alguém com esse e-mail.");
      const member: Member = { id: crypto.randomUUID(), name: body.name.trim(), email: body.email.trim().toLowerCase(), role: body.role, aiEnabled: false, active: true, createdAt: now, updatedAt: now };
      savePeople({ members: [...people.members, member] });
      return ok({ member }, 201);
    }
    if (section === "members" && part === "projects") { savePeople({ projectAccess: { ...people.projectAccess, [id]: body.projectIds } }); return ok({ ok: true }); }
    if (section === "members" && part === "lists") { savePeople({ listAccess: { ...people.listAccess, [id]: body.listKinds } }); return ok({ ok: true }); }
    if (section === "members") return ok({ member: changeMember(id, body) });

    const mine = visible(userId);
    const projects = demoProjects().filter((project) => mine.includes(project.id));
    if (section === "knowledge" && !id && method === "GET") {
      const profiles = projects.flatMap((project) => { const profile = demoProfile(project); return profile ? [{ ...profile, projectId: project.id } as ProjectProfile] : []; });
      return ok(knowledgeData({ docs, learnings, events: owner ? EVENTS() : [], projects, profiles, formats: FORMATOS.map((tag) => tag.label), userId, canEdit: owner }));
    }
    if (section === "knowledge" && !id) {
      const created = { ...doc(crypto.randomUUID(), body.topic, "", ""), ...parseDoc(body, true), createdAt: now, updatedAt: now };
      save({ docs: [...docs, created] });
      return ok({ doc: created }, 201);
    }
    if (section === "knowledge" && id === "clients") { const found = facts(part); return found && mine.includes(part) ? ok(clientKnowledge(found, todayIso())) : fail("Cliente não encontrado.", 404); }
    if (section === "knowledge" && id === "brief") {
      const client = facts(searchParams.get("cliente") || "");
      return client ? ok(buildBrief({ client, docs, learnings, format: searchParams.get("formato") || "", today: todayIso() })) : fail("Cliente não encontrado.", 404);
    }
    if (section === "knowledge" && id === "learnings") {
      if (method === "POST") {
        const input = parseLearning(body);
        const created: Learning = { ...input, id: crypto.randomUUID(), origin: input.origin || me.name, status: owner ? "valendo" : "pendente", source: "equipe", createdBy: userId, createdAt: now };
        save({ learnings: [created, ...learnings] });
        return ok({ learning: created }, 201);
      }
      if (method === "DELETE") { save({ learnings: learnings.filter((item) => item.id !== part) }); return ok({ ok: true }); }
      const current = learnings.find((item) => item.id === part) ?? suggestionsFromReviews(EVENTS(), learnings).find((item) => item.id === part);
      if (!current) return fail("Este aprendizado não existe mais.", 404);
      const { text, area, projectId } = parseLearning({ text: current.text, area: current.area, projectId: current.projectId, ...body });
      const next: Learning = { ...current, text, area, projectId, status: body.status, decidedAt: now };
      save({ learnings: [next, ...learnings.filter((item) => item.id !== part)] });
      return ok({ learning: next });
    }
    if (section === "knowledge" && method === "DELETE") { save({ docs: docs.filter((item) => item.id !== id) }); return ok({ ok: true }); }
    if (section === "knowledge") {
      const next = docs.map((item) => (item.id === id ? { ...item, ...parseDoc(body), updatedAt: now } : item));
      save({ docs: next });
      return ok({ doc: next.find((item) => item.id === id) });
    }

    if (section === "google" && id === "agenda" && owner) return agendaRequest(method);
    if (section === "google" && owner) return googleRequest(method, body);
    if (section === "meta" && owner) return metaRequest(method, body);
    if (section === "ai-connections" && method === "GET") return ok({ connections, access });
    if (section === "ai-connections" && method === "POST") {
      const connection: AiConnection = { ...parseConnection(body), id: crypto.randomUUID(), keyHint: "mplo", active: true, createdAt: now };
      save({ connections: [connection, ...connections] });
      return ok({ connection, key: "vz_chave-de-exemplo-nao-abre-nada-so-mostra-o-formato-exemplo" }, 201);
    }
    if (section === "ai-connections" && method === "DELETE") { save({ connections: connections.filter((item) => item.id !== id), access: access.filter((item) => item.connectionId !== id) }); return ok({ ok: true }); }
    if (section === "ai-connections") { save({ connections: connections.map((item) => (item.id === id ? { ...item, ...parseConnectionPatch(body) } : item)) }); return ok({ ok: true }); }
    return fail("Isto fica fora da prévia.", 404);
  } catch (error) {
    if (error instanceof KnowledgeInputError) return fail(error.message);
    throw error;
  }
};
