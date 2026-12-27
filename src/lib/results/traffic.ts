// O mês de anúncios de um cliente: o gasto e o alcance vêm da Meta, as vendas vêm da
// leitura das conversas de quem clicou no anúncio.

import { formatDateTime } from "../dates";
import type { AdSource } from "./ad-media";
import type { ServiceReport } from "../service/analysis";

export type AdResult = AdSource & {
  name: string; spent: number; conversations: number;
  sales: number; /** Quantas dessas vendas têm valor na conversa. */ priced: number; cents: number;
};
export type TrafficNumbers = { spent: number; reach: number; views: number; followers: number; conversations: number; reactions: number };
export type TrafficMonth = {
  source: string; days: string;
  /** Quando o sistema leu a Meta. Ausente nos meses que não vêm dela ao vivo. */
  readAt?: string;
  /** O que a fonte não informa. O número fica zerado aqui, e a tela esconde em vez de afirmar zero. */
  unknown?: ("seguidores" | "visitas" | "compradores" | "novos" | "vendas por anúncio")[];
  /** Totais do mês na conta. `views`: vídeo visto por 3 segundos. `finished`: visto até o fim ou por 15 segundos. */
  total: TrafficNumbers & { impressions: number; clicks: number; finished: number; visits: number; comments: number; shares: number; saves: number; engagement: number };
  /** `sales`: só as vendas em que dá para saber o canal. As outras de `buyers` ficam numa frase embaixo. */
  channels: (TrafficNumbers & { id: "instagram" | "facebook" | "whatsapp"; name: string; sales?: { count: number; priced: number; cents: number } })[];
  campaigns: { name: string; active: boolean; /** topo leva para o perfil, fundo leva para o WhatsApp. */ stage: "topo" | "fundo"; spent: number; reach: number; views: number; visits: number; followers: number; conversations: number; /** O que ela buscava, quando não é conversa nem perfil. */ goal?: { count: number; one: string; many: string } }[];
  /** Anúncios que levam para o WhatsApp. */
  ads: AdResult[];
  /** Anúncios que levam para o perfil: trazem seguidor, não conversa. */
  profile: (AdSource & { name: string; spent: number; visits: number; followers: number })[];
  /** Meses em ordem. `partial`: ainda não acabou. */
  months: (TrafficNumbers & { label: string; partial?: boolean })[];
  daily: { day: number; spent: number; views: number; followers: number; conversations: number }[];
  /** Conversas por idade. */
  ages: { label: string; women: number; men: number }[];
  /** De quem veio de anúncio. `fresh`: compraram e nada na conversa mostra que já eram clientes. */
  buyers: { contacts: number; people: number; fresh: number; sales: number; priced: number; cents: number };
  /** Todo mundo que comprou pelo WhatsApp, de anúncio ou não. `priced` e `cents` são só das vendas com valor na conversa; `valued` são as pessoas com valor. */
  customers: { people: number; again: number; sales: number; priced: number; cents: number; valued: number; since: string };
  /** Quem comprou chegando pelo link do perfil. Pode ter visto um anúncio antes, mas não dá para provar. */
  bio?: { people: number; sales: number; priced: number; cents: number };
  notes: string[];
};

/** O que a leitura das conversas soube das vendas de anúncio. */
export type TrafficSales = Pick<TrafficMonth, "buyers" | "customers" | "bio" | "notes"> & {
  channels: { id: TrafficMonth["channels"][number]["id"]; count: number; priced: number; cents: number }[];
  ads: { name: string; creativeId?: string; sales: number; priced: number; cents: number }[];
};
const plainName = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Põe as vendas lidas nos canais e nos anúncios que vêm ao vivo da Meta. */
export function withReadSales(month: TrafficMonth, read: TrafficSales, readAt: string): TrafficMonth {
  const ads = month.ads.map((ad) => ({ ...ad }));
  let lost = 0;
  for (const { name, creativeId, sales, priced, cents } of read.ads) {
    if (!sales) continue;
    const ad = ads.find((item) => creativeId && item.creativeId === creativeId) ?? ads.find((item) => plainName(item.name) === plainName(name));
    if (ad) Object.assign(ad, { sales: ad.sales + sales, priced: ad.priced + priced, cents: ad.cents + cents });
    else lost += sales;
  }
  return {
    ...month,
    ads,
    channels: month.channels.map((channel) => {
      const own = read.channels.find((item) => item.id === channel.id);
      return own ? { ...channel, sales: { count: own.count, priced: own.priced, cents: own.cents } } : channel;
    }),
    unknown: month.unknown?.filter((item) => item !== "compradores" && item !== "novos" && item !== "vendas por anúncio"),
    buyers: read.buyers,
    customers: read.customers,
    ...(read.bio?.sales && { bio: read.bio }),
    notes: [
      ...month.notes,
      `As vendas e os valores vêm da leitura das conversas feita em ${formatDateTime(readAt)}. O Físico pode mostrar mais compradores de anúncio, porque lá entram também quem comprou antes de clicar e as compras marcadas no Tintim depois da leitura.`,
      ...(lost ? [`${lost === 1 ? "1 venda é" : `${lost} vendas são`} de anúncio que não aparece na lista deste mês.`] : []),
      ...read.notes,
    ],
  };
}

/** Quem veio de anúncio e comprou, pelas conversas novas do mês no Tintim. */
export function withBuyers(month: TrafficMonth, report: Pick<ServiceReport, "flows" | "reading"> | undefined): TrafficMonth {
  // Conversa ainda sem ler daria comprador a menos.
  if (!report || report.reading) return month;
  const flows = report.flows.filter((flow) => flow.channel === "meta_ads");
  const won = flows.filter((flow) => flow.status === "ganho");
  const people = add(won, (flow) => flow.count);
  return {
    ...month,
    unknown: month.unknown?.filter((item) => item !== "compradores"),
    buyers: { contacts: add(flows, (flow) => flow.count), people, fresh: 0, sales: people, priced: add(won, (flow) => flow.priced), cents: add(won, (flow) => flow.cents) },
    notes: [...month.notes, "Os contatos e os compradores vêm do Tintim: são as conversas que começaram no mês, vindas de anúncio da Meta. Quem viu o anúncio e comprou por outro caminho não aparece aqui."],
  };
}

export const each = (spent: number, results: number) => (results ? Math.round(spent / results) : null);

const add = <T,>(list: T[], pick: (item: T) => number) => list.reduce((sum, item) => sum + pick(item), 0);

/** O que as campanhas de topo, ou as de fundo, trouxeram juntas. */
export function stageTotals({ campaigns }: Pick<TrafficMonth, "campaigns">, stage: "topo" | "fundo") {
  const list = campaigns.filter((item) => item.stage === stage);
  return { spent: add(list, (item) => item.spent), views: add(list, (item) => item.views), visits: add(list, (item) => item.visits), followers: add(list, (item) => item.followers), conversations: add(list, (item) => item.conversations) };
}

/** Quanto custou trazer e quanto vale quem compra. Nulo quando não há por quem dividir. */
export function trafficMoney(month: Pick<TrafficMonth, "total" | "campaigns" | "buyers" | "customers">) {
  const { total, buyers, customers } = month;
  const [top, bottom] = [stageTotals(month, "topo"), stageTotals(month, "fundo")];
  const cac = each(total.spent, buyers.people);
  const ticket = each(customers.cents, customers.priced);
  return {
    /** Toda a verba, inclusive a de topo, por pessoa que veio de anúncio e comprou. */
    cac,
    /** O mesmo, só com quem nunca tinha falado com a loja. */
    freshCac: each(total.spent, buyers.fresh),
    /** Só a verba que buscava conversa. */
    perConversation: each(bottom.spent, bottom.conversations),
    /** Só a verba que buscava seguidor. */
    perFollower: each(top.spent, top.followers),
    perThousand: each(total.spent * 1000, total.reach),
    /** Média gasta por pessoa no período visto, só entre quem tem valor na conversa. */
    ltv: each(customers.cents, customers.valued),
    ticket,
    /** De 0 a 1: quem comprou mais de uma vez. */
    again: customers.people ? customers.again / customers.people : null,
    /** Quantas compras do ticket médio somam um CAC. */
    toPay: cac !== null && ticket ? cac / ticket : null,
    /** Quanto voltou em venda para cada real gasto. */
    back: total.spent ? buyers.cents / total.spent : null,
  };
}

/** O tamanho do degrau do gráfico: quatro degraus cobrem o maior valor. */
export function chartStep(most: number) {
  const least = Math.max(1, most / 4);
  const ten = 10 ** Math.floor(Math.log10(least));
  return [1, 2, 2.5, 5, 10].map((part) => part * ten).find((step) => step >= least && Number.isInteger(step)) ?? ten * 10;
}
