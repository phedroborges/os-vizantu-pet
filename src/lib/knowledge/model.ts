// A base de conhecimento: o que qualquer pessoa ou IA precisa saber antes de
// criar para um cliente da Vizantu.
//
// Três camadas. "Vizantu" e "pet" são documentos escritos por nós. "Cliente"
// ninguém escreve de novo: sai do guia, da linha do tempo e do que já foi
// aprovado. Por cima das três vêm os aprendizados, frases curtas que alguém ou
// uma IA sugere e que só valem depois que o dono aprova.
//
// Tudo aqui é função pura: a tela, a rota, a conexão das IAs e a prévia montam
// o mesmo texto a partir do mesmo lugar.

import { CLIENT_GUIDE_FIELDS, type GuideFieldKey } from "../client-guide";
import { CONTENT_FIELD_RULES, EASY_LANGUAGE_RULE, PLAIN_TEXT_RULE } from "../content-fields";
import { ALL_REASONS } from "../review-reasons";
import { horizonteDe, linhaDoTempoEmTexto, type TimelineItem } from "../timeline/model";
import type { KnowledgeDoc, Project, ProjectProfile, Tag, Task } from "../types";

export type KnowledgeArea = KnowledgeDoc["area"];

export const AREAS: { value: KnowledgeArea; label: string; hint: string }[] = [
  { value: "vizantu", label: "Vizantu", hint: "Como a gente escreve, produz e trabalha." },
  { value: "pet", label: "Nicho pet", hint: "O que vale para qualquer cliente do mercado pet." },
];

/** `brief`: entra sempre que a IA vai criar. O que não entra, ela só lê se perguntar. */
export const TOPICS: { value: string; area: KnowledgeArea; label: string; hint: string; brief: boolean }[] = [
  { value: "escrita", area: "vizantu", label: "Escrita", hint: "Tom, palavras e jeito de falar.", brief: true },
  { value: "formatos", area: "vizantu", label: "Formatos", hint: "O padrão de Reels, carrossel, estático e stories.", brief: true },
  { value: "passos", area: "vizantu", label: "Passo a passo", hint: "Como se cria uma legenda, um roteiro, uma capa.", brief: true },
  { value: "nunca", area: "vizantu", label: "O que nunca fazer", hint: "Vence qualquer outra regra.", brief: true },
  { value: "processos", area: "vizantu", label: "Processos", hint: "Como o trabalho anda aqui dentro. A IA só lê se perguntarem.", brief: false },
  { value: "publico", area: "pet", label: "Quem é o tutor", hint: "O que ele sente, teme e valoriza.", brief: true },
  { value: "temas", area: "pet", label: "Temas e ganchos", hint: "O que costuma funcionar no mercado pet.", brief: true },
  { value: "objecoes", area: "pet", label: "Objeções", hint: "O que trava a compra e como responder.", brief: true },
  { value: "datas", area: "pet", label: "Datas", hint: "O que vale planejar no ano.", brief: true },
];
export const topicOf = (value: string) => TOPICS.find((topic) => topic.value === value) ?? TOPICS.find((topic) => topic.value === "processos")!;

export type LearningArea = KnowledgeArea | "cliente";
export type LearningStatus = "pendente" | "valendo" | "recusado";
export type LearningSource = "equipe" | "ia" | "aprovacao";
export type Learning = {
  id: string;
  area: LearningArea;
  projectId?: string;
  text: string;
  status: LearningStatus;
  source: LearningSource;
  /** De onde veio, em texto: "Reunião de 12/12", "3 pedidos de ajuste". */
  origin: string;
  /** Identifica a sugestão que o sistema montou: decidida uma vez, não volta. */
  sourceKey?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt: string;
  decidedAt?: string;
};

export class KnowledgeInputError extends Error {}
const MAX_LEARNING = 600;

export function parseLearning(body: Record<string, unknown>): Pick<Learning, "area" | "projectId" | "text" | "origin"> {
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  if (text.length < 3) throw new KnowledgeInputError("Escreva o que precisa ser lembrado.");
  if (text.length > MAX_LEARNING) throw new KnowledgeInputError(`Use até ${MAX_LEARNING} letras. Se precisar de mais, vale um documento.`);
  const area = body.area as LearningArea;
  if (area !== "vizantu" && area !== "pet" && area !== "cliente") throw new KnowledgeInputError("Escolha onde isso vale.");
  const projectId = typeof body.projectId === "string" && body.projectId ? body.projectId : undefined;
  if (area === "cliente" && !projectId) throw new KnowledgeInputError("Escolha o cliente.");
  const origin = typeof body.origin === "string" ? body.origin.replace(/\s+/g, " ").trim().slice(0, 160) : "";
  return { area, projectId: area === "cliente" ? projectId : undefined, text, origin };
}

export function parseDoc(body: Record<string, unknown>, creating = false): Partial<Pick<KnowledgeDoc, "title" | "content" | "area" | "topic" | "shared">> {
  const patch: ReturnType<typeof parseDoc> = {};
  if (creating || body.title !== undefined) {
    const title = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim() : "";
    // O prefixo é das pesquisas, que moram na mesma tabela.
    if (!title || title.startsWith("__survey__:")) throw new KnowledgeInputError("Dê um título ao documento.");
    patch.title = title.slice(0, 140);
  }
  if (body.content !== undefined) {
    if (typeof body.content !== "string" || body.content.length > 20_000) throw new KnowledgeInputError("O documento passou de 20 mil letras. Divida em dois assuntos.");
    patch.content = body.content;
  }
  if (creating || body.topic !== undefined) {
    const topic = TOPICS.find((item) => item.value === body.topic);
    if (!topic) throw new KnowledgeInputError("Escolha o assunto do documento.");
    patch.topic = topic.value;
    patch.area = topic.area;
  }
  if (body.shared !== undefined) {
    if (typeof body.shared !== "boolean") throw new KnowledgeInputError("Diga se a equipe pode ler.");
    patch.shared = body.shared;
  }
  return patch;
}

// ---------- O que sai do cliente ----------

// Só o que ajuda a criar. Ficam de fora de propósito: a nossa opinião sobre o
// cliente, a verba, as contas, os gostos pessoais e a rotina dele.
const AI_FIELDS: GuideFieldKey[] = [
  "naoPodeFalar", "pontosDePrecisao", "quemEh", "oQueFaz", "produtoServico", "historiaDele", "desejo", "porQueNosProcurou",
  "estrategia", "comoExecutar", "temasSugeridos", "formatosSugeridos", "referencias", "metas", "regiaoPublico", "chamadaParaAcao",
];
const QUESTIONS = AI_FIELDS.map((key) => CLIENT_GUIDE_FIELDS.find((field) => field.key === key)!);

/** Dado pessoal escrito no meio de um texto não vai para IA de fora. */
export function redact(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[e-mail oculto]")
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, "[CNPJ oculto]")
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{11}\b/g, "[número oculto]")
    .replace(/(?:\+?55[\s-]?)?\(?\b\d{2}\)?[\s-]?9?\d{4}-?\d{4}\b/g, "[telefone oculto]")
    .replace(/\b(senha|password|token|chave de acesso)\b\s*(?:é|:|=)\s*\S+/gi, "$1: [oculta]");
}

export type ApprovedContent = { title: string; format: string; date: string };
export type ClientFacts = {
  project: Pick<Project, "id" | "name" | "client" | "clientCity" | "clientInstagram">;
  profile?: Partial<ProjectProfile> | null;
  timeline: TimelineItem[];
  approved: ApprovedContent[];
};
export type Answer = { key: GuideFieldKey; question: string; text: string };

export function clientAnswers(profile?: Partial<ProjectProfile> | null): { answers: Answer[]; missing: string[]; total: number } {
  const answers: Answer[] = [];
  const missing: string[] = [];
  for (const { key, pergunta } of QUESTIONS) {
    const text = profile?.[key]?.trim();
    if (text) answers.push({ key, question: pergunta, text: redact(text) });
    else missing.push(pergunta);
  }
  return { answers, missing, total: QUESTIONS.length };
}

/** Os últimos aprovados, sem repetir o mesmo tema no mesmo formato. */
export function latestApproved(tasks: Pick<Task, "name" | "status" | "formatTagIds" | "statusHistory" | "updatedAt">[], formats: Pick<Tag, "id" | "label">[]): ApprovedContent[] {
  const label = new Map(formats.map((tag) => [tag.id, tag.label]));
  const done = (status: string) => status === "aprovado" || status === "finalizado";
  const seen = new Set<string>();
  return tasks.filter((task) => done(task.status)).map((task) => ({
    title: task.name.split(" · ").at(-1)!,
    format: task.formatTagIds.map((id) => label.get(id)).filter(Boolean).join(", "),
    date: task.statusHistory?.findLast((entry) => done(entry.status))?.enteredAt ?? task.updatedAt,
  })).sort((a, b) => b.date.localeCompare(a.date))
    .filter((item) => { const key = `${item.title}|${item.format}`; return !seen.has(key) && Boolean(seen.add(key)); })
    .slice(0, 12);
}

const isCurrent = (today: string) => (item: TimelineItem) => horizonteDe(item, today) !== "historico";
/** Só o que vale: o que já passou ou foi trocado confundiria quem cria. */
export const currentTimeline = (items: TimelineItem[], today: string) =>
  redact(linhaDoTempoEmTexto(items.filter(isCurrent(today)), today));
export const currentMoments = (items: TimelineItem[], today: string) =>
  items.filter(isCurrent(today)).map(({ id, kind, title, detail }) => ({ id, kind, title: redact(title), detail: redact(detail ?? "") }));

// ---------- O que a IA recebe ----------

export type BriefSection = { title: string; text: string; from: string };
export type Brief = { title: string; sections: BriefSection[]; missing: string[]; text: string };

export const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const bullets = (items: string[]) => items.map((item) => `- ${item}`).join("\n");
const FORMATS_IN_TITLE = [/\breels?\b/, /\bcarross/, /\bestatic/, /\bstor(y|ies)\b/];
const docText = (doc: KnowledgeDoc) => `**${doc.title}**\n${redact(doc.content.trim())}`;

export function buildBrief({ client, docs, learnings, format = "", today }: { client: ClientFacts; docs: KnowledgeDoc[]; learnings: Learning[]; format?: string; today: string }): Brief {
  const ready = docs.filter((doc) => doc.shared && doc.content.trim());
  const by = (topic: string) => ready.filter((doc) => doc.topic === topic);
  const learned = (area: LearningArea) => learnings.filter((item) => item.status === "valendo" && item.area === area && (area !== "cliente" || item.projectId === client.project.id)).map((item) => redact(item.text));
  const { answers, missing } = clientAnswers(client.profile);
  const answer = (key: GuideFieldKey) => answers.find((item) => item.key === key)?.text;
  // Sem um documento do formato pedido, valem todos: melhor sobrar do que faltar.
  const formats = by("formatos");
  const sameFormat = format ? formats.filter((doc) => fold(doc.title).includes(fold(format).replace(/s$/, ""))) : [];

  const sections: BriefSection[] = [];
  const add = (title: string, from: string, parts: (string | false | undefined)[]) => {
    const text = parts.filter(Boolean).join("\n\n");
    if (text) sections.push({ title, text, from });
  };
  const forbidden = answer("naoPodeFalar"), picky = answer("pontosDePrecisao");
  add("Regras que vencem todas as outras", "Vizantu e cliente", [
    forbidden && `**${client.project.name}: o que não pode falar nem mostrar**\n${forbidden}`,
    picky && `**No que o cliente repara**\n${picky}`,
    ...by("nunca").map(docText),
  ]);
  const place = [client.project.clientCity, client.project.clientInstagram].filter(Boolean).join(", ");
  add(`Cliente: ${client.project.name}`, "Guia do cliente", [
    place,
    ...answers.filter((item) => item.key !== "naoPodeFalar" && item.key !== "pontosDePrecisao").map((item) => `**${item.question}**\n${item.text}`),
  ]);
  add("O que ele busca agora", "Linha do tempo", [currentTimeline(client.timeline, today)]);
  add("O que já aprendemos com este cliente", "Aprendizados", [bullets(learned("cliente"))]);
  add("Como a Vizantu escreve", "Vizantu", [...by("escrita").map(docText), bullets(learned("vizantu"))]);
  add(format && sameFormat.length ? `Padrão de ${format}` : "Padrão dos formatos", "Vizantu", (sameFormat.length ? sameFormat : formats).map(docText));
  add("Como preencher cada campo", "Vizantu", [bullets([...CONTENT_FIELD_RULES.map((item) => `${item.field}: ${item.rule}`), EASY_LANGUAGE_RULE, PLAIN_TEXT_RULE])]);
  // O passo a passo de outro formato só atrapalha. O que não cita formato vale sempre.
  const steps = by("passos").filter((doc) => {
    const named = FORMATS_IN_TITLE.filter((word) => word.test(fold(doc.title)));
    return !format || !named.length || named.some((word) => word.test(fold(format)));
  });
  add("Passo a passo da Vizantu", "Vizantu", steps.map(docText));
  add("Mercado pet", "Nicho pet", [...["publico", "temas", "objecoes", "datas"].flatMap(by).map(docText), bullets(learned("pet"))]);
  add("Últimos conteúdos aprovados, para não repetir", "Planos", [bullets(client.approved.map((item) => `${item.title}${item.format ? ` (${item.format})` : ""}`))]);

  const title = `${client.project.name}${format ? `, ${format}` : ""}`;
  const text = [
    `# Base da Vizantu para criar: ${title}`,
    "Leia tudo antes de escrever. Quando duas informações brigarem, vale a que aparece primeiro. Não invente fato, preço, resultado nem depoimento.",
    ...sections.map((section) => `## ${section.title}\n\n${section.text}`),
    missing.length ? `## O que ainda não sabemos\n\nPergunte antes de supor:\n${bullets(missing)}` : "",
  ].filter(Boolean).join("\n\n");
  return { title, sections, missing, text };
}

/** Procura em tudo o que a IA pode ler. Ganha o trecho com mais palavras da busca. */
export function searchBase(query: string, { docs, learnings, clients }: { docs: KnowledgeDoc[]; learnings: Learning[]; clients: ClientFacts[] }): { title: string; text: string }[] {
  const words = [...new Set(fold(query).split(/[^a-z0-9]+/).filter((word) => word.length > 2))];
  if (!words.length) return [];
  const names = new Map(clients.map((client) => [client.project.id, client.project.name]));
  const passages = [
    ...docs.filter((doc) => doc.shared).flatMap((doc) => doc.content.split(/\n\s*\n/).map((part) => ({ title: doc.title, text: redact(part.trim()) }))),
    ...clients.flatMap((client) => clientAnswers(client.profile).answers.map((item) => ({ title: `${client.project.name}: ${item.question}`, text: item.text }))),
    ...learnings.filter((item) => item.status === "valendo").map((item) => ({ title: item.projectId ? `Aprendizado: ${names.get(item.projectId) ?? "cliente"}` : "Aprendizado", text: redact(item.text) })),
  ].filter((item) => item.text);
  return passages
    .map((item) => ({ item, hits: words.filter((word) => fold(`${item.title} ${item.text}`).includes(word)).length }))
    .filter(({ hits }) => hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 8)
    .map(({ item }) => item);
}

// ---------- O que o sistema percebe sozinho ----------

export type ReviewEvent = { taskId: string; taskName: string; projectId: string; action: "changes_requested" | "rejected"; comment: string; createdAt: string };

// Só os motivos que viram uma regra clara. "Mudar o texto" não ensina nada.
const REASON_RULES: Record<string, string> = {
  "Vídeo muito longo": "Fazer vídeos mais curtos.",
  "Informação errada": "Confirmar as informações com o cliente antes de mandar para aprovação.",
  "Preço ou condição errada": "Confirmar preço e condição com o cliente antes de escrever.",
  "Data errada": "Conferir as datas antes de mandar para aprovação.",
  "Não parece a nossa marca": "Seguir mais de perto o jeito da marca, no texto e na arte.",
  "Cores ou logo": "Conferir as cores e o logo da marca antes de mandar a arte.",
  "Corrigir o texto da arte": "Revisar o texto da arte antes de mandar.",
  "Corrigir a legenda": "Revisar a legenda do vídeo antes de mandar.",
  "Música ou áudio": "Combinar com o cliente o estilo de música dos vídeos.",
};

/** O cliente marca motivos prontos e escreve depois dos dois-pontos. */
function splitComment(comment: string): { reasons: string[]; words: string } {
  const [head, ...rest] = comment.split(": ");
  const reasons = head.split(", ");
  return reasons.every((reason) => ALL_REASONS.has(reason.trim())) ? { reasons, words: rest.join(": ").trim() } : { reasons: [], words: comment.trim() };
}

/** Sugestões tiradas das respostas do cliente: o motivo que se repete em
 * conteúdos diferentes e o que ele escreveu ao reprovar. Um ajuste isolado não
 * vira regra. O que já foi decidido não volta. */
export function suggestionsFromReviews(events: ReviewEvent[], decided: Learning[]): Learning[] {
  const done = new Set(decided.map((item) => item.sourceKey).filter(Boolean));
  const out: Learning[] = [];
  const repeated = new Map<string, ReviewEvent[]>();
  const add = (sourceKey: string, event: ReviewEvent, text: string, origin: string) => {
    if (!done.has(sourceKey)) out.push({ id: sourceKey, sourceKey, area: "cliente", projectId: event.projectId, text: text.slice(0, MAX_LEARNING), status: "pendente", source: "aprovacao", origin, createdAt: event.createdAt });
  };
  for (const event of [...events].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const { reasons, words } = splitComment(event.comment);
    for (const reason of reasons.filter((item) => item in REASON_RULES)) {
      const key = `motivo:${event.projectId}:${fold(reason).replace(/\W+/g, "-")}`;
      const group = repeated.get(key) ?? [];
      if (!group.some((item) => item.taskId === event.taskId)) repeated.set(key, [...group, event]);
      if (group.length === 1 && group[0].taskId !== event.taskId) add(key, group[0], REASON_RULES[reason], "");
    }
    if (event.action === "rejected" && words.length > 11) add(`reprovado:${event.taskId}:${event.createdAt}`, event, words[0].toUpperCase() + words.slice(1), `Reprovou ${event.taskName}`);
  }
  for (const item of out) {
    const group = repeated.get(item.id);
    if (group) item.origin = `Pediu em ${group.length} conteúdos: ${group.slice(0, 3).map((event) => event.taskName.split(" · ")[0]).join(", ")}`;
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
