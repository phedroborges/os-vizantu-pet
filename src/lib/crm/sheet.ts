// A planilha de leads: o modelo, a leitura (CSV, colado do Excel ou .xlsx) e a
// conferência linha a linha, antes de qualquer coisa ir para o banco.
import { validDate } from "../finance/calculations";
import { centsFrom, toCsv } from "./figures";
import { CHANNELS, isChannel, type Channel } from "./origin";
import { normalizePhone, phoneKey } from "./phone";

export type Field = "name" | "phone" | "email" | "business" | "businessTypes" | "city" | "uf" | "instagram" | "service" | "month" | "once" | "stage" | "channel" | "owner" | "tags" | "status" | "createdOn" | "note";
export const FIELDS: { id: Field; label: string; required?: boolean; hint: string; example: string; other: string[] }[] = [
  { id: "name", label: "Nome", required: true, hint: "Nome da pessoa. A única coluna obrigatória.", example: "Ana Exemplo", other: ["nome completo", "contato", "lead", "cliente", "name", "full name"] },
  { id: "phone", label: "WhatsApp", hint: "Com DDD, de qualquer jeito. É por ele que o CRM sabe quem já existe.", example: "(64) 90000-0001", other: ["telefone", "celular", "fone", "numero", "phone", "phone number", "whats"] },
  { id: "email", label: "E-mail", hint: "Serve para reconhecer quem está sem WhatsApp.", example: "ana@exemplo.com.br", other: ["email", "e mail"] },
  { id: "business", label: "Negócio", hint: "Nome da loja ou clínica.", example: "Pet Exemplo", other: ["empresa", "nome do negocio", "loja", "pet shop", "company"] },
  { id: "businessTypes", label: "Tipo de negócio", hint: "Se for mais de um, separe por vírgula.", example: "Pet shop, Banho e tosa", other: ["tipo", "segmento", "ramo"] },
  { id: "city", label: "Cidade", hint: "Só a cidade.", example: "Mineiros", other: ["municipio", "city"] },
  { id: "uf", label: "UF", hint: "Sigla do estado.", example: "GO", other: ["estado", "state"] },
  { id: "instagram", label: "Instagram", hint: "Com ou sem @.", example: "@petexemplo", other: ["ig", "perfil"] },
  { id: "service", label: "Serviço", hint: "O que a pessoa quer.", example: "Vizantu Pet", other: ["produto", "interesse", "plano"] },
  { id: "month", label: "Valor por mês", hint: "Em reais.", example: "1990", other: ["mensalidade", "valor mensal", "recorrente", "mrr"] },
  { id: "once", label: "Valor único", hint: "Em reais. O que se paga uma vez só.", example: "", other: ["valor", "valor total", "avulso", "implantacao"] },
  { id: "stage", label: "Etapa", hint: "O nome igual ao do funil. Vazio entra na etapa que você escolher.", example: "Em conversa", other: ["fase", "status do funil", "stage", "coluna"] },
  { id: "channel", label: "Origem", hint: "De onde veio: Instagram, Indicação, Prospecção…", example: "Indicação", other: ["canal", "fonte", "source", "de onde veio"] },
  { id: "owner", label: "Responsável", hint: "O nome de alguém da equipe.", example: "", other: ["dono", "vendedor", "atendente", "owner"] },
  { id: "tags", label: "Etiquetas", hint: "Separe por vírgula. Só entram as que já existem no CRM.", example: "Quente", other: ["tags", "etiqueta", "marcadores"] },
  { id: "status", label: "Situação", hint: "Aberto, ganho ou perdido. Vazio é aberto.", example: "Aberto", other: ["status", "resultado"] },
  { id: "createdOn", label: "Data de entrada", hint: "Dia em que o lead chegou. Vazio é hoje.", example: "15/12/2026", other: ["data", "criado em", "data de criacao", "entrada", "created"] },
  { id: "note", label: "Anotação", hint: "Fica no histórico do lead.", example: "Pediu proposta para duas lojas", other: ["observacao", "observacoes", "obs", "notas", "nota", "comentario"] },
];
export const template = (): string => toCsv([FIELDS.map((field) => field.label), FIELDS.map((field) => field.example)]);

/** Separador, aspas e quebra de linha dentro da célula. Colar do Excel vem com tabulação. */
export function parseTable(raw: string): string[][] {
  const text = raw.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  const first = text.slice(0, text.indexOf("\n") < 0 ? undefined : text.indexOf("\n"));
  const mark = ["\t", ";", ","].map((item) => [item, first.split(item).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const letter = text[index];
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (text[index + 1] === '"') { cell += '"'; index++; }
      else quoted = false;
    } else if (letter === '"' && !cell) quoted = true;
    else if (letter === mark || letter === "\n") {
      rows[rows.length - 1].push(cell.trim());
      cell = "";
      if (letter === "\n") rows.push([]);
    } else cell += letter;
  }
  rows[rows.length - 1].push(cell.trim());
  return rows.filter((row) => row.some(Boolean));
}

const MAX_XML = 40_000_000;
async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    // Arquivo pequeno que vira gigante ao abrir trava o navegador de propósito.
    if ((size += value.length) > MAX_XML) { await reader.cancel(); throw new Error("Esta planilha é grande demais."); }
    parts.push(value);
  }
  const all = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  parts.reduce((at, part) => { all.set(part, at); return at + part.length; }, 0);
  return all;
}
const plain = (xml: string) => xml.replace(/<[^>]*>/g, "").replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16))).replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code))).replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&");

/** A primeira aba de um .xlsx, que é um zip com XML dentro. */
export async function readXlsx(data: Uint8Array): Promise<string[][]> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("Não foi possível abrir esta planilha. Salve como .xlsx ou .csv.");
  const files = new Map<string, () => Promise<string>>();
  for (let at = view.getUint32(end + 16, true), left = view.getUint16(end + 10, true); left-- && at + 46 <= data.length;) {
    const [method, size, nameSize, start] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint32(at + 42, true)];
    const name = new TextDecoder().decode(data.subarray(at + 46, at + 46 + nameSize));
    files.set(name, async () => {
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
      const body = data.slice(from, from + size);
      return new TextDecoder().decode(method === 8 ? await inflate(body) : body);
    });
    at += 46 + nameSize + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  const read = async (name: string) => (await files.get(name)?.()) ?? "";
  const sheets = [...files.keys()].filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).sort((a, b) => a.length - b.length || a.localeCompare(b));
  const target = /<sheet\b[^>]*r:id="([^"]+)"/.exec(await read("xl/workbook.xml"))?.[1];
  const link = target && [...(await read("xl/_rels/workbook.xml.rels")).matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => tag).find((tag) => tag.includes(`Id="${target}"`));
  const path = link ? /Target="\/?(?:xl\/)?([^"]+)"/.exec(link)?.[1] : null;
  const xml = await read(path && files.has(`xl/${path}`) ? `xl/${path}` : sheets[0] ?? "");
  if (!xml) throw new Error("Não achei nenhuma aba nesta planilha.");
  const strings = [...(await read("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, item]) => plain(item.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "")));
  const formats = await read("xl/styles.xml");
  const custom = new Set([...formats.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].filter(([, , code]) => /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|&quot;.*?&quot;/g, ""))).map(([, code]) => Number(code)));
  const dates = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(formats)?.[0] ?? "").matchAll(/<xf\b[^>]*>/g)].map(([tag]) => Number(/numFmtId="(\d+)"/.exec(tag)?.[1] ?? 0)).map((code) => (code >= 14 && code <= 22) || custom.has(code));
  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(([, row]) => {
    const cells: string[] = [];
    for (const [, attributes, body = ""] of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const letters = /\br="([A-Z]+)/.exec(attributes)?.[1];
      const column = letters ? [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1 : cells.length;
      if (column > 200) continue;
      // Alguns programas escrevem t="n" (número), que é o mesmo que não dizer nada.
      const type = /\bt="(\w+)"/.exec(attributes)?.[1]?.replace(/^n$/, "");
      const value = plain(/<v[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "");
      const serial = Number(value);
      cells[column] = (type === "s" ? strings[serial] ?? "" : type === "inlineStr" ? plain(/<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? "")
        : !type && value && dates[Number(/\bs="(\d+)"/.exec(attributes)?.[1] ?? -1)] && serial > 366 ? new Date(Math.round((serial - 25569) * 86_400_000)).toISOString().slice(0, 10)
        // 5564999990001 guardado como número vem como 5.564999990001E12.
        : !type && /e\+?\d+$/i.test(value) && Number.isSafeInteger(serial) ? String(serial) : value).trim();
    }
    return Array.from(cells, (cell) => cell ?? "");
  }).filter((row) => row.some(Boolean));
}

const words = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Que coluna da planilha é cada campo. O que não reconhece fica para a pessoa escolher. */
export function matchColumns(header: string[]): (Field | null)[] {
  const taken = new Set<Field>();
  return header.map((title) => {
    const name = words(title);
    const found = name && FIELDS.find((field) => !taken.has(field.id) && [field.label, ...field.other].some((option) => words(option) === name));
    if (!found) return null;
    taken.add(found.id);
    return found.id;
  });
}

export type Lists = { stages: { id: string; name: string }[]; tags: { id: string; name: string }[]; members: { id: string; name: string }[] };
export type LeadRow = {
  line: number; contact: { name: string; phone?: string; email?: string; business?: string; businessTypes?: string[]; city?: string; uf?: string; instagram?: string };
  service?: string; monthCents: number; onceCents: number; stageId?: string; channel?: Channel; ownerId?: string; tagIds: string[]; status?: "ganho" | "perdido"; createdOn?: string; note?: string;
};
export type Checked = { line: number; title: string; row: LeadRow | null; problems: string[]; notes: string[] };

const CHANNEL_WORDS: [RegExp, Channel][] = [
  [/^(meta|facebook|instagram|fb|ig)( e \w+)? ?(ads|anuncio)|anuncio.*(meta|instagram|facebook)|^trafego/, "meta_ads"], [/google ?ads|adwords|anuncio.*google/, "google_ads"], [/tiktok ?ads|anuncio.*tiktok/, "tiktok_ads"],
  [/^(insta|ig$)/, "instagram"], [/^(facebook|fb$)/, "facebook"], [/^tik ?tok/, "tiktok"], [/^google|^busca/, "google"], [/^site|vizantu/, "site"], [/whats|^zap/, "whatsapp"], [/mail/, "email"], [/^indica/, "indicacao"], [/^prospec|^ativo|cold/, "prospeccao"], [/^evento|^feira|impresso|cartao/, "evento"],
];
function channelFrom(text: string): Channel | null {
  const name = words(text);
  const exact = Object.entries(CHANNELS).find(([id, item]) => [id, item.label, item.short].some((option) => words(option) === name))?.[0];
  return exact && isChannel(exact) ? exact : CHANNEL_WORDS.find(([test]) => test.test(name))?.[1] ?? null;
}
function dayFrom(text: string): string | null {
  // O dia do Excel numa célula sem formato de data: dias contados desde 1900.
  if (/^[2-7]\d{4}$/.test(text)) return new Date((Number(text) - 25569) * 86_400_000).toISOString().slice(0, 10);
  const found = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(text);
  const iso = found ? `${found[3].length === 2 ? "20" + found[3] : found[3]}-${found[2].padStart(2, "0")}-${found[1].padStart(2, "0")}` : text.slice(0, 10);
  return validDate(iso) ? iso : null;
}
const many = (text: string) => text.split(/[,;|]/).map((item) => item.trim()).filter(Boolean);

/** Confere tudo antes de enviar. `known` são os números que o CRM já tem. */
export function checkRows(rows: string[][], columns: (Field | null)[], lists: Lists, today: string): Checked[] {
  const seen = new Map<string, number>();
  const same = <T extends { name: string }>(items: T[], name: string) => items.find((item) => words(item.name) === words(name));
  return rows.map((cells, index) => {
    // A linha 1 da planilha é o cabeçalho.
    const line = index + 2;
    const get = (field: Field) => { const at = columns.indexOf(field); return at < 0 ? "" : (cells[at] ?? "").trim(); };
    const [problems, notes]: string[][] = [[], []];
    const name = get("name") || get("business");
    if (!name) problems.push("Falta o nome.");
    if (get("name") === FIELDS[0].example && get("phone") === FIELDS[1].example) problems.push("É a linha de exemplo do modelo.");
    const phone = get("phone") ? normalizePhone(get("phone")) : null;
    if (get("phone") && !phone) problems.push(`WhatsApp “${get("phone")}” está incompleto.`);
    const email = get("email").toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) problems.push(`E-mail “${email}” não parece certo.`);
    const money = (field: Field, label: string) => { const cents = centsFrom(get(field)); if (cents === null) problems.push(`${label} “${get(field)}” não é um valor.`); return cents ?? 0; };
    const [monthCents, onceCents] = [money("month", "Valor por mês"), money("once", "Valor único")];
    const key = phone ? phoneKey(phone) : email || words(`${name} ${get("business")}`);
    if (key && seen.has(key)) problems.push(`Repete a linha ${seen.get(key)}.`);
    else if (key) seen.set(key, line);
    const createdOn = get("createdOn") ? dayFrom(get("createdOn")) : null;
    if (get("createdOn") && !createdOn) problems.push(`Data “${get("createdOn")}” não foi entendida. Use dia/mês/ano.`);
    else if (createdOn && createdOn > today) problems.push("A data de entrada é depois de hoje.");
    const stage = get("stage") ? same(lists.stages, get("stage")) : undefined;
    if (get("stage") && !stage) notes.push(`Etapa “${get("stage")}” não existe no funil.`);
    const channel = get("channel") ? channelFrom(get("channel")) : null;
    if (get("channel") && !channel) notes.push(`Origem “${get("channel")}” não foi reconhecida.`);
    const owner = get("owner") ? same(lists.members, get("owner")) ?? lists.members.find((member) => words(member.name).split(" ")[0] === words(get("owner"))) : undefined;
    if (get("owner") && !owner) notes.push(`Ninguém da equipe se chama “${get("owner")}”.`);
    const tags = many(get("tags")).map((item) => ({ item, tag: same(lists.tags, item) }));
    const lost = tags.filter(({ tag }) => !tag).map(({ item }) => item);
    if (lost.length) notes.push(`Etiqueta que não existe: ${lost.join(", ")}.`);
    const situation = words(get("status"));
    const status = /^(ganho|ganhou|fechado|fechou|vendido|cliente|won)$/.test(situation) ? "ganho" : /^(perdido|perdeu|lost|descartado)$/.test(situation) ? "perdido" : undefined;
    const contact = Object.fromEntries(Object.entries({
      name: name.slice(0, 120), phone: phone ? "+" + phone : "", email, business: get("business"), businessTypes: many(get("businessTypes")), city: get("city"), uf: get("uf").slice(0, 2), instagram: get("instagram"),
    }).filter(([, value]) => value.length)) as LeadRow["contact"];
    return {
      line, title: name || "Sem nome", problems, notes,
      row: problems.length ? null : { line, contact, monthCents, onceCents, tagIds: [...new Set(tags.flatMap(({ tag }) => tag?.id ?? []))], ...Object.fromEntries(Object.entries({ service: get("service"), stageId: stage?.id, channel, ownerId: owner?.id, status, createdOn, note: get("note") }).filter(([, value]) => value)) },
    };
  });
}
