import { previewFor } from "./ad-media";
import type { ServiceReview } from "../service/review";
import type { ProjectResult, ResultsSection } from "./types";
import { trafficMoney, type TrafficMonth } from "./traffic";
import { bestSeller, stars } from "../service/review";

export type ReportPart = "tudo" | "fisico" | "trafego" | "equipe";
const money = (n: number | null) =>
  n === null ? "Sem valor" : (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const qty = (n: number) => n.toLocaleString("pt-BR");
export function takeaways(r: ServiceReview, t: TrafficMonth, part: ReportPart) {
  const lost = [...r.lost].sort((a, b) => b.count - a.count)[0];
  const gap = r.criteria.filter((c) => c.of > c.met).sort((a, b) => b.of - b.met - (a.of - a.met))[0];
  const points = [];
  if (part === "trafego" || part === "tudo")
    points.push({
      title: "Tráfego",
      text:
        qty(t.buyers.people) +
        " compradores após o clique, " +
        t.buyers.fresh +
        " novos. Há valor registrado em " +
        t.buyers.priced +
        " de " +
        t.buyers.sales +
        " vendas.",
    });
  const best = bestSeller(r);
  if (part !== "trafego" && best)
    points.push({
      title: "Melhor do mês",
      text:
        best.name +
        " · " +
        stars(best.grade).toLocaleString("pt-BR") +
        " de 5 em " +
        best.conversations +
        " conversas avaliadas.",
    });
  if (part !== "trafego" && part !== "equipe" && lost)
    points.push({
      title: "Principal perda",
      text: lost.label + " · " + lost.count + " atendimentos. " + (lost.fix ?? ""),
    });
  if (part !== "trafego" && gap)
    points.push({
      title: "Prioridade da equipe",
      text:
        gap.label === "Se apresentou pelo nome"
          ? "A equipe não se apresentou pelo nome em " + (gap.of - gap.met) + " de " + gap.of + " avaliações."
          : gap.label + " · faltou em " + (gap.of - gap.met) + " de " + gap.of + " avaliações aplicáveis.",
    });
  return points;
}

// Projeção explícita para o cliente. Sem mensagens, códigos de contato ou revisão interna.
export function monthlyBrief(projectId: string, r: ServiceReview, t: TrafficMonth, part: ReportPart): ProjectResult {
  const evidence = r.evidence!;
  const sections: ResultsSection[] = [];
  const names = {
    tudo: "Atendimento e mídia paga",
    fisico: "Físico",
    equipe: "Desempenho da equipe",
    trafego: "Mídia paga",
  };
  const team = part !== "trafego";
  const service = team && part !== "equipe";
  const traffic = part === "trafego" || part === "tudo";
  const kpis = [];
  const period = t.days + " de " + evidence.month.slice(0, 4);
  sections.push({
    title: "Resumo do mês",
    highlightsTitle: "Principais pontos",
    highlights: takeaways(r, t, part).map((c) => c.title + ": " + c.text.trim()),
  });
  if (service) {
    kpis.push(
      { label: "Vendido com valor", value: money(r.sales.cents) },
      { label: "Vendas identificadas", value: qty(r.sales.count) },
      { label: "Compradores", value: qty(r.sales.buyers) },
    );
    sections.push({
      title: "Procura por categoria",
      summary:
        "Temas reconhecidos em " +
        evidence.identified +
        " de " +
        evidence.conversations +
        " conversas. Uma conversa pode aparecer em várias categorias. A compra é do mesmo atendimento em que o tema apareceu.",
      bars: {
        items: evidence.categories.map((c) => ({
          label: c.label,
          value: c.count,
          ...(c.sold === undefined
            ? {}
            : { display: qty(c.count) + " · " + Math.round((100 * c.sold) / Math.max(1, c.count)) + "% compraram" }),
        })),
      },
    });
  }
  if (team) {
    kpis.push({ label: "Atendimento", value: stars(r.grade).toLocaleString("pt-BR") + " / 5" });
    sections.push(
      {
        title: "A equipe",
        summary:
          r.evaluated +
          " avaliações de qualidade. " +
          r.noContext +
          " casos sem contexto para nota. A classificação mensal exige " +
          r.least +
          " avaliações e identificação.",
        table: {
          columns: ["Atendente", "Nota / 5", "Avaliações", "Vendas", "Valor"],
          rows: r.sellers.map((s) => [
            s.name ?? "Sem apresentação",
            String(stars(s.grade)).replace(".", ","),
            qty(s.conversations),
            qty(s.sales),
            s.cents ? money(s.cents) : "Sem valor",
          ]),
        },
      },
      {
        title: "O que foi feito e o que não foi",
        table: {
          columns: ["Critério", "Feito", "Faltou", "Aplicáveis"],
          rows: r.criteria.map((c) => [c.label, qty(c.met), qty(c.of - c.met), qty(c.of)]),
        },
      },
    );
    // Metade da largura, ao lado de "Atenção com a equipe".
    if (service) {
      const named = r.missing.filter(
        ({ product }) =>
          product.trim() &&
          !/^(mandou só a foto|sem nome|produto não identificado|não identificado)/i.test(product.trim()),
      );
      const top = named.sort((a, b) => b.count - a.count).slice(0, 5);
      if (top.length)
        sections.push({
          title: "Produtos em falta",
          keepWithPrevious: true,
          summary:
            named.length > top.length
              ? "Cinco dos " +
                qty(named.length) +
                " produtos identificados, por número de pedidos. Em caso de empate, vale a ordem do levantamento."
              : "Pedidos de itens indisponíveis no período.",
          bars: {
            items: top.map(({ product, count }) => ({
              label: product,
              value: count,
              display: qty(count) + (count === 1 ? " pedido" : " pedidos"),
            })),
          },
        });
    }
    sections.push({
      title: "Atenção com a equipe",
      highlightsTitle: "Acompanhamento",
      highlights: [
        r.care.unanswered + " sem resposta, com " + r.care.calledBack + " retornos posteriores.",
        r.care.forgotten + " esquecidos no meio da conversa.",
        r.care.broken + " promessas sem cumprir em " + r.care.promises + ".",
        r.care.solved + " reclamações resolvidas em " + r.care.complaints + ".",
        ...(r.pet
          ? [
              r.pet.consults +
                " orientações pelo WhatsApp. " +
                r.pet.sentToVet +
                " de " +
                r.pet.emergencies +
                " urgências encaminhadas.",
            ]
          : []),
      ],
    });
  }
  if (service) {
    sections.push({
      title: "Por que a venda não saiu",
      table: {
        columns: ["Motivo", "Casos", "Próxima ação"],
        rows: r.lost.map((c) => [c.label, qty(c.count), c.fix ?? "Revisar"]),
      },
    });
  }
  if (traffic) {
    const m = trafficMoney(t);
    if (!service)
      kpis.push(
        { label: "Investimento", value: money(t.total.spent) },
        { label: "Alcance", value: qty(t.total.reach) },
        { label: "Conversas na Meta", value: qty(t.total.conversations) },
        { label: "Compradores", value: qty(t.buyers.people) },
      );
    sections.push(
      {
        title: "Do alcance à compra",
        summary:
          money(t.total.spent) +
          " investidos. " +
          money(t.buyers.cents) +
          " em vendas identificadas após o clique, com valor em " +
          t.buyers.priced +
          " de " +
          t.buyers.sales +
          " vendas. Os valores não descontam custos.",
        funnel: t.total.reach
          ? {
              total: {
                reach: t.total.reach,
                visits: t.total.visits,
                followers: t.total.followers,
                conversations: t.total.conversations,
              },
              buyers: { contacts: t.buyers.contacts, people: t.buyers.people },
            }
          : undefined,
      },
      {
        title: "Custo e receita",
        metrics: [
          { label: "Custo por comprador", value: money(m.cac) },
          { label: "CAC estimado", value: money(m.freshCac) },
          { label: "Por conversa", value: money(m.perConversation) },
          { label: "Por seguidor", value: money(m.perFollower) },
        ],
        summary:
          "CAC estimado considera somente compradores novos. O custo por conversa usa as campanhas de WhatsApp. O custo por seguidor usa as campanhas de perfil.",
      },
      {
        title: "Campanhas",
        table: {
          columns: ["Campanha", "Investimento", "Conversas", "Seguidores"],
          rows: t.campaigns.map((c) => [c.name, money(c.spent), qty(c.conversations), qty(c.followers)]),
        },
      },
      {
        title: "Por canal",
        table: {
          columns: ["Canal", "Investido", "Alcance", "Conversas", "Vendas atribuídas"],
          rows: t.channels.map((c) => [
            c.name,
            money(c.spent),
            qty(c.reach),
            qty(c.conversations),
            c.sales ? qty(c.sales.count) : "Sem atribuição",
          ]),
        },
      },
    );
    if (t.ads.length)
      sections.push({
        title: "Anúncios de WhatsApp",
        table: {
          columns: ["Anúncio", "Investido", "Conversas", "Vendas", "Valor"],
          rows: t.ads.map((a) => [
            a.name,
            money(a.spent),
            qty(a.conversations),
            qty(a.sales),
            a.priced ? money(a.cents) : "Sem valor",
          ]),
          previews: t.ads.map((a, i) => previewFor(a, evidence.month + ":ads:" + i, a.name)),
        },
      });
    if (t.profile.length)
      sections.push({
        title: "Anúncios de perfil",
        table: {
          columns: ["Anúncio", "Investido", "Visitas", "Seguidores"],
          rows: t.profile.map((a) => [a.name, money(a.spent), qty(a.visits), qty(a.followers)]),
          previews: t.profile.map((a, i) => previewFor(a, evidence.month + ":profile:" + i, a.name)),
        },
      });
  }
  return {
    id: "local-" + evidence.month + "-" + part,
    projectId,
    title: names[part],
    createdAt: evidence.readAt,
    report: {
      orientation: "landscape",
      period,
      kpis,
      sections,
      notes: [
        ...(service
          ? [
              r.read +
                " conversas lidas, " +
                evidence.conversations +
                " incluídas. Um contato pode gerar vários atendimentos.",
              "Pedidos combinados por mensagem não comprovam liquidação no caixa. Valores disponíveis em " +
                r.sales.priced +
                " de " +
                r.sales.count +
                " vendas.",
            ]
          : []),
        ...(traffic ? t.notes : []),
      ],
    },
  };
}
