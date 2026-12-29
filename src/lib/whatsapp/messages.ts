// O que o grupo do cliente recebe e quando.
//
// Só texto e regra, sem banco nem rede: é o que dá para testar de ponta a
// ponta, e o que a tela de Comunicados usa para mostrar a prévia.
//
// Cada tipo de mensagem é um modelo editável, com variações, e o sistema
// preenche as variáveis (entre chaves duplas) na hora de enviar. Toda mensagem
// leva o link do portal, porque o objetivo de cada uma é a pessoa clicar e
// responder ali.

export type WaitingItem = {
  name: string;
  stage: "text" | "creative";
  format?: string;
  /** Data de publicação (AAAA-MM-DD). */
  dueDate?: string;
  /** A legenda e a referência escritas no conteúdo. */
  caption?: string;
  reference?: string;
  /** O link do material (Drive), quando o criativo já existe. */
  materialLink?: string;
  /** O plano do conteúdo, com o nome que o cliente vê no portal ("Plano de
   * Outubro de 2026", "Black Friday"), e o link que abre o portal nele. */
  planId?: string;
  planName?: string;
  planLink?: string;
};

export type MessageKind = "content" | "standalone" | "approval" | "reminder" | "last_day" | "auto_approved";

export const MESSAGE_KINDS: { kind: MessageKind; label: string; when: string }[] = [
  { kind: "content", label: "Conteúdo para aprovar", when: "Quando um conteúdo entra em “Aprovação de texto” ou “Para aprovação” e é o único do aviso. Leva os detalhes dele e o link que abre o portal direto nele." },
  { kind: "standalone", label: "Tarefa avulsa para aprovar", when: "Quando uma tarefa que não faz parte de um plano entra em Para aprovação. Ela não aparece no portal do cliente, então o link da mensagem é o do material, e a resposta vem pelo grupo." },
  { kind: "approval", label: "Vários conteúdos de uma vez", when: "Quando vários conteúdos entram em aprovação perto um do outro: o que entra em até 20 minutos vira uma mensagem só, e o cliente recebe no máximo um aviso por dia." },
  { kind: "reminder", label: "Lembrete", when: "Enquanto houver material sem resposta, no intervalo de dias configurado." },
  { kind: "last_day", label: "Último dia", when: "No dia em que o prazo de aprovação do cliente termina." },
  { kind: "auto_approved", label: "Aprovado por prazo", when: "No dia seguinte ao aviso de último dia, se ninguém respondeu." },
];

export const MESSAGE_VARIABLES: { name: string; meaning: string }[] = [
  { name: "resumo", meaning: "Quanto há para aprovar. Ex.: 4 conteúdos para aprovar o texto" },
  { name: "lista", meaning: "Os conteúdos separados por plano, um por linha quando são menos de 5; acima disso, só as quantidades. Com mais de um plano, cada um leva o próprio link" },
  { name: "link", meaning: "Onde o cliente aprova. Na mensagem de um conteúdo, abre o portal direto nele; com um plano só, abre o portal nesse plano; com vários, abre o portal" },
  { name: "plano", meaning: "Em “Conteúdo para aprovar”: o plano do conteúdo. Ex.: Plano de Outubro de 2026" },
  { name: "link_material", meaning: "Em “Conteúdo para aprovar”: o link do material (Drive), quando o criativo já existe" },
  { name: "prazo", meaning: "A data limite. Ex.: 14/10" },
  { name: "dias_restantes", meaning: "Quanto falta para o prazo. Ex.: 3 dias" },
  { name: "dias_prazo", meaning: "O prazo combinado. Ex.: 7 dias" },
  { name: "cliente", meaning: "O nome do cliente" },
  { name: "aprovados", meaning: "Só em “Aprovado por prazo”. Ex.: 3 conteúdos foram dados como aprovados" },
  { name: "titulo", meaning: "Em “Conteúdo para aprovar”: o título do conteúdo" },
  { name: "formato", meaning: "Em “Conteúdo para aprovar”: Carrossel, Reels…" },
  { name: "etapa", meaning: "Em “Conteúdo para aprovar”: texto ou criativo" },
  { name: "data_publicacao", meaning: "Em “Conteúdo para aprovar”: quando o conteúdo vai ao ar. Ex.: 16/10" },
  { name: "legenda", meaning: "Em “Conteúdo para aprovar”: a legenda escrita no conteúdo" },
  { name: "referencia", meaning: "Em “Conteúdo para aprovar”: os links de referência do conteúdo" },
];

export const DEFAULT_TEMPLATES: Record<MessageKind, string[]> = {
  content: [
    "👁️ *Conteúdo novo para aprovar!*\n\n*{{titulo}}*\n📋 Plano: {{plano}}\n🎬 Formato: {{formato}}\n📅 Publicação: {{data_publicacao}}\n⏳ Prazo para aprovar o {{etapa}}: *{{prazo}}*\n\n📝 Legenda: {{legenda}}\n\n🔗 Referência: {{referencia}}\n\n📂 Material: {{link_material}}\n\nAprove ou peça ajuste por aqui, em menos de 5 minutos:\n{{link}}",
    "👁️ *Vizantu por aqui!* Tem {{etapa}} novo esperando vocês:\n\n*{{titulo}}* ({{formato}})\n📋 {{plano}}\n📅 Vai ao ar em {{data_publicacao}}\n\n📝 Legenda: {{legenda}}\n\n🔗 Referência: {{referencia}}\n\n📂 Material: {{link_material}}\n\nÉ rapidinho: entra no link, lê e aprova ou pede ajuste.\n{{link}}\n\n⏳ Vocês têm até *{{prazo}}* para responder.",
  ],
  standalone: [
    "👁️ *Material novo para aprovar!*\n\n*{{titulo}}*\n🎬 Formato: {{formato}}\n📅 Publicação: {{data_publicacao}}\n\n📝 Legenda: {{legenda}}\n\n🔗 Referência: {{referencia}}\n\nConfira o material no link abaixo e responda aqui no grupo se está aprovado ou o que ajustar:\n{{link}}",
    "👁️ *Vizantu por aqui!* Tem material pronto esperando vocês:\n\n*{{titulo}}* ({{formato}})\n📅 Vai ao ar em {{data_publicacao}}\n\n📝 Legenda: {{legenda}}\n\nÉ só abrir o link e responder aqui no grupo: aprovado ou o que precisa ajustar.\n{{link}}",
  ],
  approval: [
    "👁️ *Vizantu por aqui!*\n\nTem material novo esperando vocês: {{resumo}}.\n\n{{lista}}\n\nAcesse abaixo e resolva isso em menos de 5 minutos:\n{{link}}\n\n📅 Prazo para responder: *{{prazo}}*",
    "👁️ Chegou conteúdo novo para vocês revisarem!\n\n{{lista}}\n\nÉ rapidinho: entra no link, lê e aprova ou pede ajuste.\n{{link}}\n\n📅 Vocês têm até *{{prazo}}* para responder.",
  ],
  reminder: [
    "👁️ Tô passando aqui pra lembrar que vocês têm {{resumo}}:\n\n{{lista}}\n\nAcesse abaixo e resolva isso em menos de 5 minutos:\n{{link}}\n\n⏳ Faltam *{{dias_restantes}}* para o prazo.",
    "👁️ Lembrete da Vizantu: ainda tem material aguardando vocês.\n\n{{lista}}\n\n{{link}}\n\n⏳ O prazo é *{{prazo}}* (faltam {{dias_restantes}}).",
  ],
  last_day: [
    "⚠️ *Hoje é o último dia para aprovar!*\n\nVocês ainda têm {{resumo}}:\n\n{{lista}}\n\nSem resposta até o fim do dia, o material será considerado *aprovado* e segue para produção e publicação.\n\n{{link}}",
  ],
  auto_approved: [
    "👁️ O prazo de {{dias_prazo}} terminou sem resposta, então *{{aprovados}}* e seguimos com a produção.\n\nDá para acompanhar tudo por aqui:\n{{link}}",
  ],
};

/** Os avisos internos, para o grupo do time (ver team-notices.ts). */
export type TeamNoticeSettings = {
  /** Interruptor dos avisos da equipe. Nasce desligado, como os de cliente. */
  enabled: boolean;
  /** O grupo de WhatsApp do time. Sem ele, nada sai. */
  groupId?: string;
  groupName?: string;
  /** Resumo diário das demandas atrasadas, com o responsável de cada uma. */
  overdue: boolean;
  /** Cobrança diária do que está travado por falta de informação, por pessoa. */
  missingInfo: boolean;
  /** Aviso de quem passou a ser o mais rápido na criação. */
  fastest: boolean;
};

export const DEFAULT_TEAM_NOTICES: TeamNoticeSettings = { enabled: false, overdue: true, missingInfo: true, fastest: true };

export function normalizeTeamNotices(stored: Partial<TeamNoticeSettings> | null | undefined): TeamNoticeSettings {
  const groupId = typeof stored?.groupId === "string" ? stored.groupId.trim() : "";
  return {
    enabled: stored?.enabled === true,
    groupId: groupId || undefined,
    groupName: groupId && typeof stored?.groupName === "string" ? stored.groupName.trim() || undefined : undefined,
    overdue: stored?.overdue !== false,
    missingInfo: stored?.missingInfo !== false,
    fastest: stored?.fastest !== false,
  };
}

export type AutomationSettings = {
  /** Parada de emergência: enquanto estiver ligada, NADA sai pelo WhatsApp —
   * nem aviso automático, nem comunicado, nem mensagem de teste. */
  paused: boolean;
  /** Aviso de material para aprovar: sai quando a equipe coloca um conteúdo em
   * aprovação. É o que tira da social media o envio manual. */
  enabled: boolean;
  /** Cobranças: lembrete, último dia e aprovação por prazo. Desligadas, nenhum
   * prazo corre e nada é aprovado sozinho. Nascem desligadas. */
  reminders: boolean;
  /** A partir de que hora (São Paulo) os avisos automáticos podem sair. */
  sendHour: number;
  /** Até que hora eles saem. Depois disso, esperam o dia seguinte. */
  sendUntilHour: number;
  /** Tempo mínimo, em minutos, entre duas mensagens quaisquer. */
  minGapMinutes: number;
  /** De quantos em quantos dias o lembrete se repete. */
  reminderEveryDays: number;
  /** Lembrete e último dia só de segunda a sexta. */
  weekdaysOnly: boolean;
  templates: Record<MessageKind, string[]>;
  team: TeamNoticeSettings;
};

export const DEFAULT_AUTOMATION: AutomationSettings = { paused: false, enabled: false, reminders: false, sendHour: 9, sendUntilHour: 18, minGapMinutes: 4, reminderEveryDays: 2, weekdaysOnly: true, templates: DEFAULT_TEMPLATES, team: DEFAULT_TEAM_NOTICES };

/** Junta o que veio do banco com os padrões: tipo sem modelo válido volta ao
 * texto padrão, para nunca sair mensagem vazia. */
export function normalizeAutomation(stored: Partial<AutomationSettings> | null | undefined): AutomationSettings {
  const templates = { ...DEFAULT_TEMPLATES };
  for (const { kind } of MESSAGE_KINDS) {
    const custom = (stored?.templates?.[kind] ?? []).map((text) => String(text).trim()).filter(Boolean);
    if (custom.length) templates[kind] = custom.slice(0, 5);
  }
  const hour = Math.round(Number(stored?.sendHour));
  const until = Math.round(Number(stored?.sendUntilHour));
  const gap = Math.round(Number(stored?.minGapMinutes));
  const every = Math.round(Number(stored?.reminderEveryDays));
  const sendHour = Number.isFinite(hour) ? Math.min(20, Math.max(6, hour)) : DEFAULT_AUTOMATION.sendHour;
  return {
    paused: stored?.paused === true,
    enabled: stored?.enabled === true,
    reminders: stored?.reminders === true,
    sendHour,
    // A janela tem pelo menos uma hora, para a fila do dia conseguir sair.
    sendUntilHour: Math.min(22, Math.max(sendHour + 1, Number.isFinite(until) ? until : DEFAULT_AUTOMATION.sendUntilHour)),
    minGapMinutes: Number.isFinite(gap) ? Math.min(30, Math.max(1, gap)) : DEFAULT_AUTOMATION.minGapMinutes,
    reminderEveryDays: Number.isFinite(every) ? Math.min(7, Math.max(1, every)) : DEFAULT_AUTOMATION.reminderEveryDays,
    weekdaysOnly: stored?.weekdaysOnly !== false,
    templates,
    team: normalizeTeamNotices(stored?.team),
  };
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function summary(items: WaitingItem[]): string {
  const text = items.filter((item) => item.stage === "text").length;
  const creative = items.length - text;
  if (text && creative) return `${plural(text, "texto", "textos")} e ${plural(creative, "criativo", "criativos")} para aprovar`;
  if (creative) return `${plural(creative, "criativo", "criativos")} para aprovar`;
  return `${plural(text, "conteúdo", "conteúdos")} para aprovar o texto`;
}

// Até quatro conteúdos cabem nomeados na mensagem; a partir de cinco a lista
// vira parede de texto no grupo, então ficam só as quantidades.
const LIST_LIMIT = 5;

function counts(items: WaitingItem[]): string[] {
  const text = items.filter((item) => item.stage === "text").length;
  const creative = items.length - text;
  return [text ? `• *${plural(text, "texto", "textos")}* para revisar` : "", creative ? `• *${plural(creative, "criativo", "criativos")}* para revisar` : ""].filter(Boolean);
}

/** Separa por plano: o cliente tem o plano do mês, o do mês seguinte e os de
 * campanha ao mesmo tempo, e uma lista única não diz de qual cada conteúdo é.
 * Com mais de um plano, cada um leva o link que abre o portal nele, porque o
 * portal abre no plano do mês. O limite de nomes vale para a mensagem toda. */
function list(items: WaitingItem[]): string {
  const named = items.length < LIST_LIMIT;
  const mixed = new Set(items.map((item) => item.stage)).size > 1;
  const groups = new Map<string, WaitingItem[]>();
  for (const item of items) {
    const key = item.planName ? item.planId || item.planName : "";
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  const severalPlans = groups.size > 1;
  return [...groups.values()].map((group) => {
    const lines = named
      ? group.map((item) => `• ${item.format ? `${item.format} - ` : ""}${item.name}${mixed ? ` (${item.stage === "creative" ? "criativo" : "texto"})` : ""}`)
      : counts(group);
    const plan = group[0].planName;
    const planLink = severalPlans ? group[0].planLink : undefined;
    return [plan ? `📋 *${plan}*` : "", ...lines, planLink ? `👉 ${planLink}` : ""].filter(Boolean).join("\n");
  }).join("\n\n");
}

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

export type MessageContext = {
  items: WaitingItem[];
  link: string;
  clientName?: string;
  /** Quando o prazo termina. */
  deadlineIso?: string;
  /** Dias inteiros que faltam para o prazo. */
  daysLeft?: number;
  deadlineDays: number;
  /** Quantos conteúdos foram aprovados por prazo (só em auto_approved). */
  approvedCount?: number;
};

// A legenda inteira de um post pode ter mais de mil caracteres; no grupo vai
// o começo, e o resto está no portal.
const CAPTION_LIMIT = 600;
const shorten = (text: string | undefined, limit: number) => {
  const clean = (text ?? "").trim();
  return clean.length > limit ? `${clean.slice(0, limit).trimEnd()}…` : clean;
};

export function messageVariables(context: MessageContext): Record<string, string> {
  const left = context.daysLeft;
  // Os detalhes são do primeiro conteúdo: só fazem sentido na mensagem de um
  // conteúdo só.
  const item = context.items[0];
  return {
    titulo: item?.name ?? "",
    formato: item?.format ?? "",
    plano: item?.planName ?? "",
    etapa: item ? (item.stage === "creative" ? "criativo" : "texto") : "",
    data_publicacao: item?.dueDate ? dateLabel(`${item.dueDate.slice(0, 10)}T15:00:00.000Z`) : "",
    legenda: shorten(item?.caption, CAPTION_LIMIT),
    referencia: shorten(item?.reference, 300),
    link_material: item?.materialLink?.trim() ?? "",
    resumo: summary(context.items),
    lista: list(context.items),
    link: context.link,
    cliente: context.clientName || "",
    prazo: context.deadlineIso ? dateLabel(context.deadlineIso) : "",
    dias_restantes: left === undefined ? "" : left <= 0 ? "menos de 1 dia" : plural(left, "dia", "dias"),
    dias_prazo: plural(context.deadlineDays, "dia", "dias"),
    aprovados: context.approvedCount === undefined ? "" : context.approvedCount === 1 ? "1 conteúdo foi dado como aprovado" : `${context.approvedCount} conteúdos foram dados como aprovados`,
  };
}

/** Preenche as variáveis do modelo. Variável desconhecida fica como está, para
 * o erro de digitação aparecer na prévia em vez de sumir. A linha cujas
 * variáveis vieram todas vazias some inteira: conteúdo sem referência não
 * manda "Referência:" solto no grupo. */
export function renderTemplate(template: string, variables: Record<string, string>): string {
  const pattern = /\{\{\s*([a-z_]+)\s*\}\}/gi;
  return template.split("\n").flatMap((line) => {
    const known = [...line.matchAll(pattern)].map((match) => match[1].toLowerCase()).filter((name) => name in variables);
    if (known.length && known.every((name) => !variables[name])) return [];
    return [line.replace(pattern, (match, name: string) => name.toLowerCase() in variables ? variables[name.toLowerCase()] : match)];
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** A mensagem pronta. Com mais de uma variação do modelo, sorteia uma. */
export function composeMessage(kind: MessageKind, settings: Pick<AutomationSettings, "templates">, context: MessageContext, random: () => number = Math.random): string {
  const options = settings.templates[kind]?.length ? settings.templates[kind] : DEFAULT_TEMPLATES[kind];
  const template = options[Math.min(options.length - 1, Math.floor(random() * options.length))];
  return renderTemplate(template, messageVariables(context));
}

export type ReminderStep = "reminder" | "last_day" | null;

/** Qual aviso sai hoje, dado há quantos dias inteiros o material mais antigo
 * espera desde o primeiro aviso. No dia do prazo, o de último dia. */
export function reminderStep(daysWaiting: number, deadlineDays: number, everyDays = 2): ReminderStep {
  if (daysWaiting >= deadlineDays) return "last_day";
  return daysWaiting >= everyDays && daysWaiting % everyDays === 0 ? "reminder" : null;
}

/** O prazo de cada conteúdo corre a partir do primeiro aviso que o cliente
 * recebeu depois de ele entrar em aprovação, e não de quando entrou. Sem isso,
 * ligar os avisos de um cliente com material parado há semanas cobraria "hoje
 * é o último dia" na primeira manhã, por um prazo de que ele nunca soube. */
export function startDeadlineClock<T extends { since: number }>(waiting: T[], noticesSentAt: number[]): { notified: T[]; unnotified: T[] } {
  const notices = [...noticesSentAt].sort((a, b) => a - b);
  const notified: T[] = [];
  const unnotified: T[] = [];
  for (const item of waiting) {
    const first = notices.find((sentAt) => sentAt >= item.since);
    if (first === undefined) unnotified.push(item);
    else notified.push({ ...item, since: first });
  }
  return { notified, unnotified };
}

export type SentNotice = { at: number; /** O aviso falou só dos criativos. */ creativeOnly: boolean };

/** O mesmo relógio, respeitando o que cada aviso cobriu: a mensagem direta de
 * um criativo não avisa o cliente dos textos que estão esperando, então não
 * conta como aviso para eles. */
export function startDeadlineClockByStage<T extends { since: number; stage: "text" | "creative" }>(waiting: T[], notices: SentNotice[]): { notified: T[]; unnotified: T[] } {
  const text = startDeadlineClock(waiting.filter((item) => item.stage === "text"), notices.filter((notice) => !notice.creativeOnly).map((notice) => notice.at));
  const creative = startDeadlineClock(waiting.filter((item) => item.stage === "creative"), notices.map((notice) => notice.at));
  return { notified: [...text.notified, ...creative.notified], unnotified: [...text.unnotified, ...creative.unnotified] };
}

/** Lê, da chave de uma mensagem enviada, se ela conta como aviso de aprovação
 * de plano e o que cobriu. Aviso de tarefa avulsa não conta: fala de outra
 * tarefa, fora do portal. */
export function noticeFromKey(dedupeKey: string | null | undefined, sentAt: number): SentNotice | undefined {
  if (dedupeKey?.startsWith("standalone:")) return undefined;
  return { at: sentAt, creativeOnly: Boolean(dedupeKey?.endsWith(":creative")) };
}

/** Sábado e domingo ninguém recebe cobrança; o que cairia no fim de semana
 * sai na segunda. */
export function isBusinessDay(date: Date): boolean {
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "America/Sao_Paulo" }).format(date);
  return weekday !== "Sat" && weekday !== "Sun";
}

const hourInSaoPaulo = (date: Date) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(date));

/** Os avisos automáticos só saem dentro da janela do dia. Fora dela ficam na
 * fila: ninguém recebe cobrança às onze da noite porque o time subiu conteúdo
 * tarde. */
export function insideSendWindow(date: Date, settings: Pick<AutomationSettings, "sendHour" | "sendUntilHour" | "weekdaysOnly">): boolean {
  if (settings.weekdaysOnly && !isBusinessDay(date)) return false;
  const hour = hourInSaoPaulo(date);
  return hour >= settings.sendHour && hour < settings.sendUntilHour;
}

/** Quanto esperar até a próxima mensagem: o mínimo configurado mais uma folga
 * de até 60%. Vários grupos recebendo no mesmo minuto, ou em intervalos
 * exatos, é o padrão de disparo em massa que derruba um número. */
export function nextGapMs(minGapMinutes: number, random: () => number = Math.random): number {
  return Math.round(minGapMinutes * 60_000 * (1 + random() * 0.6));
}

/** Embaralha a ordem: o mesmo cliente não é sempre o primeiro a receber. */
export function shuffled<T>(items: T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

/** Espalha um comunicado pelos grupos: um intervalo entre cada envio, com uma
 * folga aleatória, e as variações do texto em rodízio. Mensagem idêntica em
 * rajada é o padrão que o WhatsApp bloqueia. */
export function planBroadcast<T>(targets: T[], variations: string[], intervalSeconds: number, startMs: number, random: () => number = Math.random): { target: T; body: string; scheduledAt: string }[] {
  const texts = variations.map((text) => text.trim()).filter(Boolean);
  let at = startMs;
  return targets.map((target, index) => {
    if (index > 0) at += Math.round(intervalSeconds * 1000 * (1 + random() * 0.3));
    return { target, body: texts[index % texts.length] ?? "", scheduledAt: new Date(at).toISOString() };
  });
}
