// @vitest-environment jsdom
// isEditing lê o elemento focado, então este arquivo precisa de DOM. Os
// demais testes do projeto rodam em node e continuam assim.

import { describe, expect, it } from "vitest";
import { isEditing } from "../src/lib/use-live-refresh";

function element(tag: string, contentEditable = false): Element {
  const node = document.createElement(tag);
  if (contentEditable) node.setAttribute("contenteditable", "true");
  // jsdom não deriva isContentEditable do atributo, então travamos aqui.
  Object.defineProperty(node, "isContentEditable", { value: contentEditable });
  return node;
}

describe("trava de digitação", () => {
  // O motivo de existir: revalidar a árvore embaixo do cursor enquanto a
  // pessoa escreve é desconfortável, e o autosave do guia do cliente dura
  // 700ms, então a janela de digitação é real.
  it("adia enquanto o foco está em campo de texto", () => {
    expect(isEditing(element("input"))).toBe(true);
    expect(isEditing(element("textarea"))).toBe(true);
    expect(isEditing(element("select"))).toBe(true);
    expect(isEditing(element("div", true))).toBe(true);
  });

  it("não adia fora de campo de texto", () => {
    expect(isEditing(element("div"))).toBe(false);
    expect(isEditing(element("button"))).toBe(false);
    expect(isEditing(element("a"))).toBe(false);
  });

  it("não quebra sem elemento focado", () => {
    expect(isEditing(null)).toBe(false);
  });
});
