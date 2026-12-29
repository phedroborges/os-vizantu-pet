// Onde a IA procura. O sistema lê a pergunta e abre só o que ela precisa, sem
// gastar nada: achar o cliente pelo nome ou contar tarefa atrasada não precisa
// de IA. O que ficar de fora, ela pede (ver "ABRIR" em skill.ts).

import { formatDueDate, isOverdue, isoDateInSaoPaulo } from "../dates";
import { buildBrief, clientAnswers, currentTimeline, fold, redact, searchBase, TOPICS, type ClientFacts, type Learning } from "../knowledge/model";
import { CLOSED_TASK_STATUSES, isDiscarded, TASK_STATUSES, type KnowledgeDoc, type Tag, type Task } from "../types";
import type { ChatMessage, Opened } from "./chat";

/** Tudo o que esta pessoa pode ver. Quem monta já tirou os clientes que não são dela. */
export type Office = {
  me: { id: string; name: string; role: string };
  people: { id: string; name: string; role: string }[];
  clients: ClientFacts[];
  tasks: Task[];
  docs: KnowledgeDoc[];
  learnings: Learning[];
  formats: Pick<Tag, "id" | "label">[];
  today: string;
};
export type Piece = Opened & { key: string; text: string };

const words = (text: string) => fold(text).split(/[^a-z0-9]+/).filter(Boolean);
const has = (text: string, pattern: RegExp) => pattern.test(fold(text));
/** Quem dita ou escreve de ouvido não acerta a grafia: Cíntia é Cynthia, Vila é Villa. */
const sound = (text: string) => words(text).map((word) => word.replace(/ph/g, "f").replace(/th/g, "t").replace(/y/g, "i").replace(/k/g, "c").replace(/w/g, "v").replace(/z$/, "s").replace(/(.)\1/g, "$1"));
const findPerson = (text: string, people: Office["people"]) => { const said = sound(text); return people.find((item) => said.includes(sound(item.name)[0])); };

// ---------- De quem se fala ----------

// Palavra comum no nome de um cliente não identifica ninguém: "casa" ou "animal"
// aparecem em qualquer conversa sobre pet.
const COMMON = new Set("pet pets petshop shop casa clinica clube hospital hotel banho tosa consultorio veterinaria veterinario vet animal animais bicho bichos mundo bairro villa vila patas pata amigo amigos feliz loja centro espaco cao caes gato gatos dog cat dos das del the".split(" "));

export function findClients(text: string, clients: ClientFacts[]): string[] {
  const heard = sound(text), said = ` ${heard.join(" ")} `, joined = heard.join("");
  const spelled = clients.map((client) => ({ id: client.project.id, words: sound(client.project.name) }));
  const times = new Map<string, number>();
  for (const { words: list } of spelled) for (const word of new Set(list)) times.set(word, (times.get(word) ?? 0) + 1);
  const full = spelled.filter((client) => client.words.length && said.includes(` ${client.words.join(" ")} `)).map((client) => client.id);
  const partial = spelled.filter((client) => !full.includes(client.id) && client.words.some((word) => word.length > 2 && !COMMON.has(word) && times.get(word) === 1 && (said.includes(` ${word} `) || (word.length > 6 && joined.includes(word))))).map((client) => client.id);
  return [...full, ...partial].slice(0, 3);
}

function findFormat(text: string, formats: Office["formats"]): string {
  const said = words(text);
  return formats.find(({ label }) => { const stem = fold(label).replace(/(s|eis)$/, ""); return said.some((word) => word.startsWith(stem)); })?.label ?? "";
}

// ---------- O que se quer ----------

const MAKE = /\b(cri[ae]r?|crie|escrev\w*|mont[ae]r?|ger[ae]r?|faz|faca|fazer|bol[ae]r?|sugir\w*|sugest\w*|ideias?|me da|preciso de)\b/;
const THING = /\b(legendas?|roteiros?|reels?|carross\w*|stor(y|ies)|estatic\w*|posts?|capas?|ganchos?|conteudos?|anuncios?|copy|textos?|videos?|chamadas?)\b/;
const FIX = /\b(encurt\w*|resum\w*|refa[cz]\w*|reescrev\w*|ajust[ae]\w*|troc[ae]\w*|mud[ae]\w*|tir[ae]\w*|corrig\w*|melhor[ae]\w*|mais (curt|leve|diret|simples|engracad|long)\w*|menos|outra (versao|opcao)|de novo)\b/;
const WORK = /\b(tarefas?|atras\w*|venc\w*|prazos?|pendent\w*|pendencias?|aprovac\w*|aprovou|aprovad\w*|respondeu|respond\w*|esperando|aguardando|fila|entreg\w*|producao|bloquead\w*|trav\w*|em criacao|revisao|para hoje|esta semana|andamento|ocupad\w*|sobrecarreg\w*)\b/;
const HOW = /\b(como (a gente|se|eu|que|nos)|processos?|passo a passo|onde (fica|vejo|eu|esta|encontro)|qual (e )?(o|a) (padrao|regra)|regras?|padrao)\b/;
const PEOPLE = /\b(equipe|quem (e|sao|cuida|trabalha|faz)|cargos?|time)\b/;
const HIS = /\b(dele|dela|desse cliente|deste cliente|do cliente|nele|para ele|para ela)\b/;

export type Route = { clientIds: string[]; keys: string[] };

/** Decide o que abrir. `before`: de quem se falava até aqui. */
export function route(question: string, office: Office, before: string[] = []): Route {
  const named = findClients(question, office.clients);
  const known = before.filter((id) => office.clients.some((client) => client.project.id === id));
  const thing = has(question, THING), work = has(question, WORK), fix = has(question, FIX);
  const how = has(question, HOW) && !named.length;
  const make = has(question, MAKE) && thing;
  const person = findPerson(question, office.people);
  const keys: string[] = [];

  if (work && !make) {
    const clientIds = named.length ? named : has(question, HIS) ? known : [];
    return { clientIds, keys: clientIds.length ? clientIds.map((id) => `tarefas=${id}`) : ["tarefas"] };
  }
  if (how) return { clientIds: [], keys: [`base=${question}`] };
  if (has(question, PEOPLE) && !named.length && !make) return { clientIds: [], keys: ["equipe"] };
  if (person && !named.length && !make && !fix) return { clientIds: [], keys: ["tarefas"] };

  const clientIds = named.length ? named : known;
  const format = findFormat(question, office.formats);
  // "Encurta", "outra versão": a resposta anterior já está na conversa. Bastam as regras.
  if (fix && !named.length && !make) return { clientIds, keys: clientIds.map((id) => `regras=${id}`) };
  if (make || (thing && clientIds.length)) {
    if (!clientIds.length) keys.push(`geral${format ? `=${format}` : ""}`);
    else keys.push(...clientIds.map((id) => `criar=${id}${format ? `,${format}` : ""}`));
  } else keys.push(...named.map((id) => `cliente=${id}`));
  return { clientIds, keys };
}

// ---------- Abrir ----------

const bullets = (items: string[]) => items.map((item) => `- ${item}`).join("\n");
const statusLabel = new Map(TASK_STATUSES.map((status) => [status.value, status.label]));
const WAITING = ["aprovacao_copy", "para_aprovacao"];

function tasksPiece(office: Office, question: string, clientId?: string): Piece {
  const client = office.clients.find((item) => item.project.id === clientId);
  const names = new Map(office.clients.map((item) => [item.project.id, item.project.name]));
  const people = new Map(office.people.map((item) => [item.id, item.name]));
  const who = has(question, /\b(minhas?|meus?|eu tenho|comigo|para mim|pra mim)\b/) ? office.me : findPerson(question, office.people);
  const mine = office.tasks.filter((task) => (!clientId || task.projectId === clientId) && (!who || task.assigneeId === who.id));
  const open = mine.filter((task) => !CLOSED_TASK_STATUSES.includes(task.status) && task.status !== "aprovado");
  const late = open.filter((task) => isOverdue(task.dueDate, task.status));
  const waiting = open.filter((task) => WAITING.includes(task.status));
  const done = mine.filter((task) => task.status === "finalizado" && (task.statusHistory?.findLast((entry) => entry.status === "finalizado")?.enteredAt ?? task.updatedAt).slice(0, 7) === office.today.slice(0, 7));
  const week = isoDateInSaoPaulo(Date.parse(`${office.today}T12:00:00-03:00`) + 7 * 86_400_000);
  const pick: [RegExp, string, Task[]][] = [
    [/\b(atras\w*|venc\w*)\b/, "Atrasadas", late],
    [/\b(aprovac\w*|aprovou|aprovad\w*|respond\w*|esperando|aguardando)\b/, "Com o cliente, esperando resposta", waiting],
    [/\b(hoje)\b/, "Para hoje", open.filter((task) => task.dueDate === office.today)],
    [/\b(semana)\b/, "Próximos 7 dias", open.filter((task) => task.dueDate && task.dueDate >= office.today && task.dueDate <= week)],
    [/\b(bloquead\w*|trav\w*)\b/, "Com problema, descartadas", mine.filter(isDiscarded)],
  ];
  const chosen = pick.filter(([pattern]) => has(question, pattern));
  const lists = chosen.length ? chosen.map(([, title, list]) => ({ title, list })) : [{ title: "Abertas, por prazo", list: open }];
  const line = (task: Task) => [task.name, clientId ? "" : names.get(task.projectId), statusLabel.get(task.status), task.assigneeId ? people.get(task.assigneeId) : "sem responsável", task.dueDate ? `prazo ${formatDueDate(task.dueDate)}` : "sem prazo"].filter(Boolean).join(" | ");
  const limit = 25;
  const perPerson = [...Map.groupBy(open, (task) => (task.assigneeId && people.get(task.assigneeId)) || "sem responsável")].map(([name, list]) => `${name} ${list.length}`).join(", ");
  const title = ["Tarefas", client?.project.name, who?.name].filter(Boolean).join(", ");
  return {
    key: clientId ? `tarefas=${clientId}` : "tarefas",
    label: client ? `Tarefas de ${client.project.name}` : who ? `Tarefas de ${who.name.split(" ")[0]}` : "Tarefas",
    href: "/tarefas",
    text: [
      `## ${title}`,
      `Abertas: ${open.length}. Atrasadas: ${late.length}. Com o cliente: ${waiting.length}. Finalizadas neste mês: ${done.length}.`,
      !who && open.length ? `Abertas por pessoa: ${perPerson}.` : "",
      ...lists.map(({ title: name, list }) => `### ${name} (${list.length})\n${list.length ? bullets([...list].sort((a, b) => (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9")).slice(0, limit).map(line)) : "Nenhuma."}${list.length > limit ? `\nE mais ${list.length - limit}. A lista completa está em Tarefas.` : ""}`),
    ].filter(Boolean).join("\n"),
  };
}

function clientPiece(office: Office, client: ClientFacts): Piece {
  const { answers, missing } = clientAnswers(client.profile);
  const learned = office.learnings.filter((item) => item.status === "valendo" && item.projectId === client.project.id).map((item) => redact(item.text));
  return {
    key: `cliente=${client.project.id}`, label: client.project.name, href: `/projetos/${client.project.id}`,
    text: [
      `## ${client.project.name}`,
      ...answers.map((item) => `**${item.question}** ${item.text}`),
      currentTimeline(client.timeline, office.today),
      learned.length ? `Aprendizados:\n${bullets(learned)}` : "",
      client.approved.length ? `Últimos aprovados: ${client.approved.map((item) => item.title).join("; ")}` : "",
      missing.length ? `Ainda não sabemos: ${missing.join(" ")}` : "",
    ].filter(Boolean).join("\n"),
  };
}

function briefPiece(office: Office, client: ClientFacts, format: string, only?: RegExp): Piece {
  const brief = buildBrief({ client, docs: office.docs, learnings: office.learnings, format, today: office.today });
  const { id, name } = client.project;
  if (!only) return { key: `criar=${id}${format ? `,${format}` : ""}`, label: format ? `${name}, ${format}` : name, href: `/projetos/${id}`, text: brief.text };
  return { key: `regras=${id}`, label: `Regras de ${name}`, href: `/projetos/${id}`, text: brief.sections.filter((section) => only.test(section.title)).map((section) => `## ${section.title}\n${section.text}`).join("\n\n") };
}

function generalPiece(office: Office, format: string): Piece {
  const ready = office.docs.filter((doc) => doc.shared && doc.content.trim());
  const text = TOPICS.filter((topic) => topic.brief).flatMap((topic) => {
    const list = ready.filter((doc) => doc.topic === topic.value);
    const same = topic.value === "formatos" || topic.value === "passos" ? list.filter((doc) => format && fold(doc.title).includes(fold(format).replace(/s$/, ""))) : [];
    return (same.length ? same : list).map((doc) => `## ${doc.title}\n${redact(doc.content.trim())}`);
  }).join("\n\n");
  return { key: `geral${format ? `=${format}` : ""}`, label: "Base da Vizantu", href: "/configuracoes?aba=conhecimento", text };
}

const FILLER = new Set("como para que uma uns umas com por gente nos sistema onde fica vejo faz fazer cria criar qual quais esta esse essa isso nosso nossa padrao regra regras processo processos passo".split(" "));
function basePiece(office: Office, query: string): Piece | undefined {
  const useful = words(query).filter((word) => word.length > 2 && !FILLER.has(word));
  const asked = new Set(useful.map((word) => word.replace(/s$/, "")));
  // Um documento com o assunto no título responde melhor inteiro do que em pedaços.
  const docs = office.docs.filter((doc) => doc.shared && doc.content.trim());
  const whole = docs.filter((doc) => words(doc.title).some((word) => word.length > 3 && !FILLER.has(word) && asked.has(word.replace(/s$/, "")))).slice(0, 2);
  const found = whole.length ? whole.map((doc) => ({ title: doc.title, text: redact(doc.content.trim()) })) : searchBase(useful.join(" "), { docs, learnings: office.learnings.filter((item) => !item.projectId), clients: [] }).slice(0, 3);
  if (!found.length) return undefined;
  return { key: `base=${query}`, label: found.length === 1 ? found[0].title : "Base da Vizantu", href: "/configuracoes?aba=conhecimento", text: found.map((item) => `## ${item.title}\n${item.text}`).join("\n\n") };
}

/** Abre um pedido, da rota ou da própria IA. O que não existe, ou não é desta pessoa, não abre. */
export function open(key: string, office: Office, question = ""): Piece | undefined {
  const [name, ...rest] = key.trim().split("=");
  const value = rest.join("=").trim();
  const [id, format = ""] = value.split(",").map((part) => part.trim());
  const client = office.clients.find((item) => item.project.id === id) ?? office.clients.find((item) => id && findClients(id, office.clients)[0] === item.project.id);
  switch (fold(name)) {
    case "cliente": return client && clientPiece(office, client);
    case "criar": return client && briefPiece(office, client, findFormat(format, office.formats));
    case "regras": return client && briefPiece(office, client, "", /^(Regras|Como a Vizantu|O que já aprendemos)/);
    case "tarefas": return value && !client ? undefined : tasksPiece(office, question, client?.project.id);
    case "geral": return generalPiece(office, value);
    case "base": return basePiece(office, value);
    case "equipe": return { key: "equipe", label: "Equipe", href: "/configuracoes?aba=membros", text: `## Equipe\n${bullets(office.people.map((item) => `${item.name}, ${item.role}`))}` };
    default: return undefined;
  }
}

/** Vai em toda pergunta: o mínimo para ela saber onde está e o que pode pedir. */
export function lobby(office: Office): string {
  const day = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).format(new Date(`${office.today}T12:00:00-03:00`));
  return `Falando com ${office.me.name} (${office.me.role}). Hoje é ${day}.\nClientes (ID: nome): ${office.clients.map((client) => `${client.project.id}: ${client.project.name}`).join("; ")}.`;
}

// ---------- O que volta da conversa ----------

const cut = (text: string, size: number) => (text.length > size ? `${text.slice(0, size)}…` : text);
const REMEMBER = /\b(lembra\w*|aquel[ea]s?|daquel[ea]s?|ontem|semana passada|mes passado|anterior\w*|a gente (fez|falou|criou|tinha)|voce (fez|criou|escreveu|falou)|ja (fizemos|criamos|falamos))\b/;

/** O chat é infinito; o que vai para a IA, não. Vão as últimas mensagens do mesmo
 * assunto e, se a pessoa citar algo antigo, o trecho que combina com o que ela disse. */
export function recent(messages: ChatMessage[], clientIds: string[]): { turns: ChatMessage[]; old: ChatMessage[] } {
  const question = messages.at(-1)!;
  const others = messages.slice(0, -1);
  // Texto de outro cliente não volta: gasta à toa e pode se misturar.
  const same = others.filter((message) => !clientIds.length || !message.clientIds.length || message.clientIds.some((id) => clientIds.includes(id)));
  const turns: ChatMessage[] = [];
  let room = 6_000;
  for (const message of same.slice(-8).reverse()) {
    const text = cut(message.text, turns.length < 2 ? 4_000 : 500);
    if (turns.length && text.length > room) break;
    room -= text.length;
    turns.unshift({ ...message, text });
  }
  if (turns[0]?.role === "assistant" && turns.length > 1) turns.shift();
  let old: ChatMessage[] = [];
  if (has(question.text, REMEMBER)) {
    const wanted = new Set(words(question.text).filter((word) => word.length > 3 && !REMEMBER.test(word)));
    const sent = new Set(turns.map((message) => message.id));
    old = same.filter((message) => message.role === "assistant" && !sent.has(message.id))
      .map((message) => ({ message, hits: new Set(words(message.text).filter((word) => wanted.has(word))).size + (message.clientIds.some((id) => clientIds.includes(id)) ? 1 : 0) }))
      .filter(({ hits }) => hits > 0).sort((a, b) => b.hits - a.hits || b.message.at.localeCompare(a.message.at)).slice(0, 2)
      .map(({ message }) => ({ ...message, text: cut(message.text, 1_500) }));
  }
  return { turns: [...turns, question], old };
}

/** Por onde começar, tirado do que está acontecendo agora. */
export function openings(office: Office): string[] {
  const active = office.tasks.filter((task) => !CLOSED_TASK_STATUSES.includes(task.status));
  const late = active.filter((task) => isOverdue(task.dueDate, task.status)).length;
  const waiting = [...Map.groupBy(active.filter((task) => WAITING.includes(task.status)), (task) => task.projectId)].sort((a, b) => b[1].length - a[1].length)[0];
  const name = (id: string) => office.clients.find((client) => client.project.id === id)?.project.name;
  const first = office.clients[0]?.project.name;
  return [
    late ? (late === 1 ? "Qual tarefa está atrasada?" : `Quais são as ${late} tarefas atrasadas?`) : "",
    waiting && name(waiting[0]) ? `O que ${name(waiting[0])} ainda não respondeu?` : "",
    first ? `Cria um roteiro de Reels para ${first}` : "",
    "Como a gente cria uma legenda?",
  ].filter(Boolean);
}
