// O que entra em cada campo de um conteúdo. A tela, o MCP e o guia que a IA lê
// antes de escrever usam as mesmas regras daqui (docs/campos-do-conteudo.md).

export const CONTENT_FIELD_RULES = [
  { field: "Direcionamento", rule: "Tudo o que não é falado: objetivo, contexto, quem grava, cenário, imagens, texto na tela, edição e a explicação das fontes." },
  { field: "Roteiro", rule: "Em vídeo, só as falas, prontas para ler no teleprompter. Em carrossel, estático e stories, só o texto que aparece na arte. Sem cena, visual, lettering, tempo ou observação." },
  { field: "Legenda", rule: "Só o texto da publicação, pronto para copiar." },
  { field: "Referência", rule: "Só links, um por linha. Sem nome, data ou explicação. Fonte sem link vai para o Direcionamento." },
] as const;
export const PLAIN_TEXT_RULE = "Texto simples em todos os campos: sem negrito, títulos, tabelas ou qualquer marcação de Markdown.";

export const EASY_LANGUAGE_RULE = "Roteiro, legenda e texto de arte em linguagem fácil, do jeito que a pessoa fala: frase curta e palavra do dia a dia. Termo técnico só quando precisa, explicado na mesma frase. Pontuação só com ponto, vírgula, interrogação e exclamação. Nunca travessão, dois-pontos nem ponto e vírgula. Exemplo: em vez de \"não pega só filhote — adulto com vacina atrasada também corre risco\", escreva \"não pega só em filhote. A gente sabe que o adulto com vacina atrasada também corre risco.\"";

export const TITLE_RULE = "O título é só o código e o assunto (V1 · Assunto). Sem o nome do cliente: o projeto tem campo próprio.";

const words = (text: string): string[] => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
/** Palavras que sozinhas não dizem qual é o cliente. */
const COMMON = new Set(["campanha", "do", "da", "de", "dr", "dra", "grupo", "casa", "mundo", "global", "house", "parceria"]);

/** "S4 · Agenda da semana | Cliente" → "S4 · Agenda da semana". Outro final depois da barra fica. */
export function titleWithoutClient(title: string, client: string): string {
  const cut = /^(.*\S)\s*(?:\||\s[-–—]\s)\s*([^|]*)$/.exec(title.trim());
  if (!cut) return title.trim();
  const name = words(client), end = words(cut[2]);
  const core = name.find((word) => !COMMON.has(word));
  const named = !end.length || ` ${name.join(" ")} `.includes(` ${end.join(" ")} `)
    && (end.length === name.length || (core !== undefined && end.includes(core)));
  // Sobrando só o código, o nome do cliente é o próprio assunto.
  if (!named || !words(cut[1].replace(/^[A-Z]{1,2}\d+\s*·?/, "")).length) return title.trim();
  return titleWithoutClient(cut[1], client);
}

/** Tira a marcação de Markdown e deixa o texto. Imagem colada continua no lugar. */
export function plainText(text: string): string {
  const lines: string[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*(?:([-*_])(?:\s*\1){2,}|`{3}.*)\s*$/.test(raw)) { lines.push(""); continue; }
    if (/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(raw)) continue;
    const row = /^\s*\|(.+)\|\s*$/.exec(raw);
    lines.push((row ? row[1].split("|").map((cell) => cell.trim()).filter(Boolean).join(" | ") : raw)
      .replace(/^\s*(?:>\s?)+/, "")
      .replace(/^\s*#{1,6}\s+/, "")
      .replace(/^(\s*)[*+]\s+/, "$1- ")
      .replace(/^(\s*- )\[[ xX]\]\s+/, "$1")
      .replace(/(^|[^!])\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, before: string, label: string, url: string) => before + (label === url ? url : `${label}: ${url}`))
      .replace(/\*{2,}/g, "")
      .replace(/(^|[^\w*])\*(\S(?:[^*\n]*\S)?)\*(?![\w*])/g, "$1$2")
      .replace(/(^|[\s("“])(_{1,2})(\S(?:[^_\n]*\S)?)\2(?=$|[\s.,;:!?)"”])/g, "$1$3")
      .replace(/~~([^~\n]+)~~/g, "$1")
      .replace(/`([^`\n]+)`/g, "$1")
      .trimEnd());
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Um endereço sozinho, ou null. "instagram.com/p/x" ganha o https. */
export function asLink(value: string): string | null {
  const text = value.trim();
  if (!text || /\s/.test(text)) return null;
  const href = /^https?:\/\//i.test(text) ? text : /^(?:[\w-]+\.)+[a-z]{2,}(?:[/?#]|$)/i.test(text) ? `https://${text}` : "";
  try {
    return href && new URL(href).hostname.includes(".") ? href : null;
  } catch {
    return null;
  }
}

const URL_IN_TEXT = /https?:\/\/[^\s<>()[\]]+/gi;
const withoutEnding = (url: string) => url.replace(/[.,;:!?"'*]+$/, "");

/** Os links de um campo de referência, na ordem, sem repetir. */
export function referenceLinks(text: string | null | undefined): string[] {
  const links = (text ?? "").split("\n").flatMap((line) => {
    const alone = /^\s*https?:\/\//i.test(line) ? asLink(line) : null;
    return alone ? [alone] : (line.match(URL_IN_TEXT) ?? []).map(withoutEnding);
  });
  return [...new Set(links)];
}

/** O que foi escrito na referência e não é link: texto de antes desta regra. */
export function referenceLeftover(text: string | null | undefined): string {
  return plainText((text ?? "").split("\n").filter((line) => !(/^\s*https?:\/\//i.test(line) && asLink(line))).map((line) => line
    .replace(/\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/g, "$1")
    .replace(URL_IN_TEXT, "")
    .replace(/\(\s*\)|\[\s*\]/g, "")
    .replace(/^\s*[-•*]\s*/, "")
    .replace(/[\s:,;–—-]+$/, "")).filter((line) => /[\p{L}\d]/u.test(line)).join("\n"));
}

/** "Fala: oi" já é a fala: o rótulo sai e o texto fica. */
export const plainScript = (text: string) => plainText(text).replace(/^[ \t]*(?:fala|narra[çc][ãa]o|locu[çc][ãa]o|[áa]udio|off)[ \t]*:[ \t]*/gim, "");

const NOT_SPOKEN = [
  /^\W*(?:visual|imagem|imagens|foto|fotos|cena|cenas|lettering|letterings|letter|letreiro|na tela|texto na tela|texto fixo(?: na tela)?|frase fixa|tela|c[âa]mera|enquadramento|trilha|[íi]cone|edi[çc][ãa]o|grava[çc][ãa]o|direcionamento|objetivo|observa[çc][ãa]o|observa[çc][õo]es|obs|dura[çc][ãa]o|legenda|refer[êe]ncias?)(?:\s*\d+)?(?:\s*\([^)]*\))?\s*:/iu,
  /^\W*(?:cena|scene|take)\s*\d+/iu,
  /^\s*\[[^\]]+\]\s*$/,
  /^\s*[[(]?\d{1,2}(?::\d{2})?\s*(?:s|seg)?\s*(?:-|–|a)\s*\d{1,2}(?::\d{2})?\s*(?:s|seg)\b/i,
  /^\s*[[(]?\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\b/,
];
/** Linhas do roteiro que são instrução de gravação ou de arte, não fala. */
export const scriptIntruders = (text: string): string[] => text.split("\n").filter((line) => NOT_SPOKEN.some((rule) => rule.test(line)));

// Marca que só a equipe vê: parte da arte ou quem fala na cena.
const LABEL = /^\W*(?:slide|story|tela|card|p[áa]gina|quadro|cena|capa|t[íi]tulo|subt[íi]tulo|headline|subheadline|texto|frase|etiqueta|corpo|cta|bot[ãa]o|destaque|lembrete|caixa(?: de destaque)?|rodap[ée]|selo|cliente|vendedora?|atendente|funcion[áa]ri[oa]|veterin[áa]ri[oa]|doutora?|dra?\.?(?: \p{L}+)?|tutora?|chefe|pessoa|voz|todos)(?:\s*\d+)?(?:\s*\([^)]*\))?\s*:\s*/iu;
// Conversa com nome próprio ("Ana: Oi"): a mesma pessoa fala mais de uma vez.
const SPEAKER = /^\s*(\p{Lu}[\p{L}.]*(?: \p{Lu}[\p{L}.]*)?)\s*:\s/u;
const HARD_PUNCTUATION = /[—–;]|\s-+\s|:(?!\/\/|\d|[)(])/;
/** Linhas que o público lê ou ouve com travessão, dois-pontos ou ponto e vírgula. */
export function hardPunctuation(text: string): string[] {
  const lines = text.split("\n");
  const speakers = lines.map((line) => SPEAKER.exec(line)?.[1]);
  return lines.filter((line, index) => {
    let rest = line.replace(/^\s*-\s+/, "").replace(URL_IN_TEXT, "");
    const speaker = speakers[index];
    if (speaker && speakers.filter((name) => name === speaker).length > 1) rest = rest.replace(SPEAKER, "");
    while (LABEL.test(rest)) rest = rest.replace(LABEL, "");
    return HARD_PUNCTUATION.test(rest);
  });
}
