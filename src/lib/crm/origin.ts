// De onde o lead veio. Este arquivo é o padrão de UTM da casa: o que os links
// levam, como o endereço de chegada é lido e o nome que aparece na tela.
//
// utm_source    onde a pessoa estava: instagram, google, tiktok, whatsapp
// utm_medium    como ela chegou: paid_social e cpc são anúncio; social,
//               mensagem, email e impresso não são
// utm_campaign  a campanha
// utm_term      o conjunto de anúncios (Meta, TikTok) ou a palavra (Google)
// utm_content   o anúncio ou o lugar exato do link
import type { CrmAd, Origin } from "./types";

export const CHANNELS = {
  meta_ads: { label: "Anúncio no Instagram e Facebook", short: "Anúncio Meta", paid: true },
  google_ads: { label: "Anúncio no Google", short: "Anúncio Google", paid: true },
  tiktok_ads: { label: "Anúncio no TikTok", short: "Anúncio TikTok", paid: true },
  outro_ads: { label: "Outro anúncio", short: "Outro anúncio", paid: true },
  instagram: { label: "Instagram", short: "Instagram", paid: false },
  facebook: { label: "Facebook", short: "Facebook", paid: false },
  tiktok: { label: "TikTok", short: "TikTok", paid: false },
  google: { label: "Busca do Google", short: "Busca Google", paid: false },
  site: { label: "Site da Vizantu", short: "Site", paid: false },
  whatsapp: { label: "WhatsApp", short: "WhatsApp", paid: false },
  email: { label: "E-mail", short: "E-mail", paid: false },
  indicacao: { label: "Indicação", short: "Indicação", paid: false },
  prospeccao: { label: "Prospecção", short: "Prospecção", paid: false },
  reativacao: { label: "Reativação de ex-cliente", short: "Reativação", paid: false },
  evento: { label: "Evento ou impresso", short: "Evento", paid: false },
  outro: { label: "Outro site", short: "Outro site", paid: false },
  direto: { label: "Sem origem", short: "Sem origem", paid: false },
} as const;
export type Channel = keyof typeof CHANNELS;
export const isChannel = (value: unknown): value is Channel => typeof value === "string" && Object.hasOwn(CHANNELS, value);
export const channelInfo = (id: string) => CHANNELS[isChannel(id) ? id : "direto"];

const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid", "ttclid", "referrer", "pagina_entrada"] as const;

/** Só os campos conhecidos, no tamanho certo. Um {{campo}} que a Meta não
 * preencheu, ou um __CAMPO__ do TikTok, não é origem de ninguém. */
export function cleanOrigin(raw: unknown): Origin {
  const from = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result: Origin = {};
  for (const key of KEYS) {
    const value = typeof from[key] === "string" ? from[key].trim().slice(0, 500) : "";
    if (value && !(key.startsWith("utm_") && /\{\{?\w[\w.]*\}?\}|^__\w+__$/.test(value))) result[key] = value;
  }
  return result;
}

const META = /^(ig|fb|msg|an|th|threads|meta|messenger|instagram|facebook)([._-]|$)/;
const PAID = /^(.*cp[cmva].*|ppc|paid.*|pago|trafego.*|ads?|anuncio.*|retargeting|remarketing|display)$/;
const SOURCES: [RegExp, Channel][] = [
  [/^(ig|instagram)/, "instagram"], [/^(fb|facebook|meta|messenger)/, "facebook"], [/^tiktok/, "tiktok"], [/^(google|gmb|gbp|bing)/, "google"],
  [/vizantu\.pet/, "site"], [/^(whatsapp|wa|wpp|zap)/, "whatsapp"], [/^(e-?mail|newsletter)/, "email"], [/^(indica|parceir)/, "indicacao"], [/^(evento|impresso|cartao|qr|feira)/, "evento"], [/^prospec/, "prospeccao"],
];
const HOSTS: [RegExp, Channel][] = [
  [/^(mail\.google\.com|com\.google\.android\.gm|outlook\.live\.com|mail\.yahoo\.com)$/, "email"], [/^com\.google\.android\.googlequicksearchbox$/, "google"],
  [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"], [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com)$/, "google"], [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
];

// O navegador de dentro do aplicativo se identifica, mesmo sem código no link.
const APPS: [RegExp, Channel, string][] = [[/\bInstagram\b/, "instagram", "Instagram"], [/\b(FBAN|FBAV|FB_IAB)\b/, "facebook", "Facebook"], [/musical_ly|BytedanceWebview|TikTok/, "tiktok", "TikTok"]];
export const appOf = (browser = "") => APPS.find(([rule]) => rule.test(browser))?.[2];

function hostOf(url?: string): string {
  try { return new URL(url ?? "").hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** Os códigos que o próprio Google Ads põe no endereço, além do gclid. */
const googleClick = (origin: Origin) => Boolean(origin.gclid) || /[?&](gbraid|wbraid|gad_source|gad_campaignid)=/.test(origin.pagina_entrada ?? "");
const OURS = /(^|\.)vizantu\.pet$/;

/** O canal de quem chegou. O fbclid sozinho não prova anúncio: o Instagram e o
 * Facebook colocam ele também em link comum. Anúncio é o que o link diz. */
export function channelOf(origin: Origin): { channel: Channel; paid: boolean } {
  const as = (channel: Channel) => ({ channel, paid: CHANNELS[channel].paid });
  const source = (origin.utm_source ?? "").toLowerCase();
  const medium = (origin.utm_medium ?? "").toLowerCase();
  if (googleClick(origin)) return as("google_ads");
  const app = APPS.find(([, , name]) => name === origin.app)?.[1];
  if (PAID.test(medium) || (origin.ttclid && !source)) {
    if (origin.ttclid || source.startsWith("tiktok")) return as("tiktok_ads");
    if (META.test(source) || (!source && origin.fbclid)) return as("meta_ads");
    if (/^(google|youtube|adwords)/.test(source)) return as("google_ads");
    return as("outro_ads");
  }
  // Do aplicativo para o vizantu.pet e de lá para o formulário: veio do aplicativo.
  if (app && (!source || SOURCES.find(([rule]) => rule.test(source))?.[1] === "site")) return as(app);
  if (source) return as(SOURCES.find(([rule]) => rule.test(source))?.[1] ?? "outro");
  const host = hostOf(origin.referrer);
  // Vir de lp. ou lps. é recarregar a própria página, não é uma origem.
  if (/(^|\.)lps?\.vizantu\.pet$/.test(host)) return as("direto");
  if (host === "vizantu.pet") return as("site");
  if (host) return as(HOSTS.find(([rule]) => rule.test(host))?.[1] ?? "outro");
  return as(origin.fbclid ? "facebook" : "direto");
}

/** A origem de quem chamou pelo botão de WhatsApp de um anúncio da Meta. A
 * mensagem traz o título e o número do anúncio, não o nome da campanha. */
export function adOrigin(ad: CrmAd): Origin {
  const from = `${ad.app ?? ""} ${ad.url ?? ""}`.toLowerCase();
  const name = [ad.title, ad.sourceId].filter(Boolean).join(" · ");
  return { utm_source: from.includes("instagram") ? "instagram" : /facebook|fb\.(me|com)/.test(from) ? "facebook" : "meta", utm_medium: "paid_social", ...(name ? { utm_content: name } : {}) };
}

/** Quem preencheu o formulário esteve no site: sem outra pista, veio dele. */
export const siteChannel = (channel: string): string => (channel === "direto" ? "site" : channel);
/** Nenhuma pista além da página: o navegador não disse de onde a pessoa saiu. */
export const cameStraight = (origin: Origin) => !origin.utm_source && !origin.app && !origin.fbclid && !origin.ttclid && !googleClick(origin) && (!hostOf(origin.referrer) || OURS.test(hostOf(origin.referrer)));

/** As linhas da origem que valem ler, já com nome de gente. */
export function originLines(origin: Origin, paid: boolean): { label: string; value: string }[] {
  const lines: [string, string | undefined][] = [
    ["Campanha", origin.utm_campaign], [paid ? "Conjunto ou palavra" : "Termo", origin.utm_term], [paid ? "Anúncio" : "Lugar do link", origin.utm_content],
    ["Fonte e meio", [origin.utm_source, origin.utm_medium].filter(Boolean).join(" / ") || undefined], ["Abriu pelo app", origin.app], ["Veio de", hostOf(origin.referrer) || undefined], ["Página de entrada", origin.pagina_entrada?.split("?")[0].replace(/^https?:\/\/|\/$/g, "")],
  ];
  return lines.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

// ---------- Links prontos ----------

export const PAGES = [
  { id: "https://lp.vizantu.pet/", label: "Página completa", hint: "lp.vizantu.pet" },
  { id: "https://lps.vizantu.pet/", label: "Página simples", hint: "lps.vizantu.pet" },
  { id: "https://vizantu.pet/", label: "Site da busca", hint: "vizantu.pet" },
];

type Preset = {
  id: string; label: string; source: string; medium: string;
  /** Preenchido pela plataforma na hora do clique. */
  auto?: { campaign?: string; term?: string; content?: string };
  /** Lugares prontos para escolher. */
  places?: string[];
  where: string;
};
export const LINKS: Preset[] = [
  { id: "meta", label: "Anúncio no Instagram e Facebook", source: "{{site_source_name}}", medium: "paid_social", auto: { campaign: "{{campaign.name}}", term: "{{adset.name}}", content: "{{ad.name}}" }, where: "No anúncio, em Rastreamento, cole no campo Parâmetros de URL. No campo do site, coloque só o endereço da página." },
  { id: "google", label: "Anúncio no Google", source: "google", medium: "cpc", auto: { term: "{keyword}", content: "{creative}" }, where: "Na campanha, em Configurações, Opções de URL, cole no campo Sufixo do URL final." },
  { id: "tiktok", label: "Anúncio no TikTok", source: "tiktok", medium: "paid_social", auto: { campaign: "__CAMPAIGN_NAME__", term: "__AID_NAME__", content: "__CID_NAME__" }, where: "No anúncio, cole nos parâmetros da URL de destino. Em campanha Smart+, confira a prévia do link: lá alguns nomes mudam." },
  { id: "instagram", label: "Instagram", source: "instagram", medium: "social", places: ["bio", "stories", "direct", "destaque"], where: "Use este link no lugar que você escolheu." },
  { id: "tiktok-bio", label: "TikTok", source: "tiktok", medium: "social", places: ["bio"], where: "Use este link na bio do TikTok." },
  { id: "whatsapp", label: "WhatsApp", source: "whatsapp", medium: "mensagem", places: ["conversa", "status", "grupo", "assinatura"], where: "Mande este link na conversa." },
  { id: "email", label: "E-mail", source: "email", medium: "email", places: ["assinatura", "convite", "novidades"], where: "Use este link no e-mail." },
  { id: "indicacao", label: "Indicação ou parceiro", source: "indicacao", medium: "parceiro", where: "Coloque o nome do parceiro no lugar do link e mande para ele." },
  { id: "evento", label: "Evento, cartão ou QR code", source: "evento", medium: "impresso", places: ["qrcode", "cartao", "panfleto"], where: "Gere o QR code com este link." },
];

/** "Dia das Mães 2027" vira "dia-das-maes-2027": minúscula, sem acento e sem espaço. */
export const slug = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

export function buildLink(id: string, page: string, given: { campaign?: string; content?: string } = {}): { url: string; params: string; missing: boolean } {
  const preset = LINKS.find((item) => item.id === id) ?? LINKS[0];
  const campaign = preset.auto?.campaign ?? slug(given.campaign ?? "");
  const parts: [string, string | undefined][] = [
    ["utm_source", preset.source], ["utm_medium", preset.medium], ["utm_campaign", campaign], ["utm_term", preset.auto?.term], ["utm_content", preset.auto?.content ?? slug(given.content ?? "")],
  ];
  // As chaves da plataforma não podem ser codificadas: ela procura o texto exato.
  const params = parts.filter(([, value]) => value).map(([key, value]) => `${key}=${value}`).join("&");
  return { params, url: `${page}?${params}`, missing: !campaign };
}
