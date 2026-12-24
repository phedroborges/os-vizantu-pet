// O texto do contrato em blocos, para a tela e para o PDF.
//
// A marcação do corpo é curta de propósito: "# título", "## cláusula", "- item",
// **negrito**, e um bloco :::assinaturas para o fecho.

export type Block =
  | { kind: "titulo" | "clausula" | "paragrafo"; text: string }
  | { kind: "lista"; items: string[] }
  | { kind: "assinaturas"; text: string };

// Uma varredura só, linha a linha. Bullets seguidos viram uma lista; linhas
// entre :::assinaturas e ::: viram o bloco de fecho, que não pode quebrar no
// meio de uma página.
export function parseContractBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let lista: string[] | null = null;
  let assinaturas: string[] | null = null;

  const fecharLista = () => {
    if (lista?.length) blocks.push({ kind: "lista", items: lista });
    lista = null;
  };

  for (const linha of text.split("\n")) {
    if (assinaturas) {
      if (linha.trim() === ":::") {
        blocks.push({ kind: "assinaturas", text: assinaturas.join("\n").trim() });
        assinaturas = null;
      } else {
        assinaturas.push(linha);
      }
      continue;
    }
    if (linha.trim() === ":::assinaturas") {
      fecharLista();
      assinaturas = [];
      continue;
    }

    const item = /^\s*-\s+(.*)$/.exec(linha);
    if (item) {
      (lista ??= []).push(item[1]);
      continue;
    }
    fecharLista();

    const conteudo = linha.trim();
    if (!conteudo) continue;
    if (conteudo.startsWith("## ")) blocks.push({ kind: "clausula", text: conteudo.slice(3).trim() });
    else if (conteudo.startsWith("# ")) blocks.push({ kind: "titulo", text: conteudo.slice(2).trim() });
    else blocks.push({ kind: "paragrafo", text: conteudo });
  }
  fecharLista();
  if (assinaturas?.length) blocks.push({ kind: "assinaturas", text: assinaturas.join("\n").trim() });
  return blocks;
}

/** "CLÁUSULA 4 – GARANTIA" vira "4. Garantia": lê melhor e diz o mesmo. */
export function clauseTitle(text: string): string {
  const match = /^CLÁUSULA\s+(\d+)\s*[–-]\s*(.+)$/i.exec(text);
  if (!match) return text;
  const name = match[2].toLocaleLowerCase("pt-BR").replace(/\blgpd\b/g, "LGPD");
  return `${match[1]}. ${name.charAt(0).toLocaleUpperCase("pt-BR")}${name.slice(1)}`;
}

export type InlineRun = { text: string; style: "" | "bold" | "pending" };

/** Negrito e campo por preencher, na ordem do texto. O campo vazio chega
 * marcado com «guilhemets» (ver contract-render) e precisa ficar óbvio: é a
 * última defesa contra mandar ao cliente um contrato com valor em branco. */
export function inlineRuns(text: string): InlineRun[] {
  const runs: InlineRun[] = [];
  let last = 0;
  // O campo vazio pode estar dentro de um trecho em negrito.
  for (const match of text.matchAll(/\*\*([^*]+)\*\*|«([^»]+)»/g)) {
    if (match.index > last) runs.push({ text: text.slice(last, match.index), style: "" });
    if (match[2] !== undefined) runs.push({ text: match[2], style: "pending" });
    else for (const part of match[1].split(/(«[^»]+»)/)) if (part) runs.push(part.startsWith("«") ? { text: part.slice(1, -1), style: "pending" } : { text: part, style: "bold" });
    last = match.index + match[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), style: "" });
  return runs;
}
