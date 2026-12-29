import { describe, expect, it } from "vitest";
import { asLink, hardPunctuation, plainScript, plainText, referenceLeftover, referenceLinks, scriptIntruders, titleWithoutClient } from "../src/lib/content-fields";
import { parseDescription, patchDescription } from "../src/lib/description-sections";

describe("texto simples", () => {
  it("tira a marcação e mantém o texto, a lista e a imagem", () => {
    expect(plainText("## Título\n**Negrito** e *itálico* com `código`\n---\n* item\n> citação\n![](https://x.example/a.png)"))
      .toBe("Título\nNegrito e itálico com código\n\n- item\ncitação\n![](https://x.example/a.png)");
    expect(plainText("| Fala | Tempo |\n|---|---|\n| Oi | 3s |")).toBe("Fala | Tempo\nOi | 3s");
    expect(plainText("[Guia](https://x.example/guia)")).toBe("Guia: https://x.example/guia");
  });
  it("não mexe em conta, preço nem nome com traço baixo", () => {
    for (const text of ["2 * 3 * 4", "10% * em 2x", "arquivo_final_v2", "#adoção", "R$ 10,00 - R$ 20,00"]) expect(plainText(text)).toBe(text);
  });
});

describe("referência", () => {
  it("separa os links do que foi escrito em volta", () => {
    const text = "- Vídeo da feira: https://x.example/a\n[Post](https://y.example/b)\nhttps://x.example/a\nManual da marca, página 3";
    expect(referenceLinks(text)).toEqual(["https://x.example/a", "https://y.example/b"]);
    expect(referenceLeftover(text)).toBe("Vídeo da feira\nPost\nManual da marca, página 3");
    expect(referenceLeftover("https://x.example/a\nhttps://y.example/b")).toBe("");
    expect(referenceLinks(undefined)).toEqual([]);
  });
  it("só aceita endereço de verdade", () => {
    expect(asLink("instagram.com/p/x")).toBe("https://instagram.com/p/x");
    for (const text of ["reunião de ontem", "javascript:alert(1)", "https://", "Manual", ""]) expect(asLink(text)).toBeNull();
  });
});

describe("roteiro", () => {
  it("aponta o que é instrução e deixa passar a fala", () => {
    expect(scriptIntruders("Você sabia que gato também sente frio?\nNa tela: gato no sofá\nCENA 2\n[corta para a loja]\n0-3s abertura\nVisual: fundo claro")).toHaveLength(5);
    expect(scriptIntruders("Slide 1\nTítulo: Seu gato sente frio?\nTexto: Veja três sinais.\nÀs 10:30 a gente abre.\nImagem boa vende mais.")).toEqual([]);
    expect(plainScript("Fala: **Oi**, tudo bem?\nNarração: Vem ver.")).toBe("Oi, tudo bem?\nVem ver.");
  });
});

it("linguagem fácil: aponta a pontuação que o público não usa e poupa a marca interna", () => {
  expect(hardPunctuation("Não pega só filhote — adulto também\nDois sinais: tosse e coceira\nTosse; coceira\nVacina em dia - sempre\nSlide 2: Título: Atenção: leia\nImportante: vacine")).toHaveLength(6);
  expect(hardPunctuation("Slide 1 (capa): Seu gato sente frio?\nCTA: Chama a gente\nCliente: Posso entrar?\nFuncionário 1: Pode!\nAna: Oi!\nAna: Tudo bem?\nÀs 10:30 a gente abre.\n- Ração\nComigo-ninguém-pode\nhttps://x.example/a:b :)")).toEqual([]);
});

describe("campos dentro da descrição", () => {
  it("reconhece os títulos do jeito que uma IA costuma escrever", () => {
    expect(parseDescription("## Direcionamento\ngravar na loja\n### Roteiro\n**Oi**, gente\n**Legenda:**\nVem")).toMatchObject({ livre: "", direcionamento: "gravar na loja", roteiro: "Oi, gente", legenda: "Vem" });
  });
  it("troca só o campo enviado", () => {
    const next = patchDescription("**Direcionamento**\ngravar\n\n**Roteiro**\nantigo\n\n**Referência**\nhttps://x.example", { roteiro: "novo" });
    expect(parseDescription(next)).toMatchObject({ direcionamento: "gravar", roteiro: "novo", referencia: "https://x.example" });
  });
});

it("título não leva o nome do cliente, mas mantém outro complemento", () => {
  const cases: [string, string, string][] = [
    ["S4 · Agenda da semana 25/01 | Estúdio", "Estúdio Produções", "S4 · Agenda da semana 25/01"],
    ["Voto na praça | Dr. Silva", "Campanha do Dr Silva", "Voto na praça"],
    ["E15 · Feliz Natal | Silva", "Dra Silva", "E15 · Feliz Natal"],
    ["C1 · Ração - Casa do Bicho", "Casa do Bicho", "C1 · Ração"],
    ["V1 · Tema | Convite | Casa do Bicho |", "Casa do Bicho", "V1 · Tema | Convite"],
    ["V3 · Convite gravado | Carreata", "Campanha do Dr Silva", "V3 · Convite gravado | Carreata"],
    ["I2 · Placa | Produções", "Estúdio Produções", "I2 · Placa | Produções"],
    ["E1 · Reforma | Casa", "Casa do Bicho", "E1 · Reforma | Casa"],
    ["E1 · | Casa do Bicho", "Casa do Bicho", "E1 · | Casa do Bicho"],
    ["V2 · Pré-natal do pet", "Casa do Bicho", "V2 · Pré-natal do pet"],
  ];
  for (const [title, client, clean] of cases) expect(titleWithoutClient(title, client)).toBe(clean);
});
