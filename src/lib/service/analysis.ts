// Lê as conversas de WhatsApp de um cliente e mede o atendimento da equipe dele.
// Função pura: recebe as mensagens, devolve os números. Quem busca as mensagens
// (Tintim) fica de fora, para a conta poder ser testada sozinha.

export type ServiceMessage = { text: string; fromMe: boolean; at: string };
/** "bio" é o link do perfil do Instagram: o Tintim marca como Meta, mas não há anúncio nele. */
export type ServiceSource = "meta" | "google" | "bio" | "unknown" | "untracked";
/** `bought`: o Tintim já marcou este contato como compra. */
export type ServiceConversation = { id: string; source: ServiceSource; bought?: boolean; messages: ServiceMessage[] };

/** Abre e fecha, em minutos desde a meia-noite, por dia da semana (0 = domingo) ou por data ("2026-12-25": null é fechado). */
export type OpeningHours = Partial<Record<number | string, [open: number, close: number] | null>>;

export type Attendance = {
  conversationId: string;
  source: ServiceSource;
  startedAt: string;
  /** Pedido ou pergunta do cliente, reação a um status ou contato que a loja puxou. */
  kind: "pedido" | "reacao" | "ativo";
  seller: string | null;
  /** Minutos de loja aberta que o cliente esperou em cada resposta, na ordem. Vazio quando tudo aconteceu com a loja fechada. */
  waits: (number | null)[];
  /** Do primeiro contato do cliente à última mensagem da equipe, em minutos de loja aberta. */
  duration: number | null;
  /** A loja separou ou mandou o pedido, agradeceu a preferência ou mandou a forma de pagamento. */
  sold: boolean;
  /** Vendeu na conversa, mas o contato não está como compra no Tintim. */
  unmarkedSale: boolean;
  /** Perguntou de entrega, retirada ou pagamento, ou ofereceu outra opção. */
  led: boolean;
  /** O cliente falou por último, esperava resposta e a loja já esteve aberta depois disso. */
  unanswered: boolean;
  messages: number;
  clientMessages: number;
  /** Quem atendeu saiu da leitura da conversa: a pessoa não disse o próprio nome. */
  found?: boolean;
  /** A IA leu esta conversa: a venda que ela achou vale no lugar da marca do Tintim. */
  read?: boolean;
};
/** O que se guarda da conversa: as horas, sem o horário da loja. Mudou o horário, a conta sai na hora. */
export type StoredAttendance = Omit<Attendance, "waits" | "duration" | "unanswered"> & {
  /** Quando o cliente falou e quando a equipe respondeu. */
  replies: [asked: number, answered: number][];
  /** Do primeiro contato do cliente à última mensagem da equipe. */
  talked: [from: number, to: number] | null;
  /** Desde quando o cliente espera a resposta que não veio. */
  waiting: number | null;
};

const MINUTE = 60_000;
/** Depois de tanto silêncio, a próxima mensagem abre outro atendimento. */
const NEW_AFTER = 12 * 60 * MINUTE;
/** Resposta que chega depois disso já é outro assunto (lembrete de vacina, cobrança). */
const LATE_REPLY = 3 * 24 * 60 * MINUTE;
/** Nenhuma loja fica fechada tanto tempo: não precisa olhar além para saber se ela abriu. */
const LONGEST_CLOSED = 60 * 24 * 60 * MINUTE;
// Goiás e São Paulo seguem o mesmo horário, sem horário de verão.
const OFFSET = -3 * 60 * MINUTE;

const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const time = (message: ServiceMessage) => Date.parse(message.at);

/** Minutos de loja aberta entre dois instantes. */
export function openMinutes(from: number, to: number, hours: OpeningHours): number {
  let total = 0;
  const day = 24 * 60 * MINUTE;
  for (let start = Math.floor((from + OFFSET) / day) * day; start < to + OFFSET; start += day) {
    const date = new Date(start);
    const special = hours[date.toISOString().slice(0, 10)];
    const span = special === undefined ? hours[date.getUTCDay()] : special;
    if (!span) continue;
    const open = Math.max(from + OFFSET, start + span[0] * MINUTE);
    const close = Math.min(to + OFFSET, start + span[1] * MINUTE);
    if (close > open) total += close - open;
  }
  return total / MINUTE;
}

/** O mesmo, sem contar o que começou e terminou com a loja fechada: isso não diz nada da equipe. */
function openWait(from: number, to: number, hours: OpeningHours): number | null {
  return openMinutes(from, to, hours) || (openMinutes(from, from + MINUTE, hours) ? 0 : null);
}
export function measure({ replies, talked, waiting, ...item }: StoredAttendance, hours: OpeningHours, now: number): Attendance {
  return {
    ...item,
    waits: replies.map(([asked, answered]) => openWait(asked, answered, hours)),
    duration: talked && openWait(talked[0], talked[1], hours),
    unanswered: waiting !== null && openMinutes(waiting, Math.min(now, waiting + LONGEST_CLOSED), hours) > 0,
  };
}

/** Saudações que o WhatsApp do cliente manda sozinho, mesmo quando chegam atrasadas. */
const GREETINGS = /no momento nao estamos abertos|que bom te ver por aqui|um representante falara com voce/;
/** Saudação conhecida, ou texto longo segundos depois do cliente: ninguém digita isso. */
export const isAutomatic = (message: ServiceMessage, previous?: ServiceMessage) =>
  message.fromMe && (GREETINGS.test(plain(message.text))
    || (message.text.length > 80 && !!previous && !previous.fromMe && time(message) - time(previous) <= 3_000));

/** Figurinha chega do Tintim com este nome no lugar do texto. */
const isEmoji = (text: string) => text === "stickerMessage" || !/[\p{L}\p{N}?]/u.test(text);
/** Conversa fiada que termina em risada também não pede resposta. */
const isLaugh = (text: string) => !text.includes("?") && /k{3,}\s*$/i.test(text);
const ACK = /^((ok|ta bom|certinho)?,? ?(muito |mto |muiiiito )?obrigad[oa]( sra)?|ok|okay|certinho( entao)?|(entao )?blz( entao)?|beleza|sim+|isso|certo|ta|(ta|tudo|esta) (bom|bem|certo)( entao)?|da certo|entendi|tranquilo|aguardo|disponha|de ?nada|dinada|eu que agradeco|amem|combinado|k{3,}|vou ver aqui)[\s.!]*$/;
/** "Ok", "obrigada" e emoji encerram a conversa: ninguém está esperando resposta. */
export const isAcknowledgement = (text: string) => isEmoji(text) || isLaugh(text) || ACK.test(plain(text).replace(/[^\p{L}\p{N}\s.,!?]/gu, "").trim());

/** Agradecimento curto no fim ("Obg vcs", "Eu q agradeço") fecha o assunto, se não sobrou pergunta. */
const isGoodbye = (text: string) => text.length <= 40 && /\b(obg|obgda|obrigad[oa]|brigad[oa]|agradeco|valeu|vlw)\b/.test(plain(text));

const NAME = "(\\p{Lu}\\p{L}+(?: \\p{Lu}\\p{L}+)?)";
const INTRODUCTIONS = [
  new RegExp(`(?:[Mm]eu nome é|[Mm]e chamo) ${NAME}`, "u"),
  new RegExp(`(?:[Aa]qui (?:é|e) (?:a|o)|[Ss]ou (?:a|o)) ${NAME}`, "u"),
  new RegExp(`^(?!Dispon)${NAME} aqui[.!]?$`, "u"),
];
/** O nome de quem se apresentou, ou nada. */
export function introducedAs(text: string): string | null {
  for (const pattern of INTRODUCTIONS) {
    const name = text.match(pattern)?.[1];
    if (name) return name;
  }
  return null;
}

const SOLD = /(obrigad[oa]|agradecemos) (a|pela) preferencia|ja ?ja (chega|(vai )?esta(r|ra)? chegando)|(vou|vamos) (separar|deixar separado|estar mandando|mandar( (la|ai|sua)\b|[.!]?$))|\bseparad[oa]\b|chamar (o entregador|a entrega)/m;
// Mandou a forma de pagamento: também é venda, se ninguém desistiu nem era conta antiga.
const PAY = /(chave|link|numero|codigo) (d[oea] |para |pra )?(o )?(pix|pagamento)|pix (e|copia)|\bpix\b.{0,15}\d{6,}|segue (o |a )?(pix|chave|link|comprovante)|qr ?code|forma de pagamento|cartao ou pix|pix ou cartao/;
const NO = /pode deixar|deixa (pra|para) (la|outr)|nao (precisa|vou querer|quero mais)|vou (ver|pensar)|precisa(r)? mais nao|(depois|dps) eu|notinha|atraso|vence|devendo|acert/;
const LEADS = /entrega ou retirada|forma de pagamento|posso (estar )?mandar|taxa de entrega|taxinha|ainda hoje|consegue (vir|trazer|buscar)|interesse em mais|tenho outros modelos|temos (varias|outr)|tambem r\$/;

/** Separa a conversa em atendimentos. Cliente que volta outro dia conta de novo. */
export function splitAttendances(messages: ServiceMessage[]): ServiceMessage[][] {
  const groups: ServiceMessage[][] = [];
  const sorted = messages.map((message, index) => ({ message, index })).sort((a, b) => time(a.message) - time(b.message) || a.index - b.index).map(({ message }) => message);
  for (const message of sorted) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    const gap = last ? time(message) - time(last) : Infinity;
    // Resposta da manhã seguinte ainda é o mesmo atendimento.
    const reply = !!group && message.fromMe && pending(group) && gap < LATE_REPLY;
    if (!group || (gap >= NEW_AFTER && !reply)) groups.push([message]);
    else group.push(message);
  }
  return groups;
}

function people(group: ServiceMessage[]) {
  return group.filter((message, index) => !isAutomatic(message, group[index - 1]));
}
function pending(group: ServiceMessage[]) {
  const talk = people(group);
  const lastReply = talk.findLastIndex((message) => message.fromMe);
  const tail = talk.slice(lastReply + 1);
  if (lastReply >= 0 && tail.length && isGoodbye(tail.at(-1)!.text) && !tail.some((message) => message.text.includes("?"))) return false;
  return tail.some((message) => !isAcknowledgement(message.text));
}

function readAttendance(conversation: ServiceConversation, group: ServiceMessage[]): StoredAttendance {
  const talk = people(group);
  const replies: StoredAttendance["replies"] = [];
  let asked: number | null = null;
  let waiting = false;
  for (const message of talk) {
    if (!message.fromMe) {
      asked ??= time(message);
      waiting ||= !isAcknowledgement(message.text);
    } else if (asked !== null) {
      if (waiting) replies.push([asked, time(message)]);
      asked = null;
      waiting = false;
    }
  }
  const team = talk.filter((message) => message.fromMe);
  const client = talk.filter((message) => !message.fromMe);
  const said = team.map((message) => plain(message.text)).join("\n");
  const sold = SOLD.test(said) || (PAY.test(said) && !NO.test(talk.map((message) => plain(message.text)).join("\n")));
  const first = client[0];
  return {
    conversationId: conversation.id,
    source: conversation.source,
    startedAt: group[0].at,
    kind: group[0].fromMe ? "ativo" : first && isEmoji(first.text) ? "reacao" : "pedido",
    seller: team.map((message) => introducedAs(message.text)).find(Boolean) ?? null,
    replies,
    talked: first && team.length && time(team.at(-1)!) > time(first) ? [time(first), time(team.at(-1)!)] : null,
    sold,
    unmarkedSale: sold && !conversation.bought,
    led: LEADS.test(said),
    waiting: pending(group) ? asked : null,
    messages: talk.length,
    clientMessages: client.length,
  };
}

export function readAttendances(conversations: ServiceConversation[]): StoredAttendance[] {
  return conversations.flatMap((conversation) => splitAttendances(conversation.messages).map((group) => readAttendance(conversation, group)));
}

/** Junta os nomes curtos ao completo, olhando todas as conversas da loja. */
export function sameSeller(all: Attendance[]): Attendance[] {
  // "Maria aqui" é a Maria Julia, quando só existe uma Maria na equipe.
  const names = [...new Set(all.flatMap((item) => item.seller ?? []))];
  return all.map((item) => {
    const longer = names.filter((name) => item.seller && name.startsWith(item.seller + " "));
    return longer.length === 1 ? { ...item, seller: longer[0] } : item;
  });
}

/** O valor do meio: um atendimento esquecido não distorce o resto. */
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export type SpeedStep = { label: string; typical: number | null; slowest: number | null; count: number };
export type SellerSummary = {
  name: string | null; attendances: number; firstReply: number | null; laterReplies: number | null;
  led: number; sold: number; unmarkedSales: number; unanswered: number;
};
export type ServiceSummary = {
  attendances: number; reactions: number; outbound: number; messages: number; clientMessages: number; introduced: number;
  sold: number; unmarkedSales: number; unanswered: number; duration: number | null;
  firstReply: number | null; laterReplies: number | null;
  /** De 0 a 1: quantas primeiras respostas saíram em até 5 minutos. */
  quick: number | null;
  speed: SpeedStep[]; sellers: SellerSummary[];
};

const later = (item: Attendance, from: number) => item.waits.slice(from).filter((wait) => wait !== null);
const STEPS = ["1ª resposta", "2ª resposta", "3ª resposta", "4ª resposta", "5ª resposta"];

/** O resumo da tela. Só pedido de cliente entra na nota da equipe. */
export function summarize(items: Attendance[]): ServiceSummary {
  const asked = items.filter((item) => item.kind === "pedido");
  const count = (list: Attendance[], key: "sold" | "unmarkedSale" | "unanswered" | "led") => list.filter((item) => item[key]).length;
  const step = (label: string, values: number[]): SpeedStep => ({ label, typical: median(values), slowest: values.length ? Math.max(...values) : null, count: values.length });
  const names = [...new Set(asked.map((item) => item.seller))];
  const first = asked.flatMap((item) => item.waits[0] ?? []);
  return {
    attendances: asked.length,
    reactions: items.filter((item) => item.kind === "reacao").length,
    outbound: items.filter((item) => item.kind === "ativo").length,
    messages: items.reduce((total, item) => total + item.messages, 0),
    clientMessages: items.reduce((total, item) => total + item.clientMessages, 0),
    introduced: asked.filter((item) => item.seller && !item.found).length,
    sold: count(asked, "sold"),
    unmarkedSales: count(asked, "unmarkedSale"),
    unanswered: count(asked, "unanswered"),
    duration: median(asked.flatMap((item) => item.duration ?? [])),
    firstReply: median(first),
    laterReplies: median(asked.flatMap((item) => later(item, 1))),
    quick: first.length ? first.filter((wait) => wait <= 5).length / first.length : null,
    speed: [
      ...STEPS.map((label, index) => step(label, asked.flatMap((item) => item.waits[index] ?? []))),
      step("Da 6ª até o fim", asked.flatMap((item) => later(item, STEPS.length))),
    ],
    sellers: names.map((name) => {
      const own = asked.filter((item) => item.seller === name);
      return {
        name, attendances: own.length,
        firstReply: median(own.flatMap((item) => item.waits[0] ?? [])),
        laterReplies: median(own.flatMap((item) => later(item, 1))),
        led: count(own, "led"), sold: count(own, "sold"), unmarkedSales: count(own, "unmarkedSale"), unanswered: count(own, "unanswered"),
      };
    }).sort((a, b) => Number(!a.name) - Number(!b.name) || b.attendances - a.attendances),
  };
}

/** Os números de um intervalo: a conta inteira (conversas, anúncio, compra marcada) e o que foi lido das conversas. */
export type ServiceStretch = {
  conversations: number; ads: number; sold: number;
  service: Pick<ServiceSummary, "attendances" | "messages" | "firstReply" | "laterReplies" | "introduced" | "sold" | "unanswered">;
};
export type ServiceEvery = "hora" | "dia" | "semana" | "mês";
/** Um ponto do gráfico. `partial`: pega só um pedaço da semana ou do mês, ou ainda está em andamento. */
export type ServiceStep = ServiceStretch & { label: string; short: string; partial: boolean };
/** De qual canal a conversa nova veio e no que deu: comprou, seguiu em conversa ou ficou sem resposta. */
export type ServiceFlow = { channel: "meta_ads" | "google_ads" | "instagram" | "direto"; door: "whatsapp"; status: "ganho" | "aberto" | "perdido"; count: number; cents: number; priced: number };

/** O que a aba Atendimento mostra de um cliente. */
export type ServiceReport = {
  period: string;
  conversations: number;
  /** Conversas do período cujas mensagens antigas ainda não foram lidas: os números vão crescer. */
  reading: number;
  /** Horário de atendimento usado na conta do tempo. */
  hours: OpeningHours;
  /** De onde sai a venda: do que a equipe escreve ou da marca de compra no Tintim. */
  sale: "conversa" | "tintim";
  /** Contatos que não são clientes: entregador, fornecedor, golpe. */
  others: number;
  summary: ServiceSummary;
  /** Como o gráfico abre, e o mesmo período nos outros tamanhos que cabem nele. */
  every: ServiceEvery;
  views: Partial<Record<ServiceEvery, ServiceStep[]>>;
  /** O período inteiro e, quando dá para comparar, os mesmos dias imediatamente antes. */
  total: ServiceStretch;
  before?: ServiceStretch & { label: string };
  flows: ServiceFlow[];
  /** Quem já falou com a loja antes do corte: voltou a falar ou sumiu. */
  clients: { quietDays: number; active: number; quiet: number; quietBuyers: number; since: string };
};

/** 0,8 → "47 s", 1,25 → "1 min 15 s", 75 → "1h15". */
export function formatWait(minutes: number | null): string {
  if (minutes === null) return "–";
  const seconds = Math.round(minutes * 60);
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 600) return `${Math.floor(seconds / 60)} min${seconds % 60 ? ` ${seconds % 60} s` : ""}`;
  const whole = Math.round(minutes);
  return whole < 60 ? `${whole} min` : `${Math.floor(whole / 60)}h${whole % 60 ? String(whole % 60).padStart(2, "0") : ""}`;
}
