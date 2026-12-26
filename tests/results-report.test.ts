import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildResultsPdf } from "../src/lib/results/report-pdf";
import type { ResultsReport } from "../src/lib/results/types";

const asset = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../public/${path}`, import.meta.url))).toString("base64");
const assets = {
  logo: asset("brand/vizantu-pdf.png"),
  regular: asset("fonts/vizantu-pdf-regular.ttf"),
  semibold: asset("fonts/vizantu-pdf-semibold.ttf"),
};

const report: ResultsReport = {
  period: "Setembro de 2026",
  intro:
    "O mês fechou com crescimento de alcance e de contatos. O carrossel de bastidores foi o conteúdo com mais salvamentos.",
  kpis: [
    { label: "Alcance", value: "128.400", delta: "+22% vs. agosto", trend: "up" },
    { label: "Novos seguidores", value: "1.312", delta: "+9%", trend: "up" },
    { label: "Contatos", value: "86", delta: "-4%", trend: "down" },
    { label: "Investimento", value: "R$ 2.400,00" },
  ],
  sections: [
    {
      title: "Instagram",
      eyebrow: "Orgânico",
      summary: "Reels puxaram o alcance; carrosséis puxaram os salvamentos.",
      metrics: [
        { label: "Alcance", value: "96.200", delta: "+18%", trend: "up" },
        { label: "Engajamento", value: "5,4%", delta: "+0,6 p.p.", trend: "up" },
        { label: "Salvamentos", value: "1.840" },
        { label: "Visitas ao perfil", value: "7.310", delta: "-2%", trend: "down" },
      ],
      bars: {
        title: "ALCANCE POR CONTEÚDO",
        items: [
          { label: "Reels: bastidores do show", value: 31200, display: "31.200" },
          { label: "Carrossel: agenda", value: 18400, display: "18.400" },
          { label: "Stories", value: 9100, display: "9.100" },
        ],
      },
      highlights: [
        "Reels com gancho nos três primeiros segundos seguraram mais a audiência.",
        "Publicações às terças e quintas tiveram o melhor desempenho.",
      ],
    },
    {
      title: "Meta Ads",
      eyebrow: "Mídia paga",
      table: {
        columns: ["Campanha", "Investimento", "Resultados", "Custo por resultado"],
        rows: [
          ["Captação de contatos", "R$ 1.500,00", "62", "R$ 24,19"],
          ["Reconhecimento", "R$ 900,00", "74.000", "R$ 12,16 / mil"],
        ],
      },
    },
  ],
  nextSteps: ["Dobrar a frequência de Reels de bastidores.", "Testar um novo criativo na campanha de captação."],
  notes: ["Fonte: Meta Business Suite e Gerenciador de Anúncios, de 01/09 a 30/09/2026."],
};

import type { ProjectResult } from "@/lib/results/types";
import { reports as monthlyReports } from "@/app/design-system/os/client-sample";
describe("PDF do relatório de resultados", () => {
  it("exporta os dois meses com detalhamento por canal, atendimento e plano de ação", () => {
    for (const r of monthlyReports("pet-0")) {
      const { pdf } = buildResultsPdf({ clientName: "Casa Caramelo", title: r.title, report: r.report, assets });
      expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
      expect(r.report.sections.some((section) => section.conversations?.length === 2)).toBe(true);
      expect(r.report.sections.filter((section) => section.table)).toHaveLength(2);
    }
  });
  it("gera o documento com o cliente, o período e o nome de arquivo certos", () => {
    const { pdf, filename } = buildResultsPdf({
      clientName: "Sanfér Produções",
      title: "Relatório de resultados",
      report,
      assets,
    });
    expect(filename).toBe("vizantu-resultados-sanfer-producoes-setembro-de-2026.pdf");
    expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    expect(pdf.output().length).toBeGreaterThan(20_000);
  });

  // Um relatório simples, só com uma seção de texto, também precisa sair.
  it("aceita o relatório mínimo", () => {
    const { pdf } = buildResultsPdf({
      clientName: "Cliente",
      title: "Relatório de resultados",
      report: { period: "Outubro de 2026", sections: [{ title: "Instagram", summary: "Mês de estreia." }] },
      assets,
    });
    expect(pdf.getNumberOfPages()).toBe(1);
  });

  it("pagina um relatório longo sem cortar conteúdo", () => {
    const many: ResultsReport = {
      ...report,
      sections: Array.from({ length: 8 }, (_, index) => ({ ...report.sections[0], title: `Canal ${index + 1}` })),
    };
    expect(
      buildResultsPdf({
        clientName: "Cliente",
        title: "Relatório de resultados",
        report: many,
        assets,
      }).pdf.getNumberOfPages(),
    ).toBeGreaterThan(2);
  });

  it("aceita alertas, comparação com destaque e imagens em mais colunas", () => {
    const pixel = {
      data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      width: 1,
      height: 1,
    };
    const full: ResultsReport = {
      period: "Campanha 2026",
      sections: [
        {
          title: "Resultado nas urnas",
          bars: {
            items: [
              { label: "Concorrente", value: 200 },
              { label: "Cliente", value: 100, highlight: true },
            ],
          },
          highlights: ["Aprendizado"],
          highlightsTitle: "Aprendizados",
          alerts: [
            { tag: "Alerta vermelho", title: "Verba de anúncios travada", detail: "O repasse não chegou a tempo." },
          ],
          images: [{ url: "a" }, { url: "b" }, { url: "c" }],
          imageColumns: 3,
        },
      ],
    };
    const { pdf } = buildResultsPdf({
      clientName: "Cliente",
      title: "Relatório de resultados",
      report: full,
      assets,
      images: { a: pixel, b: pixel, c: pixel },
    });
    expect(pdf.getNumberOfPages()).toBe(1);
  });

  // O mesmo gerador serve a um tutorial: rótulos próprios e mensagens em cartões.
  it("aceita rótulos próprios e trechos de destaque", () => {
    const tutorial: ResultsReport = {
      period: "Outubro de 2026",
      labels: { header: "Tutorial", period: "Versão", notes: "Sobre este tutorial" },
      sections: [
        {
          title: "Etapa 1",
          callouts: [
            {
              tag: "Mensagem pronta",
              title: "Perfeito! O sistema atende a sua empresa.",
              detail: "O trecho em destaque não pode mudar.",
            },
          ],
        },
      ],
    };
    const { pdf } = buildResultsPdf({ clientName: "Cliente", title: "Tutorial", report: tutorial, assets });
    expect(pdf.getNumberOfPages()).toBe(1);
  });

  // Emoji desenhado entra como imagem; o que não veio some sem quebrar o PDF.
  it("aceita emoji nas mensagens dos cartões", () => {
    const pixel = {
      data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      width: 1,
      height: 1,
    };
    const withEmoji: ResultsReport = {
      period: "Outubro de 2026",
      sections: [
        { title: "Etapa 1", callouts: [{ tag: "Mensagem", title: "Combinado! ✅ Sua demo ficou agendada. 🚀" }] },
      ],
    };
    expect(() =>
      buildResultsPdf({ clientName: "Cliente", title: "Tutorial", report: withEmoji, assets, emoji: { "✅": pixel } }),
    ).not.toThrow();
  });

  it("cria um campo digitável com o texto da mensagem, sem o emoji", () => {
    const editable: ResultsReport = {
      period: "Outubro de 2026",
      sections: [
        {
          title: "Etapa 1",
          callouts: [{ tag: "Mensagem", title: "Combinado! ✅ Nosso encontro ficou marcado.", editable: true }],
        },
      ],
    };
    const output = buildResultsPdf({ clientName: "Cliente", title: "Tutorial", report: editable, assets }).pdf.output();
    expect(output).toContain("/FT /Tx");
    // O campo precisa ser um dicionário simples: gravado como fluxo
    // comprimido, o Chrome não o reconhece e o campo não fica editável.
    expect(output).toMatch(/\/Subtype \/Widget\s+\/AP <<\/N \d+ 0 R>>\s+>>\s+endobj/);
    expect(output).toContain("Combinado! Nosso encontro ficou marcado.");
  });

  // Conversa de exemplo no lugar de print: desenhada pelo próprio PDF.
  it("desenha conversas de exemplo lado a lado, sem emoji", () => {
    const chat: ResultsReport = {
      period: "Outubro de 2026",
      sections: [
        {
          title: "Atendimento",
          conversations: [
            {
              title: "Como está",
              tone: "bad",
              messages: [
                { from: "client", text: "Vocês fazem entrega?" },
                { from: "store", text: "Nossa entrega é terceirizada e cobram uma taxa de 8,00" },
                { from: "note", text: "A cliente desistiu" },
              ],
            },
            {
              title: "Como deveria ser",
              tone: "good",
              caption: "Primeiro o sim, depois o valor.",
              messages: [
                { from: "client", text: "Vocês fazem entrega?" },
                { from: "store", text: "Fazemos sim! 😊 Me fala o que você precisa que eu já separo." },
              ],
            },
          ],
        },
      ],
    };
    const { pdf } = buildResultsPdf({ clientName: "Cliente", title: "Auditoria", report: chat, assets });
    expect(pdf.getNumberOfPages()).toBe(1);
  });

  it("desenha fluxogramas com até cinco etapas e ignora o vazio", () => {
    const flow: ResultsReport = {
      period: "Outubro de 2026",
      sections: [
        {
          title: "O que está rodando hoje",
          flows: [
            {
              title: "Campanha de WhatsApp",
              tag: "R$ 25/dia · R$ 750/mês",
              steps: [
                { label: "Anúncio", detail: "Stories e feed" },
                { label: "WhatsApp" },
                { label: "Consulta", detail: "Agendada pela secretária" },
              ],
            },
            { steps: Array.from({ length: 7 }, (_, index) => ({ label: `Etapa ${index + 1}` })) },
            { title: "Vazio", steps: [] },
          ],
        },
      ],
    };
    const { pdf } = buildResultsPdf({ clientName: "Cliente", title: "Relatório de resultados", report: flow, assets });
    expect(pdf.getNumberOfPages()).toBe(1);
  });

  it("ignora a imagem que não foi carregada em vez de quebrar", () => {
    const withImage: ResultsReport = {
      period: "Outubro de 2026",
      sections: [{ title: "Instagram", images: [{ url: "https://exemplo.com/print.png", caption: "Melhor post" }] }],
    };
    expect(() =>
      buildResultsPdf({ clientName: "Cliente", title: "Relatório de resultados", report: withImage, assets }),
    ).not.toThrow();
  });

  it("deitado, cada seção abre uma página e os gatilhos entram no documento", () => {
    const funnel = funnelPresentation("pet-0");
    const landscape = buildResultsPdf({ clientName: "Casa Caramelo", title: funnel.title, report: funnel.report, assets }).pdf;
    expect(Math.round(landscape.internal.pageSize.getWidth())).toBe(297);
    expect(landscape.getNumberOfPages()).toBe(funnel.report.sections.length);
    const portrait = buildResultsPdf({
      clientName: "Casa Caramelo",
      title: funnel.title,
      report: { ...funnel.report, orientation: undefined },
      assets,
    }).pdf;
    expect(Math.round(portrait.internal.pageSize.getWidth())).toBe(210);
  });

  it("não perde gatilhos quando a lista passa de uma página", () => {
    const triggers = Array.from({ length: 24 }, (_, index) => ({
      stage: `Etapa ${index + 1}`,
      phrase: "Posso confirmar?",
      message: "Sua consulta é amanhã. **Posso confirmar?** Se precisar, trocamos o horário por aqui mesmo.",
    }));
    const { pdf } = buildResultsPdf({
      clientName: "Cliente",
      title: "Funil",
      report: { period: "Dezembro de 2026", sections: [{ title: "Gatilhos", triggers }] },
      assets,
    });
    expect(pdf.getNumberOfPages()).toBeGreaterThan(2);
  });
});

// Apresentação deitada: cada seção abre uma página.
function funnelPresentation(id: string): ProjectResult {
  return {
    id: "funil",
    projectId: id,
    title: "Funil de atendimento",
    createdAt: "2026-10-15",
    report: {
      period: "Dezembro de 2026",
      orientation: "landscape",
      labels: { header: "Apresentação" },
      intro: "Quatro momentos da conversa e a frase que leva a família ao próximo passo.",
      sections: [
        {
          eyebrow: "WhatsApp e recepção",
          title: "O caminho até a consulta",
          flows: [
            {
              steps: [
                { label: "Primeiro contato", detail: "Entender o pet" },
                { label: "Interesse", detail: "Explicar a consulta" },
                { label: "Agendamento", detail: "Oferecer dois horários" },
                { label: "Confirmação", detail: "Lembrar na véspera" },
              ],
            },
          ],
        },
        {
          eyebrow: "Frases-gatilho",
          title: "O que dizer em cada etapa",
          triggers: [
            {
              stage: "Primeiro contato",
              phrase: "Me conta do seu pet",
              message: "Oi! Que bom falar com você 🐾 **Me conta do seu pet**: qual o nome e a idade dele?",
            },
            {
              stage: "Interesse",
              phrase: "O que está incluído",
              message:
                "A consulta fica em R$ 180. **O que está incluído**: avaliação completa, pesagem e revisão da carteirinha de vacinas.",
            },
            {
              stage: "Agendamento",
              phrase: "Qual horário é melhor?",
              message: "Amanhã temos 9h ou 15h com a veterinária. **Qual horário é melhor?**",
            },
            {
              stage: "Confirmação",
              phrase: "Posso confirmar?",
              message: "Sua consulta é amanhã às 15h ✅ **Posso confirmar?** Traga a carteirinha de vacinação.",
            },
          ],
        },
      ],
    },
  };
}
