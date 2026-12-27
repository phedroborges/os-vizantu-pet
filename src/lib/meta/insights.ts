import { todayIso } from "../dates";
import { MONTH_NAMES } from "../results/month";
import { shiftDay } from "../dashboard-period";
import type { TrafficMonth, TrafficNumbers } from "../results/traffic";
import { metaToken } from "./connection";
import { graph, MetaError } from "./oauth";
import type { AdAccount } from "./types";

// Lê um mês de anúncios de uma conta e devolve no formato da tela do Tráfego.
// Quem lê a Meta é o readTraffic; quem faz a conta é o buildTraffic, que não busca nada.

type Page<T> = { data: T[]; paging?: { next?: string; cursors?: { after?: string } } };
async function all<T>(path: string, params: Record<string, string>, token: string, most = 20): Promise<T[]> {
  const list: T[] = [];
  let after = "";
  for (let page = 0; page < most; page++) {
    const answer = await graph<Page<T>>(path, after ? { ...params, after } : params, token);
    list.push(...answer.data);
    // O endereço pronto da próxima página traz a chave junto: usa só o marcador.
    after = answer.paging?.next ? answer.paging.cursors?.after ?? "" : "";
    if (!after) break;
  }
  return list;
}

/** As contas de anúncios que a pessoa conectada enxerga. */
export async function listAdAccounts(): Promise<AdAccount[]> {
  const rows = await all<{ account_id: string; name?: string }>("me/adaccounts", { fields: "account_id,name", limit: "100" }, await metaToken());
  return rows.map((row) => ({ id: row.account_id, name: row.name || row.account_id })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

type Stat = { action_type: string; value: string };
type Outcome = { indicator?: string; values?: { value?: string }[] };
export type InsightRow = {
  date_start: string; account_currency?: string; spend?: string; reach?: string; impressions?: string; clicks?: string;
  actions?: Stat[]; video_thruplay_watched_actions?: Stat[]; instagram_profile_follow?: string; results?: Outcome[];
  publisher_platform?: string; age?: string; gender?: string;
  campaign_id?: string; campaign_name?: string; objective?: string; ad_id?: string; ad_name?: string;
};
export type RawTraffic = { months: InsightRow[]; daily: InsightRow[]; platforms: InsightRow[]; ages: InsightRow[]; campaigns: InsightRow[]; ads: InsightRow[]; active: string[]; creatives: Record<string, string> };

const NUMBERS = "spend,reach,actions";
const FOLLOW = "instagram_profile_follow";

const firstDay = (month: string) => `${month}-01`;
const lastDay = (month: string) => shiftDay(firstDay(shiftDay(`${month}-28`, 4).slice(0, 7)), -1);
const monthsBack = (month: string, count: number) => { for (let i = 0; i < count; i++) month = shiftDay(firstDay(month), -1).slice(0, 7); return month; };
/** Quantos meses o gráfico mês a mês mostra, contando o aberto. */
const MONTHS = 5;

export async function readTraffic(accountId: string, month: string, today = todayIso()): Promise<TrafficMonth> {
  const token = await metaToken();
  const act = `act_${accountId}`;
  const until = [lastDay(month), today].sort()[0];
  const range = JSON.stringify({ since: firstDay(month), until });
  const insights = (params: Record<string, string>) => all<InsightRow>(`${act}/insights`, { limit: "200", time_range: range, ...params }, token);
  const monthly = (follow: string) => insights({ fields: `account_currency,impressions,clicks,video_thruplay_watched_actions,${NUMBERS}${follow}`, time_range: JSON.stringify({ since: firstDay(monthsBack(month, MONTHS - 1)), until }), time_increment: "monthly" });
  // O número de seguidores não está na documentação: se a Meta recusar, o resto continua.
  let follow = `,${FOLLOW}`;
  const months = await monthly(follow).catch((error) => {
    if (!(error instanceof MetaError) || error.code !== 100) throw error;
    follow = "";
    return monthly(follow);
  });
  const currency = months.find((row) => row.account_currency)?.account_currency;
  if (currency && currency !== "BRL") throw new MetaError(`Esta conta de anúncios está em ${currency}. Por enquanto, a tela só mostra contas em real.`, 409);
  const [daily, platforms, ages, campaigns, ads, active, creatives] = await Promise.all([
    insights({ fields: `spend,actions${follow}`, time_increment: "1" }),
    insights({ fields: NUMBERS, breakdowns: "publisher_platform" }),
    insights({ fields: "actions", breakdowns: "age,gender" }),
    insights({ level: "campaign", fields: `campaign_id,campaign_name,objective,results,${NUMBERS}${follow}` }),
    insights({ level: "ad", fields: `ad_id,ad_name,campaign_id,results,spend,actions${follow}` }),
    all<{ id: string }>(`${act}/campaigns`, { fields: "id", effective_status: JSON.stringify(["ACTIVE"]), limit: "200" }, token),
    // Só serve para a capa. Uma página basta, e sem ela a capa sai pelo anúncio.
    graph<Page<{ id: string; creative?: { id: string } }>>(`${act}/ads`, { fields: "id,creative{id}", limit: "200" }, token).then((page) => page.data, () => []),
  ]);
  return buildTraffic({ months, daily, platforms, ages, campaigns, ads, active: active.map((item) => item.id), creatives: Object.fromEntries(creatives.flatMap((ad) => (ad.creative ? [[ad.id, ad.creative.id]] : []))) }, month, until, today);
}

const count = (value?: string) => Number(value ?? 0) || 0;
const cents = (value?: string) => Math.round(count(value) * 100);
const act = (row: InsightRow | undefined, type: string) => count(row?.actions?.find((item) => item.action_type === type)?.value);
const TALK = "onsite_conversion.messaging_conversation_started_7d";
const numbers = (row?: InsightRow): TrafficNumbers => ({ spent: cents(row?.spend), reach: count(row?.reach), views: act(row, "video_view"), followers: count(row?.instagram_profile_follow), conversations: act(row, TALK), reactions: act(row, "post_reaction") });
const goal = (row: InsightRow) => row.results?.[0]?.indicator ?? "";
const reached = (row: InsightRow) => count(row.results?.[0]?.values?.[0]?.value);
const visits = (row: InsightRow) => (goal(row).includes("profile_visit") ? reached(row) : 0);

/** Fundo busca conversa, cadastro ou venda. O resto apresenta a marca. */
export function stageOf(row: Pick<InsightRow, "results" | "objective">): "topo" | "fundo" {
  const indicator = goal(row as InsightRow);
  if (indicator) return /messag|lead|purchase|checkout|cart|registration|subscribe|contact|schedule/i.test(indicator) ? "fundo" : "topo";
  return /SALES|LEAD|CONVERSIONS|MESSAGES/.test(row.objective ?? "") ? "fundo" : "topo";
}
// O que a campanha buscava, quando não é conversa nem seguidor.
const GOALS: [RegExp, string, string][] = [
  [/purchase/, "compra no site", "compras no site"], [/lead|registration/, "cadastro", "cadastros"], [/landing_page/, "acesso ao site", "acessos ao site"],
  [/thruplay|video/, "vídeo visto até o fim", "vídeos vistos até o fim"], [/engagement/, "interação", "interações"], [/link_click/, "clique", "cliques"],
];
function outcome(row: InsightRow) {
  const found = GOALS.find(([pattern]) => pattern.test(goal(row)));
  const total = reached(row);
  return found && total ? { count: total, one: found[1], many: found[2] } : undefined;
}

const CHANNELS = [{ id: "instagram", name: "Instagram" }, { id: "facebook", name: "Facebook" }, { id: "whatsapp", name: "Status do WhatsApp" }] as const;
const bySpend = (a: { spent: number }, b: { spent: number }) => b.spent - a.spent;

export function buildTraffic(raw: RawTraffic, month: string, until: string, today: string): TrafficMonth {
  const row = raw.months.find((item) => item.date_start.startsWith(month));
  const campaigns = raw.campaigns.map((item) => ({
    id: item.campaign_id!, name: item.campaign_name ?? "", active: raw.active.includes(item.campaign_id!), stage: stageOf(item), visits: visits(item), goal: outcome(item), ...numbers(item),
  })).filter((item) => item.spent > 0).sort(bySpend);
  const stages = new Map(campaigns.map((item) => [item.id, item.stage]));
  const ads = raw.ads.map((item) => ({
    stage: stages.get(item.campaign_id!) ?? stageOf(item), name: item.ad_name ?? "", adId: item.ad_id, creativeId: raw.creatives[item.ad_id!], visits: visits(item), ...numbers(item),
  })).filter((item) => item.spent > 0).sort(bySpend);
  const total = {
    ...numbers(row), impressions: count(row?.impressions), clicks: count(row?.clicks), finished: count(row?.video_thruplay_watched_actions?.[0]?.value),
    visits: campaigns.reduce((sum, item) => sum + item.visits, 0), comments: act(row, "comment"), shares: act(row, "post"), saves: act(row, "onsite_conversion.post_save"), engagement: act(row, "post_engagement"),
  };
  const last = Number(until.slice(8));
  const name = (key: string) => MONTH_NAMES[Number(key.slice(5, 7)) - 1];
  const followed = raw.months.some((item) => count(item.instagram_profile_follow) > 0);
  const talks = (age: string, gender: string) => act(raw.ages.find((item) => item.age === age && item.gender === gender), TALK);
  return {
    source: "Meta Ads",
    days: `${last > 1 ? "1 a " : ""}${last} de ${name(month).toLowerCase()}`,
    unknown: [...(followed ? [] : ["seguidores" as const]), ...(total.visits ? [] : ["visitas" as const]), "compradores", "novos", "vendas por anúncio"],
    total,
    channels: CHANNELS.flatMap((channel) => {
      const found = numbers(raw.platforms.find((item) => item.publisher_platform === channel.id));
      return found.spent || found.reach ? [{ ...channel, ...found }] : [];
    }),
    campaigns,
    ads: ads.filter((item) => item.stage === "fundo").map((item) => ({ name: item.name, adId: item.adId, creativeId: item.creativeId, spent: item.spent, conversations: item.conversations, sales: 0, priced: 0, cents: 0 })),
    profile: ads.filter((item) => item.stage === "topo").map((item) => ({ name: item.name, adId: item.adId, creativeId: item.creativeId, spent: item.spent, visits: item.visits, followers: item.followers })),
    months: [...raw.months].sort((a, b) => a.date_start.localeCompare(b.date_start)).map((item) => ({ label: name(item.date_start), ...(item.date_start.startsWith(today.slice(0, 7)) && today < lastDay(today.slice(0, 7)) ? { partial: true } : {}), ...numbers(item) })),
    daily: Array.from({ length: last }, (_, i) => {
      const { spent, views, followers, conversations } = numbers(raw.daily.find((item) => Number(item.date_start.slice(8)) === i + 1));
      return { day: i + 1, spent, views, followers, conversations };
    }),
    ages: [...new Set(raw.ages.map((item) => item.age!))].filter((age) => /^\d/.test(age)).sort().map((age) => ({ label: age.endsWith("+") ? `${age.slice(0, -1)} ou mais` : age.replace("-", " a "), women: talks(age, "female"), men: talks(age, "male") })).filter((age) => age.women + age.men > 0),
    buyers: { contacts: 0, people: 0, fresh: 0, sales: 0, priced: 0, cents: 0 },
    customers: { people: 0, again: 0, sales: 0, priced: 0, cents: 0, valued: 0, since: "" },
    notes: [
      "Os números vêm da conta de anúncios na Meta, lidos direto pelo sistema. A Meta ainda pode corrigir os últimos dias.",
      ...(followed ? ["Os seguidores são os que a Meta atribui aos anúncios, não todos os que o perfil ganhou no mês."] : []),
    ],
  };
}
