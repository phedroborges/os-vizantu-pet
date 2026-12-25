// O markdown dos documentos da base, linha por linha. Cada linha guarda o começo
// exato que tinha ("## ", "  * ", "3. "), para o editor devolver o mesmo texto.
export type DocLine = {
  kind: "text" | "heading" | "bullet" | "number" | "task" | "quote" | "rule" | "open" | "close" | "code" | "row" | "split";
  prefix: string;
  text: string;
  level?: number;
  depth?: number;
  mark?: string;
  done?: boolean;
  head?: boolean;
  /** Células como foram escritas, com os espaços. A primeira e a última são o que fica fora das barras. */
  cells?: string[];
};
export type DocPart = { type: "text" | "code" | "strong" | "em" | "link"; text: string; wrap?: string; href?: string };

const FENCE = /^\s*(?:```|~~~)/;
const ROW = /^\s*\|[^\n]*\|\s*$/;
const SPLIT = /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/;
const depthOf = (indent: string) => Math.min(4, Math.floor(indent.replace(/\t/g, "  ").length / 2));

function plainLine(line: string): DocLine {
  let found: RegExpExecArray | null;
  if ((found = /^(\s{0,3}(#{1,6})\s+)([^]*)$/.exec(line))) return { kind: "heading", prefix: found[1], text: found[3], level: found[2].length };
  if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) return { kind: "rule", prefix: line, text: "" };
  if ((found = /^((\s*)[-*+]\s+\[([ xX])\]\s+)([^]*)$/.exec(line))) return { kind: "task", prefix: found[1], text: found[4], depth: depthOf(found[2]), done: found[3] !== " " };
  if ((found = /^((\s*)[-*+]\s+)([^]*)$/.exec(line))) return { kind: "bullet", prefix: found[1], text: found[3], depth: depthOf(found[2]) };
  if ((found = /^((\s*)(\d+[.)])\s+)([^]*)$/.exec(line))) return { kind: "number", prefix: found[1], text: found[4], depth: depthOf(found[2]), mark: found[3] };
  if ((found = /^(\s*>\s?)([^]*)$/.exec(line))) return { kind: "quote", prefix: found[1], text: found[2] };
  if (ROW.test(line)) return { kind: "row", prefix: "", text: line, cells: line.split(/(?<!\\)\|/) };
  return { kind: "text", prefix: "", text: line };
}

export function docLines(markdown: string): DocLine[] {
  const lines = markdown.split("\n");
  let code = false;
  return lines.map((line, index) => {
    if (FENCE.test(line)) { code = !code; return { kind: code ? "open" : "close", prefix: line, text: "" }; }
    if (code) return { kind: "code", prefix: "", text: line };
    if (SPLIT.test(line) && index && ROW.test(lines[index - 1])) return { kind: "split", prefix: line, text: "" };
    const read = plainLine(line);
    return read.kind === "row" && SPLIT.test(lines[index + 1] ?? "") ? { ...read, head: true } : read;
  });
}

const INLINE = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|(?<![\w*])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![\w*])|(?<![\w_])_([^\s_](?:[^_\n]*[^\s_])?)_(?![\w_])|(?<!!)\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;

/** Só http e https viram link: o resto continua sendo texto. */
export function docParts(text: string): DocPart[] {
  const parts: DocPart[] = [];
  let last = 0;
  for (const found of text.matchAll(INLINE)) {
    if (found.index > last) parts.push({ type: "text", text: text.slice(last, found.index) });
    const [all, code, strong, star, under, label, href] = found;
    parts.push(code !== undefined ? { type: "code", text: code, wrap: "`" } : strong !== undefined ? { type: "strong", text: strong, wrap: "**" } : star !== undefined ? { type: "em", text: star, wrap: "*" } : under !== undefined ? { type: "em", text: under, wrap: "_" } : { type: "link", text: label, href });
    last = found.index + all.length;
  }
  if (last < text.length) parts.push({ type: "text", text: text.slice(last) });
  return parts;
}

export const lineClass = (line: DocLine) => `md-line md-${line.kind}${line.level ? ` md-h${line.level}` : ""}${line.done ? " is-done" : ""}${line.head ? " is-head" : ""}`;
