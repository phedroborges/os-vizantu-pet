"use client";

import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { docLines, docParts, lineClass, type DocLine } from "@/lib/markdown-doc";

// O navegador é dono dos nós editáveis durante a digitação. Recriá-los a cada
// input (ou usar o texto como key) quebra seleção, desfazer e teclas de acento.
function renderEditor(root: HTMLElement, markdown: string) {
  const fragment = document.createDocumentFragment();
  for (const line of markdown.split("\n")) {
    const block = document.createElement("div");
    const heading = line.match(/^###\s*(.*)$/);
    if (heading) {
      block.className = "live-markdown-heading";
      block.dataset.mdHeading = "3";
    }
    const text = heading ? heading[1] : line;
    for (const part of text.split(/(\*\*[^*\n]+\*\*)/g)) {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        const strong = document.createElement("strong");
        strong.textContent = part.slice(2, -2);
        block.append(strong);
      } else {
        block.append(document.createTextNode(part));
      }
    }
    if (!text) block.append(document.createElement("br"));
    fragment.append(block);
  }
  root.replaceChildren(fragment);
}

/* Documento da base: títulos, listas, tabela e código. O começo de cada linha fica
   guardado no próprio bloco, e a leitura devolve exatamente o que estava escrito. */
function fillInline(parent: HTMLElement, text: string) {
  for (const part of docParts(text)) {
    if (part.type === "text") { parent.append(document.createTextNode(part.text)); continue; }
    const node = document.createElement(part.type === "link" ? "a" : part.type);
    if (part.type === "link") { node.dataset.mdHref = part.href; node.setAttribute("href", part.href!); node.title = "Segure Cmd ou Ctrl e clique para abrir"; }
    else node.dataset.mdWrap = part.wrap;
    if (part.type === "strong" || part.type === "em") fillInline(node, part.text);
    else node.textContent = part.text;
    parent.append(node);
  }
}

function plain(block: HTMLElement) {
  for (const name of Object.keys(block.dataset)) delete block.dataset[name];
  block.removeAttribute("style");
  block.className = "md-line md-text";
}

function dress(block: HTMLElement, line: DocLine) {
  plain(block);
  block.className = lineClass(line);
  block.dataset.mdKind = line.kind;
  if (line.prefix) block.dataset.mdPrefix = line.prefix;
  if (line.mark) block.dataset.mark = line.mark;
  if (line.depth) block.style.setProperty("--depth", String(line.depth));
}

function fillCells(block: HTMLElement, cells: string[]) {
  block.dataset.mdRow = cells[0];
  block.dataset.mdTail = cells[cells.length - 1];
  block.replaceChildren(...cells.slice(1, -1).map((cell) => {
    const node = document.createElement("span");
    const text = cell.trim();
    node.className = "md-cell";
    node.dataset.mdCell = cell.slice(0, cell.length - cell.trimStart().length);
    node.dataset.mdAfter = text ? cell.slice(cell.trimEnd().length) : "";
    if (text) fillInline(node, text); else node.append(document.createElement("br"));
    return node;
  }));
}

function renderDoc(root: HTMLElement, markdown: string) {
  root.replaceChildren(...docLines(markdown).map((line) => {
    const block = document.createElement("div");
    dress(block, line);
    if (line.cells) fillCells(block, line.cells);
    else if (!line.text) block.append(document.createElement("br"));
    else if (line.kind === "code") block.textContent = line.text;
    else fillInline(block, line.text);
    return block;
  }));
}

function caretBlock(root: HTMLElement) {
  const selection = window.getSelection();
  let node = selection?.anchorNode ?? null;
  if (!node || !root.contains(node)) return null;
  while (node && node.parentNode !== root) node = node.parentNode;
  return node instanceof HTMLElement ? node : null;
}

function caretAt(node: Node, offset = 0) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function atStart(block: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.isCollapsed || !selection.anchorNode) return false;
  const range = document.createRange();
  range.selectNodeContents(block);
  range.setEnd(selection.anchorNode, selection.anchorOffset);
  return !range.toString();
}

/** Enter continua a lista e a tabela; Enter na linha vazia, ou apagar no começo, tira a marcação. */
function docKey(root: HTMLElement, event: KeyboardEvent) {
  const block = caretBlock(root);
  if (!block || event.nativeEvent.isComposing) return false;
  const { mdKind: kind = "text", mdRow } = block.dataset;
  if (event.key === "Enter" && mdRow !== undefined) {
    const cells = [mdRow, ...[...block.children].map(() => "  "), block.dataset.mdTail ?? ""];
    const next = document.createElement("div");
    dress(next, { kind: "row", prefix: "", text: "" });
    fillCells(next, cells);
    const split = block.nextElementSibling instanceof HTMLElement && block.nextElementSibling.dataset.mdKind === "split" ? block.nextElementSibling : block;
    split.after(next);
    caretAt(next.firstElementChild ?? next);
    return true;
  }
  const leaves = event.key === "Enter" ? ["bullet", "number", "task", "quote"].includes(kind) && !block.textContent : event.key === "Backspace" && Boolean(block.dataset.mdPrefix) && !["open", "close", "split"].includes(kind) && atStart(block);
  if (!leaves || event.shiftKey) return false;
  plain(block);
  return true;
}

/** O navegador copia a linha de cima no Enter; aqui a nova linha vira o que faz sentido. */
function afterEnter(root: HTMLElement) {
  const block = caretBlock(root);
  const before = block?.previousElementSibling;
  if (!block || !(before instanceof HTMLElement)) return;
  const { mdKind: kind, mdPrefix: prefix = "" } = block.dataset;
  if (kind === "heading" || kind === "rule" || kind === "close" || kind === "split") plain(block);
  if (kind === "open") dress(block, { kind: "code", prefix: "", text: "" });
  if (kind === "number") {
    const mark = prefix.trim().replace(/\d+/, (number) => String(Number(number) + 1));
    block.dataset.mdPrefix = prefix.replace(/\d+[.)]/, mark);
    block.dataset.mark = mark;
  }
  if (kind === "task") { block.dataset.mdPrefix = prefix.replace(/\[[xX]\]/, "[ ]"); block.classList.remove("is-done"); }
}

/** "# ", "- " e "1. " no começo de uma linha comum já viram título e lista. */
function shortcut(root: HTMLElement) {
  const block = caretBlock(root);
  if (!block || block.childElementCount || !/^(?:text)?$/.test(block.dataset.mdKind ?? "")) return;
  const typed = (block.textContent ?? "").replace(/\u00a0/g, " ");
  if (!/^(?:#{1,6}|[-*+]|\d+[.)]|>) $/.test(typed)) return;
  dress(block, docLines(typed)[0]);
  block.replaceChildren(document.createElement("br"));
  caretAt(block);
}

const CARET = "\ue000";
function pasteDoc(root: HTMLElement, text: string) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !root.contains(selection.anchorNode)) return;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  range.insertNode(document.createTextNode(CARET));
  renderDoc(root, markdownFromEditor(root).replace(CARET, () => text.replace(/\r\n?/g, "\n") + CARET));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.textContent!.indexOf(CARET);
    if (at < 0) continue;
    node.textContent = node.textContent!.replace(CARET, "");
    const home = node.parentElement!;
    if (node.textContent) caretAt(node, at); else { home.replaceChildren(document.createElement("br")); caretAt(home); }
  }
  for (const block of root.querySelectorAll<HTMLElement>("[data-md-prefix]")) block.dataset.mdPrefix = block.dataset.mdPrefix!.replace(CARET, "");
}

function serializeElement(node: HTMLElement): string {
  const { mdRow, mdCell, mdWrap, mdHref, mdPrefix, mdHeading } = node.dataset;
  if (mdRow !== undefined) return `${mdRow}|${[...node.children].map((cell) => serializeElement(cell as HTMLElement)).join("|")}|${node.dataset.mdTail ?? ""}`;
  const content = serializeChildren(node);
  if (mdCell !== undefined) return mdCell + content.replace(/\n/g, " ") + (node.dataset.mdAfter ?? "");
  if (mdPrefix !== undefined) return mdPrefix + content;
  if (mdWrap !== undefined) return content ? mdWrap + content + mdWrap : "";
  if (mdHref !== undefined) return content ? `[${content}](${mdHref})` : "";
  return mdHeading ? `### ${content}` : /^(STRONG|B)$/.test(node.tagName) ? `**${content}**` : content;
}

function serializeChildren(parent: Node): string {
  let text = "";
  let previousWasBlock = false;
  [...parent.childNodes].forEach((node, index, nodes) => {
    const block = node instanceof HTMLElement && /^(DIV|P)$/.test(node.tagName);
    if (index > 0 && (previousWasBlock || (block && !text.endsWith("\n")))) text += "\n";
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent || "";
    else if (node instanceof HTMLElement) {
      if (node.tagName === "BR") {
        // O último BR só sustenta a linha do cursor em alguns navegadores.
        if (index < nodes.length - 1) text += "\n";
      } else {
        text += serializeElement(node);
      }
    }
    previousWasBlock = block;
  });
  return text;
}

export function markdownFromEditor(root: HTMLElement) {
  return serializeChildren(root).replace(/\n+$/, "");
}

function selectionOffset(root: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !root.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0).cloneRange();
  range.selectNodeContents(root);
  range.setEnd(selection.anchorNode!, selection.anchorOffset);
  return range.toString().length;
}

function restoreSelection(root: HTMLElement, requested: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = requested;
  let node = walker.nextNode();
  while (node) {
    const length = node.textContent?.length || 0;
    if (remaining <= length) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }
    remaining -= length;
    node = walker.nextNode();
  }
  const range = document.createRange();
  range.selectNodeContents(root);
  range.collapse(false);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
}

function updatePlaceholder(root: HTMLElement) {
  root.classList.toggle("is-empty", !root.textContent && !markdownFromEditor(root));
}

export function LiveMarkdownEditor({ value, onChange, onFiles, placeholder, className, doc = false }: {
  value: string;
  onChange: (value: string) => void;
  onFiles?: (files: File[]) => void;
  placeholder?: string;
  className?: string;
  /** Documento completo: reconhece todos os títulos, listas, tabela e código. */
  doc?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const lastEmitted = useRef<string | undefined>(undefined);
  const render = doc ? renderDoc : renderEditor;

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || composing.current) return;
    if (value !== lastEmitted.current) {
      const caret = document.activeElement === root ? selectionOffset(root) : null;
      render(root, value);
      lastEmitted.current = value;
      if (caret !== null) restoreSelection(root, caret);
    }
    updatePlaceholder(root);
  }, [value, className, render]);

  function emit(root: HTMLElement) {
    updatePlaceholder(root);
    const next = markdownFromEditor(root);
    // Linha vazia no fim não conta: só abrir e sair não pode salvar nada.
    if (next === lastEmitted.current?.replace(/\n+$/, "")) return;
    lastEmitted.current = next;
    onChange(next);
  }

  return (
    <div
      ref={ref}
      className={`${className || ""} live-markdown-editor${doc ? " md-doc" : ""}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      data-placeholder={placeholder || ""}
      onPaste={(event) => {
        const files = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
        if (doc && !files.length) {
          event.preventDefault();
          pasteDoc(event.currentTarget, event.clipboardData.getData("text/plain"));
          emit(event.currentTarget);
        }
        if (!files.length) return;
        event.preventDefault();
        onFiles?.(files);
      }}
      onKeyDown={doc ? (event) => {
        if (!docKey(event.currentTarget, event)) return;
        event.preventDefault();
        emit(event.currentTarget);
      } : undefined}
      onClick={doc ? (event) => {
        const link = (event.target as HTMLElement).closest<HTMLElement>("a[data-md-href]");
        if (link && (event.metaKey || event.ctrlKey)) window.open(link.dataset.mdHref, "_blank", "noopener,noreferrer");
      } : undefined}
      onDrop={(event) => {
        const files = [...event.dataTransfer.files].filter((file) => file.type.startsWith("image/"));
        if (!files.length) return;
        event.preventDefault();
        onFiles?.(files);
      }}
      onDragOver={(event) => { if ([...event.dataTransfer.types].includes("Files")) event.preventDefault(); }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={(event) => {
        composing.current = false;
        emit(event.currentTarget);
      }}
      onInput={(event) => {
        updatePlaceholder(event.currentTarget);
        // Acentos/IME só chegam ao autosave depois de a composição terminar.
        if (composing.current || (event.nativeEvent as InputEvent).isComposing) return;
        const { inputType, data } = event.nativeEvent as InputEvent;
        if (doc && inputType === "insertParagraph") afterEnter(event.currentTarget);
        if (doc && inputType === "insertText" && data === " ") shortcut(event.currentTarget);
        emit(event.currentTarget);
      }}
      onBlur={(event) => {
        if (composing.current) return;
        emit(event.currentTarget);
        // Formata marcações novas ao sair; nunca reconstrói o texto enquanto
        // a pessoa escreve, seleciona ou usa o histórico nativo de desfazer.
        render(event.currentTarget, markdownFromEditor(event.currentTarget));
        updatePlaceholder(event.currentTarget);
      }}
    />
  );
}
