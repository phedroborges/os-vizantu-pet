// O Relatório do mês: o que importa de Orgânico, Tráfego e Físico, resumido e explicado
// para o cliente. A tela e o PDF saem daqui, por isso nunca mostram coisas diferentes.
// Sem mensagens, códigos de contato ou revisão interna: isso fica no Físico.

import { formatWait, type ServiceReport } from "../service/analysis";
import { bestSeller, stars, type Criterion, type ServiceReview } from "../service/review";
import { formatDateTime } from "../dates";
import { previewFor } from "./ad-media";
import { trafficMoney, type TrafficMonth } from "./traffic";
import type { AdPreview, ProjectResult, ResultsSection } from "./types";

export type SummaryNumber = { label: string; value: string; detail: string };
type Channel = { id: TrafficMonth["channels"][number]["id"]; name: string; conversations: number; share: number; sales?: string };
type Ad = { name: string; preview: AdPreview | null; result: string; detail: string };
type Person = { name: string; best: boolean; /** De 0 a 10. Nulo: poucas conversas para dar nota. */ grade: number | null; sales: number; sold: string; good?: string };
type Share = { label: string; share: number };
export type MonthSummary = {
  month: string;
  period: string;
  /** O mês em uma frase. */
  headline: string;
  /** O caminho do cliente, na ordem em que acontece. Sem `value`: a conta ainda não está ligada. */
  path: { id: "organico" | "trafego" | "fisico"; name: string; role: string; value?: string; label: string }[];
  traffic?: { about: string; numbers: SummaryNumber[]; channels: Channel[]; ads: Ad[] };
  store?: { about: string; numbers: SummaryNumber[] };
  team?: { people: Person[]; unnamed?: string };
  quality?: { grade: number; about: string; good: Share[]; gaps: Share[]; lost: { label: string; count: number; share: number }[]; lostAll: number; missing: string[] };
  next: string[];
  notes: string[];
};

const number = (value: number) => value.toLocaleString("pt-BR");
const plural = (value: number, one: string, many: string) => `${number(value)} ${value === 1 ? one : many}`;
const reais = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
/** Menos casos que isto não dizem como a equipe atende. */
const ENOUGH = 20;
const TOP = 3;

export const ORGANIC = "Posts e stories que mantêm a marca na cabeça de quem já segue, sem pagar por isso.";

function trafficPart(t: TrafficMonth): NonNullable<MonthSummary["traffic"]> {
  const { total, buyers } = t;
  const cost = trafficMoney(t);
  const knows = (item: NonNullable<TrafficMonth["unknown"]>[number]) => !t.unknown?.includes(item);
  const numbers: SummaryNumber[] = [
    { label: "Investido", value: reais(total.spent), detail: "O que foi pago à Meta pelos anúncios" },
    { label: "Pessoas alcançadas", value: number(total.reach), detail: "Viram pelo menos um anúncio" },
  ];
  if (knows("seguidores") && total.followers) numbers.push({ label: "Seguidores novos", value: number(total.followers), detail: "Passaram a seguir o perfil pelos anúncios" });
  numbers.push({ label: "Conversas", value: number(total.conversations), detail: cost.perConversation === null ? "Começaram no WhatsApp pelos anúncios" : `Começaram no WhatsApp, a ${reais(cost.perConversation)} cada` });
  if (knows("compradores")) {
    const old = buyers.people - buyers.fresh;
    numbers.push({ label: "Compradores", value: number(buyers.people), detail: knows("novos") && buyers.people ? `${plural(buyers.fresh, "cliente novo", "clientes novos")}${old ? ` e ${number(old)} que já ${old === 1 ? "conhecia" : "conheciam"} a marca` : ""}` : "Vieram de um anúncio e compraram" });
    if (buyers.cents && cost.back !== null) numbers.push({ label: "Vendido pelos anúncios", value: reais(buyers.cents), detail: `${reais(Math.round(cost.back * 100))} para cada R$ 1 investido${buyers.priced < buyers.sales ? `, com valor em ${buyers.priced} de ${buyers.sales} vendas` : ""}` });
  }
  if (t.bio) numbers.push({ label: "Pelo link da bio", value: plural(t.bio.sales, "venda", "vendas"), detail: `${t.bio.cents ? `${reais(t.bio.cents)}${t.bio.priced < t.bio.sales ? `, com valor em ${t.bio.priced} delas` : ""}. ` : ""}Vieram do perfil do Instagram, sem anúncio identificado` });
  const sells = knows("vendas por anúncio") && t.ads.some((ad) => ad.sales);
  return {
    about: "Anúncios pagos que apresentam a marca para gente nova e levam ao perfil e ao WhatsApp.",
    numbers,
    channels: [...t.channels].sort((a, b) => b.conversations - a.conversations).map(({ id, name, conversations, sales }) => ({
      id, name, conversations, share: percent(conversations, total.conversations),
      ...(sales && { sales: sales.count ? `${plural(sales.count, "venda", "vendas")}${sales.cents ? ` · ${reais(sales.cents)}` : ""}` : "Nenhuma venda identificada" }),
    })),
    ads: t.ads.map((ad, index) => ({ ad, index })).filter(({ ad }) => (sells ? ad.sales : ad.conversations) > 0)
      .sort((a, b) => (sells ? b.ad.sales - a.ad.sales || b.ad.cents - a.ad.cents : b.ad.conversations - a.ad.conversations)).slice(0, TOP)
      .map(({ ad, index }) => ({
        name: ad.name, preview: previewFor(ad, `ads:${index}`, ad.name),
        result: sells ? plural(ad.sales, "venda", "vendas") : plural(ad.conversations, "conversa", "conversas"),
        detail: sells && ad.cents ? `${reais(ad.cents)} vendidos, com ${reais(ad.spent)} investidos` : `${reais(ad.spent)} investidos`,
      })),
  };
}

function storePart({ summary, conversations, total, sale }: ServiceReport, review?: ServiceReview): NonNullable<MonthSummary["store"]> {
  const served = [
    { label: "Conversas", value: number(conversations), detail: `${number(total.conversations)} ${total.conversations === 1 ? "começou" : "começaram"} no período` },
    { label: "Atendimentos", value: number(summary.attendances), detail: `${number(summary.messages)} mensagens trocadas` },
    { label: "1ª resposta", value: formatWait(summary.firstReply), detail: "Espera típica do cliente, no horário de atendimento" },
  ];
  const sales = review?.sales;
  return {
    about: "O atendimento no WhatsApp, onde o interesse vira venda. Aqui entram todos os clientes, de anúncio ou não.",
    numbers: sales
      ? [
          { label: "Vendido no WhatsApp", value: reais(sales.cents), detail: `Valor de ${number(sales.priced)} das ${plural(sales.count, "venda", "vendas")}` },
          { label: "Vendas", value: number(sales.count), detail: `Para ${plural(sales.buyers, "cliente", "clientes")}. ${number(sales.again)} ${sales.again === 1 ? "voltou" : "voltaram"} a comprar` },
          { label: "Ticket médio", value: sales.priced ? reais(Math.round(sales.cents / sales.priced)) : "–", detail: "Valor médio de cada venda" },
          ...served,
        ]
      : [
          { label: sale === "conversa" ? "Vendas na conversa" : "Compras marcadas", value: number(summary.sold), detail: sale === "conversa" ? "Fechadas pelo WhatsApp" : "Registradas pela equipe no Tintim" },
          ...served,
        ],
  };
}

function teamPart(review: ServiceReview): MonthSummary["team"] {
  const best = bestSeller(review);
  const people = review.sellers.filter((seller) => seller.name)
    .sort((a, b) => Number(b.conversations >= review.least) - Number(a.conversations >= review.least) || b.grade - a.grade || b.conversations - a.conversations)
    .map((seller) => ({
      name: seller.name!, best: seller === best, grade: seller.conversations >= review.least ? seller.grade : null,
      sales: seller.sales, sold: seller.cents ? reais(seller.cents) : "–", good: seller.points.find((point) => point.good)?.text,
    }));
  const nobody = review.sellers.find((seller) => !seller.name);
  if (!people.length && !nobody) return undefined;
  return { people, ...(nobody?.sales && { unnamed: `${number(nobody.sales)} das ${plural(review.sales.count, "venda", "vendas")} saíram de conversas em que não deu para saber quem atendeu. Quando a equipe diz o nome, dá para reconhecer quem atendeu bem.` }) };
}

function qualityPart(review: ServiceReview): MonthSummary["quality"] {
  if (!review.evaluated) return undefined;
  const share = ({ label, met, of }: Criterion): Share => ({ label, share: percent(met, of) });
  const list = review.criteria.filter((item) => item.of >= ENOUGH).sort((a, b) => b.met / b.of - a.met / a.of);
  const lost = review.lost.filter((item) => item.count).sort((a, b) => b.count - a.count);
  const lostAll = lost.reduce((sum, item) => sum + item.count, 0);
  return {
    grade: review.grade,
    about: `Média de ${plural(review.evaluated, "atendimento avaliado", "atendimentos avaliados")}, conferindo o que cabia fazer em cada um.`,
    good: list.slice(0, TOP).map(share),
    gaps: list.slice(TOP).slice(-TOP).reverse().map(share),
    lost: lost.slice(0, TOP).map(({ label, count }) => ({ label, count, share: percent(count, lostAll) })),
    lostAll,
    // "Mandou só a foto" não é nome de produto.
    missing: review.missing.filter(({ product }) => product.trim() && !/^(mandou só a foto|sem nome|produto não identificado|não identificado)/i.test(product.trim()))
      .sort((a, b) => b.count - a.count).slice(0, TOP).map(({ product, count }) => `${product} (${plural(count, "pedido", "pedidos")})`),
  };
}

/** Nulo quando não há número nenhum no mês. */
export function monthSummary({ month, report, review, traffic }: { month: string; report?: ServiceReport; review?: ServiceReview; traffic?: TrafficMonth }): MonthSummary | null {
  if (!report && !traffic) return null;
  const sales = review?.sales;
  const sold = report && (sales
    ? `Pelo WhatsApp, a equipe fechou ${plural(sales.count, "venda", "vendas")}${sales.cents ? ` e pelo menos ${reais(sales.cents)}` : ""}, somando quem veio de anúncio e quem chegou por outro caminho.`
    : `Pelo WhatsApp, a equipe fez ${plural(report.summary.attendances, "atendimento", "atendimentos")}.`);
  const seen = traffic && `Os anúncios alcançaram ${plural(traffic.total.reach, "pessoa", "pessoas")} e trouxeram ${plural(traffic.total.conversations, "conversa", "conversas")}.`;
  return {
    month,
    period: `${report?.period ?? traffic!.days} de ${month.slice(0, 4)}`,
    headline: [seen, sold].filter(Boolean).join(" "),
    path: [
      { id: "organico", name: "Orgânico", role: "Quem já segue lembra da marca", label: "Contas ainda não ligadas ao relatório" },
      { id: "trafego", name: "Tráfego", role: "Gente nova conhece e chama", ...(traffic ? { value: number(traffic.total.reach), label: "pessoas alcançadas" } : { label: "Sem anúncios neste relatório" }) },
      { id: "fisico", name: "Físico", role: "A equipe atende e vende", ...(report ? (sales ? { value: number(sales.count), label: "vendas no WhatsApp" } : { value: number(report.summary.attendances), label: "atendimentos no WhatsApp" }) : { label: "WhatsApp ainda não ligado ao relatório" }) },
    ],
    traffic: traffic && trafficPart(traffic),
    store: report && storePart(report, review),
    team: review && teamPart(review),
    quality: review && qualityPart(review),
    next: (review?.lost ?? []).filter((item) => item.count && item.fix).sort((a, b) => b.count - a.count).slice(0, TOP).map(({ label, fix }) => `${label}: ${fix![0].toLowerCase()}${fix!.slice(1)}`),
    notes: [
      ...(report?.reading ? [`Ainda faltam ler ${plural(report.reading, "conversa", "conversas")} deste período. Os números do atendimento vão aumentar.`] : []),
      ...(review ? [`As vendas, os valores e as notas vêm da leitura de ${plural(review.read, "conversa", "conversas")}${review.evidence ? `, feita em ${formatDateTime(review.evidence.readAt)}` : ""}. Pedido combinado pelo WhatsApp conta como venda, e só entra na soma o valor que apareceu na conversa.`] : []),
      ...(traffic ? ["Os números dos anúncios vêm da Meta. Quem viu um anúncio e comprou por outro caminho não aparece aqui."] : []),
    ],
  };
}

/** O mesmo resumo, no formato do PDF. */
export function summaryReport(projectId: string, s: MonthSummary, createdAt: string): ProjectResult {
  const sections: ResultsSection[] = [
    { title: "O caminho até a venda", flows: [{ steps: s.path.map((step) => ({ label: step.name, detail: `${step.role}. ${step.value ? `${step.value} ${step.label}` : step.label}.` })) }] },
    { title: "Orgânico", keepWithPrevious: true, summary: `${ORGANIC} As contas ainda não estão ligadas ao relatório.` },
  ];
  if (s.traffic) {
    sections.push({
      title: "Tráfego", summary: s.traffic.about, metrics: s.traffic.numbers,
      table: s.traffic.channels.length ? { columns: ["De onde vieram", "Conversas", "Parte do total", "Vendas identificadas"], rows: s.traffic.channels.map((item) => [item.name, number(item.conversations), `${item.share}%`, item.sales ?? "Sem leitura"]) } : undefined,
    });
    if (s.traffic.ads.length) sections.push({ title: "Anúncios que mais trouxeram resultado", table: { columns: ["Anúncio", "Resultado", "Valores"], rows: s.traffic.ads.map((ad) => [ad.name, ad.result, ad.detail]), previews: s.traffic.ads.map((ad) => ad.preview) } });
  }
  if (s.store) sections.push({ title: "Físico", keepWithPrevious: true, summary: s.store.about, metrics: s.store.numbers });
  if (s.quality) sections.push({
    title: "Qualidade do atendimento",
    summary: `Nota ${stars(s.quality.grade).toLocaleString("pt-BR", { minimumFractionDigits: 1 })} de 5. ${s.quality.about}`,
    bars: { items: [...s.quality.good, ...s.quality.gaps].map((item, index) => ({ label: item.label, value: item.share, display: `${item.share}%`, highlight: index < s.quality!.good.length })) },
    highlightsTitle: "Por que a venda não saiu",
    highlights: [
      ...s.quality.lost.map((item) => `${item.label}: ${plural(item.count, "atendimento", "atendimentos")}, ${item.share}% das vendas perdidas.`),
      ...(s.quality.missing.length ? [`O que mais pediram e não tinha: ${s.quality.missing.join(", ")}.`] : []),
    ],
  });
  if (s.team) sections.push({
    title: "A equipe", summary: s.team.unnamed,
    table: s.team.people.length ? { columns: ["Atendente", "Nota / 5", "Vendas", "Vendido", "Ponto forte"], rows: s.team.people.map((item) => [item.name + (item.best ? " (melhor do mês)" : ""), item.grade === null ? "Poucas conversas" : stars(item.grade).toLocaleString("pt-BR", { minimumFractionDigits: 1 }), number(item.sales), item.sold, item.good ?? "–"]) } : undefined,
  });
  return {
    id: `resumo-${s.month}`, projectId, title: "Resumo do mês", createdAt,
    report: { orientation: "landscape", period: s.period, intro: s.headline, sections, nextSteps: s.next, nextStepsTitle: "O que fazer agora", notes: s.notes },
  };
}
