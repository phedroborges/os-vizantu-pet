// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Glance } from "../src/components/crm-message";
import { DocText } from "../src/components/doc-text";
import { LiveMarkdownEditor, markdownFromEditor } from "../src/components/live-markdown-editor";

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
function show(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}
function open(value: string) {
  const save = vi.fn();
  const editor = show(<LiveMarkdownEditor doc value={value} onChange={save} />).firstElementChild as HTMLElement;
  return { editor, save };
}
function caret(node: Node, offset = 0) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
}
const key = (editor: HTMLElement, name: string) => act(() => { editor.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })); });

const SAMPLE = "# Título\n\n## Objetivo\n\nTexto com **negrito**, *itálico*, _outro_, `código` e [site](https://vizantu.pet).\n\n* um\n  - dentro\n3. três\n- [ ] falta\n- [x] feito\n> citação\n\n---\n\n| Plano |  Valor |\n|---|:--:|\n| Base | **10** |\n|  | vazio |\n\n```text\nProjeto\n └── # não é título\n\n    * nem lista\n```\n\n2*3*4 e nome_do_arquivo ficam iguais";

describe("documento da base de conhecimento", () => {
  const dir = join(__dirname, "../docs");
  const texts: [string, string][] = [["exemplo", SAMPLE], ["quebra do Windows", "# A\r\n\r\n* b\r\n"], ["bloco sem fim", "```\n# a"], ...readdirSync(dir).filter((name) => name.endsWith(".md")).map((name): [string, string] => [name, readFileSync(join(dir, name), "utf8")])];
  it.each(texts)("abrir e sair não muda nem uma letra: %s", (_name, text) => {
    const { editor, save } = open(text);
    act(() => { editor.focus(); editor.blur(); });
    expect(markdownFromEditor(editor)).toBe(text.replace(/\n+$/, ""));
    expect(save).not.toHaveBeenCalled();
  });

  it("nenhum símbolo do markdown aparece no texto", () => {
    const { editor } = open(SAMPLE);
    const lines = [...editor.children].map((line) => line.textContent);
    expect(lines).toContain("Título");
    expect(lines).toContain("Objetivo");
    expect(lines).toContain("um");
    expect(lines).toContain("Texto com negrito, itálico, outro, código e site.");
    expect(lines).toContain(" └── # não é título");
    expect(lines.at(-1)).toBe("2*3*4 e nome_do_arquivo ficam iguais");
    expect(editor.querySelectorAll(".md-row .md-cell")).toHaveLength(6);
  });

  it("quem só lê vê o mesmo desenho", () => {
    const { editor } = open(SAMPLE);
    const edited = [...editor.children].map((line) => line.className + "|" + line.textContent);
    act(() => root?.unmount());
    const read = [...show(<DocText text={SAMPLE} />).firstElementChild!.children].map((line) => line.className + "|" + line.textContent);
    expect(read).toEqual(edited);
  });

  it("link que não é http continua texto", () => {
    expect(show(<DocText text="[x](javascript:alert(1))" />).querySelector("a")).toBeNull();
  });

  it("apagar no começo tira a marcação, e Enter na linha vazia sai da lista", () => {
    const { editor, save } = open("## Oi\n* um\n* ");
    editor.focus();
    caret(editor.children[0].firstChild!);
    key(editor, "Backspace");
    expect(save).toHaveBeenLastCalledWith("Oi\n* um\n* ");
    caret(editor.children[2]);
    key(editor, "Enter");
    expect(markdownFromEditor(editor)).toBe("Oi\n* um");
  });

  it("Enter na tabela cria uma linha com as mesmas colunas", () => {
    const { editor, save } = open("| a | b |\n|---|---|\n| c | d |");
    editor.focus();
    caret(editor.children[2].firstChild!.firstChild!);
    key(editor, "Enter");
    expect(save).toHaveBeenLastCalledWith("| a | b |\n|---|---|\n| c | d |\n|  |  |");
  });

  it("markdown colado já entra formatado, no lugar do cursor", () => {
    const { editor, save } = open("antes depois");
    editor.focus();
    caret(editor.firstChild!.firstChild!, 6);
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { files: [], getData: () => "\n# Novo\r\n* item\n" } });
    act(() => { editor.dispatchEvent(event); });
    expect(save).toHaveBeenLastCalledWith("antes \n# Novo\n* item\ndepois");
    expect([...editor.children].map((line) => line.textContent)).toEqual(["antes ", "Novo", "item", "depois"]);
    expect(window.getSelection()?.anchorNode?.textContent).toBe("depois");
    expect(window.getSelection()?.anchorOffset).toBe(0);
  });
});

describe("prévia da conversa", () => {
  it("mostra o negrito sem asterisco e sem criar link", () => {
    const host = show(<Glance text="*Sofi · secretária executiva:* Olá, veja https://vizantu.pet" />);
    expect(host.textContent).toBe("Sofi · secretária executiva: Olá, veja https://vizantu.pet");
    expect(host.querySelector("strong")?.textContent).toBe("Sofi · secretária executiva:");
    expect(host.querySelector("a")).toBeNull();
  });
  it("não deixa asterisco solto quando o texto guardado foi cortado", () => {
    expect(show(<Glance text={("Olá *tudo bem* " + "a ".repeat(60) + "e uma *compra negada no cartão").padEnd(160, "x")} />).textContent).not.toContain("*");
  });
  it("conta e asterisco de verdade ficam", () => {
    expect(show(<Glance text="2 * 3 = 6" />).textContent).toBe("2 * 3 = 6");
  });
});
