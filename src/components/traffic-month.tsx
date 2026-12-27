"use client";

// Tráfego do mês: quem o anúncio alcançou, quem veio para o perfil e para o
// WhatsApp, quem comprou e quanto custou. As contas ficam em lib/results/traffic.ts.

import { useState, type CSSProperties } from "react";
import { AdPreviews } from "./ad-previews";
import type { AdPreview } from "@/lib/results/types";
import { Info, type How } from "@/components/info";
import { ChannelMark } from "@/components/crm-icons";
import { plural, reais } from "@/components/finance-month";
import { formatDateTime } from "@/lib/dates";
import { chartStep, each, stageTotals, trafficMoney, type TrafficMonth as Month } from "@/lib/results/traffic";

const number = (value: number) => value.toLocaleString("pt-BR");
const decimal = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const money = (cents: number | null) => (cents === null ? "–" : reais(cents));
const percent = (part: number, whole: number) => `${whole ? Math.round((part / whole) * 100) : 0}%`;

/** O que a fonte não informa some da tela: zero ali seria mentira. */
const hides = ({ unknown }: Pick<Month, "unknown">, item: NonNullable<Month["unknown"]>[number]) => unknown?.includes(item) ?? false;

type Fact = { label: string; value: string; detail?: string; how?: How };
/** "R$ 10,00 ÷ 2 = R$ 5,00". Sem divisor não há conta para mostrar. */
const split = (cents: number, by: number, unit: string, result: number | null) =>
  result === null ? undefined : `${reais(cents)} ÷ ${number(by)} ${unit} = ${money(result)}`;
const Facts = ({ items }: { items: Fact[] }) => (
  <dl className="tr-facts">
    {items.map((item) => (
      <div key={item.label}>
        <dt>
          {item.label}
          <Info label={item.label} how={item.how} />
        </dt>
        <dd>{item.value}</dd>
        {item.detail && <dd>{item.detail}</dd>}
      </div>
    ))}
  </dl>
);

export function TrafficMonth({
  month,
  manageCovers,
}: {
  manageCovers?: boolean;
  month: Month;
}) {
  const { total, buyers } = month;
  const [noSales, noFresh, noFollowers] = [hides(month, "compradores"), hides(month, "novos"), hides(month, "seguidores")];
  const known = buyers.people - buyers.fresh;
  const engagement = [
    ["Reações", total.reactions],
    ["Comentários", total.comments],
    ["Compartilhamentos", total.shares],
    ["Salvos", total.saves],
    ["Vídeos até o fim", total.finished],
  ] as const;
  const last = month.months.at(-1),
    prior = month.months.at(-2);
  const reference = (field: "spent" | "followers" | "views" | "reach" | "conversations") => {
    if (!prior || !last || prior.partial || !prior[field] || last[field] !== total[field]) return undefined;
    const value = field === "spent" ? reais(prior[field]) : number(prior[field]);
    const diff = (total[field] / prior[field] - 1) * 100;
    return prior.label + " · " + value + (last.partial ? " (mês completo)" : " · " + (diff > 0 ? "+" : "") + decimal(diff) + "%");
  };
  const comparisons = [
    reference("spent"),
    reference("reach"),
    reference("views"),
    undefined,
    reference("followers"),
    reference("conversations"),
  ];
  const metrics: (Fact & { hidden?: boolean })[] = [
    {
      label: "Investido",
      value: reais(total.spent),
      detail: month.source,
      how: { text: "Tudo o que a Meta cobrou pelos anúncios no período, somando todas as campanhas." },
    },
    {
      label: "Pessoas alcançadas",
      value: number(total.reach),
      detail: total.reach ? `Viram um anúncio ${decimal(total.impressions / total.reach)} vezes, em média` : undefined,
      how: {
        text: "Pessoas diferentes que viram algum anúncio. A média é o número de exibições dividido por elas.",
        sum: total.reach
          ? `${number(total.impressions)} exibições ÷ ${number(total.reach)} pessoas = ${decimal(total.impressions / total.reach)}`
          : undefined,
      },
    },
    {
      label: "Visualizações de vídeo",
      value: number(total.views),
      detail: "De 3 segundos ou mais",
      how: { text: "Vezes em que um vídeo passou de 3 segundos. A mesma pessoa pode contar mais de uma vez." },
    },
    {
      label: "Visitas ao perfil",
      hidden: hides(month, "visitas"),
      value: number(total.visits),
      detail: "Vindas dos anúncios",
      how: { text: "Vezes em que alguém abriu o perfil do Instagram depois de ver um anúncio." },
    },
    {
      label: "Seguidores novos",
      hidden: noFollowers,
      value: number(total.followers),
      detail: "Vindos dos anúncios",
      how: { text: "Só quem a Meta liga a um anúncio. Quem seguiu por conta própria não entra." },
    },
    {
      label: "Conversas",
      value: number(total.conversations),
      detail: "Começadas no WhatsApp",
      how: {
        text: `Conversas que a Meta conta depois do clique.${noSales ? "" : ` O Tintim reconheceu ${number(buyers.contacts)} contatos, porque cada um conta de um jeito.`}`,
      },
    },
    {
      label: "Compradores",
      hidden: noSales,
      value: number(buyers.people),
      detail: buyers.people && !noFresh
        ? known ? `${number(buyers.fresh)} ${buyers.fresh === 1 ? "novo" : "novos"} e ${number(known)} que já ${known === 1 ? "conhecia" : "conheciam"} a marca` : plural(buyers.fresh, "cliente novo", "clientes novos")
        : "Vindos de anúncio",
      how: {
        text: "Pessoas que clicaram em um anúncio e compraram depois do clique, pela conversa ou pela marca de compra no Tintim.",
        sum: buyers.contacts
          ? `${number(buyers.people)} ÷ ${number(buyers.contacts)} contatos = ${percent(buyers.people, buyers.contacts)} compraram`
          : undefined,
      },
    },
  ];
  return (
    <section className="pc-report pc-service tr-month">
      <h2>{month.source}</h2>
      <p className="pc-muted pc-span">{month.days}{month.readAt ? ` · Atualizado em ${formatDateTime(month.readAt)}` : ""}</p>
      <div className="pc-metrics">
        {metrics.map((item, i) => item.hidden ? null : (
          <div key={item.label}>
            <span>
              {item.label}
              <Info label={item.label} how={item.how} />
            </span>
            <strong>{item.value}</strong>
            {item.detail && <small>{item.detail}</small>}
            {comparisons[i] && <small className="tr-prev">{comparisons[i]}</small>}
          </div>
        ))}
      </div>
      <div className="pc-sections">
        <Funnel month={month} />
        <Money month={month} />
        <Channels month={month} />
        <Stage month={month} stage="topo" />
        <Stage month={month} stage="fundo" />
        {engagement.some(([, value]) => value > 0) && (
          <article>
            <h3>Engajamento</h3>
            <p>
              {number(total.engagement)} interações com os anúncios. A Meta soma aqui também os vídeos vistos e os cliques.
            </p>
            <Facts items={engagement.map(([label, value]) => ({ label, value: number(value) }))} />
          </article>
        )}
        <Ages ages={month.ages} />
        <Evolution
          title="Mês a mês"
          first={noFollowers ? "conversations" : "followers"}
          points={month.months.map((item) => ({ ...item, ...(noFollowers && { followers: undefined }), short: item.label.slice(0, 3) }))}
        />
        <Evolution
          title="Dia a dia"
          first="conversations"
          points={month.daily.map((item) => ({ ...item, ...(noFollowers && { followers: undefined }), label: `Dia ${item.day}`, short: String(item.day) }))}
        />
        <Ads month={month} manageCovers={manageCovers} />
      </div>
      {month.notes.length > 0 && (
        <details>
          <summary>Como a conta é feita</summary>
          {month.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </details>
      )}
    </section>
  );
}

// ---------- Funil ----------

export function FunnelChart({ total, buyers, unknown }: import("@/lib/results/types").AdFunnel & Pick<Month, "unknown">) {
  const [noSales, noFollowers] = [hides({ unknown }, "compradores"), hides({ unknown }, "seguidores")];
  const profile = total.visits > 0 || total.followers > 0;
  const whatsapp = total.conversations > 0 || buyers.contacts > 0 || buyers.people > 0;
  const metric = (amount: number, label: string) => (
    <div className="tr-step">
      <b>{number(amount)}</b>
      <span>{label}</span>
    </div>
  );
  return (
    <div className="tr-funnel">
      {metric(total.reach, "pessoas alcançadas")}
      {(profile || whatsapp) && (
        <div className="tr-paths">
          {profile && (
            <div data-path="perfil">
              {!hides({ unknown }, "visitas") && metric(total.visits, "Visitas ao perfil")}
              {!noFollowers && metric(total.followers, "Novos seguidores")}
            </div>
          )}
          {whatsapp && (
            <div data-path="whatsapp">
              {metric(total.conversations, "Conversas na Meta")}
              {!noSales && metric(buyers.contacts, "Contatos no Tintim")}
              {!noSales && metric(buyers.people, buyers.people === 1 ? "Comprador" : "Compradores")}
            </div>
          )}
        </div>
      )}
      <div className="tr-yield">
        {total.followers > 0 && total.visits > 0 && (
          <span>
            <ChannelMark id="instagram" size={22} />1 seguidor a cada {decimal(total.visits / total.followers)} visitas
          </span>
        )}
        {buyers.contacts > 0 && (
          <span>
            <ChannelMark id="whatsapp" size={22} />
            {buyers.people > 0 && buyers.people / buyers.contacts < 0.005 ? "Menos de 1%" : percent(buyers.people, buyers.contacts)} compraram após o clique
          </span>
        )}
      </div>
    </div>
  );
}

function Funnel({ month: { total, buyers, notes, unknown } }: { month: Month }) {
  if (!total.reach) return null;
  const origin = notes.find((n) => n.includes("antes de clicar"));
  return (
    <article className="pc-wide">
      <h3>O caminho de quem viu o anúncio</h3>
      <FunnelChart total={total} buyers={buyers} unknown={unknown} />
      <p className="pc-when">
        A largura indica a etapa.{hides({ unknown }, "compradores") ? "" : " A Meta conta conversas e o Tintim identifica contatos."}{" "}
        {notes.find((n) => n.includes("histórico"))} {origin}
      </p>
    </article>
  );
}

// ---------- Dinheiro ----------

function Money({ month }: { month: Month }) {
  const { total, buyers, customers } = month;
  const sum = trafficMoney(month);
  const top = stageTotals(month, "topo");
  const bottom = stageTotals(month, "fundo");
  if (!total.spent) return null;
  const [noSales, noFresh, noFollowers] = [hides(month, "compradores"), hides(month, "novos"), hides(month, "seguidores")];
  // Venda sem valor na conversa: dizer quanto voltou por real daria zero.
  const noBack = noSales || (buyers.sales > 0 && !buyers.priced);
  const deep = top.spent > 0 && !noFollowers;
  return (
    <article className="pc-wide">
      <h3>O que cada real trouxe</h3>
      {(!noBack || deep || month.bio) && <div className="tr-back">
        {!noBack && <div>
          <span>
            Venda direta
            <Info
              label="Venda direta"
              how={{
                text: "Vendas de quem clicou no anúncio e comprou depois, divididas por toda a verba do período.",
                sum: sum.back === null ? undefined : `${reais(buyers.cents)} ÷ ${reais(total.spent)} = ${money(Math.round(sum.back * 100))}`,
              }}
            />
          </span>
          <strong>{money(sum.back === null ? null : Math.round(sum.back * 100))}</strong>
          <p>
            em vendas identificadas para cada R$ 1 investido. Foram {reais(buyers.cents)} em{" "}
            {plural(buyers.sales, "venda", "vendas")} de quem veio de anúncio
            {buyers.priced < buyers.sales && `, com valor em ${buyers.priced} delas`}.
          </p>
        </div>}
        {month.bio && (
          <div>
            <span>Pelo link da bio do Instagram</span>
            <strong>{month.bio.cents ? reais(month.bio.cents) : plural(month.bio.sales, "venda", "vendas")}</strong>
            <p>
              em {plural(month.bio.sales, "venda", "vendas")} de quem chegou pelo perfil
              {month.bio.cents > 0 && month.bio.priced < month.bio.sales && `, com valor em ${month.bio.priced} delas`}. A pessoa pode ter
              visto um anúncio antes, mas o Tintim não mostra, então fica fora da conta dos anúncios.
            </p>
          </div>
        )}
        {deep && (
          <div>
            <span>O que o topo deixou</span>
            <strong>{number(top.followers)} seguidores</strong>
            <p>
              {!hides(month, "visitas") && `e ${number(top.visits)} visitas ao perfil, `}com {reais(top.spent)} da verba. São pessoas que continuam vendo a marca e
              ainda não entram na conta da venda direta.
            </p>
          </div>
        )}
      </div>}
      <h4>Quanto custa trazer</h4>
      <Facts
        items={([
          {
            hidden: noSales,
            label: "Custo por comprador",
            value: money(sum.cac),
            detail: buyers.people
              ? `Toda a verba dividida por ${plural(buyers.people, "comprador", "compradores")}`
              : "Ninguém de anúncio comprou ainda",
            how: {
              text: "Toda a verba de anúncio do período, dividida por quem clicou e comprou, já sendo cliente ou não.",
              sum: split(total.spent, buyers.people, "compradores", sum.cac),
            },
          },
          {
            hidden: noSales || noFresh,
            label: "CAC estimado",
            value: money(sum.freshCac),
            detail: buyers.fresh
              ? `Só ${buyers.fresh === 1 ? "a pessoa" : `as ${buyers.fresh} pessoas`} sem sinal de já ser cliente`
              : "Nenhum comprador novo ainda",
            how: {
              text: "CAC é o custo para ganhar um cliente novo. Usa a mesma verba, mas divide só por quem não tinha sinal de já ser cliente.",
              sum: split(total.spent, buyers.fresh, buyers.fresh === 1 ? "novo" : "novos", sum.freshCac),
            },
          },
          { hidden: !bottom.conversations, label: "Por conversa", value: money(sum.perConversation), detail: "Só a verba de fundo", how: { text: "Verba das campanhas de fundo, dividida pelas conversas delas.", sum: split(bottom.spent, bottom.conversations, "conversas", sum.perConversation) } },
          { hidden: noFollowers, label: "Por seguidor", value: money(sum.perFollower), detail: "Só a verba de topo", how: { text: "Verba das campanhas de topo, dividida pelos seguidores delas.", sum: split(top.spent, top.followers, "seguidores", sum.perFollower) } },
          { label: "Por mil pessoas", value: money(sum.perThousand), detail: "Alcançadas pelos anúncios", how: { text: "Verba dividida pelas pessoas alcançadas, vezes mil.", sum: sum.perThousand === null ? undefined : `${reais(total.spent)} ÷ ${number(total.reach)} × 1.000 = ${money(sum.perThousand)}` } },
        ] as (Fact & { hidden?: boolean })[]).filter((item) => !item.hidden)}
      />
      {customers.people > 0 && (
        <>
          <h4>Quanto vale quem compra pelo WhatsApp</h4>
          <Facts
            items={[
              {
                label: "Receita média por cliente",
                value: money(sum.ltv),
                detail: `Média por cliente, em ${number(customers.valued)} com valor`,
                how: {
                  text: "É o LTV visto até aqui: tudo o que os clientes compraram no período, dividido por quem tem valor na conversa. Cresce quando o cliente volta.",
                  sum: split(customers.cents, customers.valued, "clientes", sum.ltv),
                },
              },
              {
                label: "Ticket médio",
                value: money(sum.ticket),
                detail: `Em ${plural(customers.priced, "venda", "vendas")} com valor`,
                how: {
                  text: "Valor médio de cada venda pelo WhatsApp, só entre as que têm valor escrito.",
                  sum: split(customers.cents, customers.priced, "vendas", sum.ticket),
                },
              },
              {
                label: "Voltaram a comprar",
                value: percent(customers.again, customers.people),
                detail: `${number(customers.again)} de ${number(customers.people)} clientes`,
                how: {
                  text: "Clientes que compraram em mais de um dia, divididos por todos que compraram.",
                  sum: customers.people
                    ? `${number(customers.again)} ÷ ${number(customers.people)} = ${percent(customers.again, customers.people)}`
                    : undefined,
                },
              },
              ...(sum.toPay === null
                ? []
                : [
                    {
                      label: "Custo por comprador em tickets",
                      value: `${decimal(sum.toPay)} ${sum.toPay < 2 ? "compra" : "compras"}`,
                      detail: "Equivalência em faturamento, sem descontar custos",
                      how: {
                        text: "Quantas compras do ticket médio somam o que foi gasto para trazer um comprador.",
                        sum: `${money(sum.cac)} ÷ ${money(sum.ticket)} = ${decimal(sum.toPay)}`,
                      },
                    },
                  ]),
            ]}
          />
          <p className="pc-when">
            A média considera todos que compraram pelo WhatsApp, de anúncio ou não, e só o que foi visto {customers.since}. Ele
            cresce conforme o cliente volta. Nenhum destes números desconta o custo do que foi vendido.
          </p>
        </>
      )}
    </article>
  );
}

// ---------- Canais e campanhas ----------

function Channels({ month: { channels, total, buyers } }: { month: Month }) {
  if (!channels.length) return null;
  const known = channels.some((item) => item.sales);
  const loose = buyers.sales - channels.reduce((sum, item) => sum + (item.sales?.count ?? 0), 0);
  const best = [...channels].sort((a, b) => b.conversations - a.conversations)[0];
  return (
    <article className="pc-wide">
      <h3>De onde vieram</h3>
      {best.conversations > 0 && (
        <p>
          {best.name} trouxe {number(best.conversations)} das {number(total.conversations)} conversas.
        </p>
      )}
      <ul className="tr-channels">
        {channels.map((item) => (
          <li key={item.id}>
            <h4>
              <ChannelMark id={item.id} size={32} />
              {item.name}
            </h4>
            <div className="pc-bar">
              <div className="pc-line">
                <span>{plural(item.conversations, "conversa", "conversas")}</span>
                <b>{percent(item.conversations, total.conversations)}</b>
              </div>
              <i data-highlight="true" style={{ width: percent(item.conversations, total.conversations) }} />
            </div>
            <dl>
              {[
                ...(item.sales
                  ? [
                      ["Vendas", number(item.sales.count)],
                      [
                        item.sales.cents && item.sales.priced < item.sales.count
                          ? `Vendido (valor em ${item.sales.priced} de ${item.sales.count})`
                          : "Vendido",
                        item.sales.cents ? reais(item.sales.cents) : item.sales.count ? "valor não aparece" : "–",
                      ],
                    ]
                  : []),
                ["Investido", reais(item.spent)],
                [
                  "Por conversa",
                  money(each(item.spent, item.conversations)),
                  split(item.spent, item.conversations, "conversas", each(item.spent, item.conversations)),
                ],
                ["Pessoas alcançadas", number(item.reach)],
                ["Vídeos vistos", number(item.views)],
                ["Reações", number(item.reactions)],
              ].map(([label, value, sum]) => (
                <div key={label}>
                  <dt>
                    {label}
                    <Info label={label!} how={sum ? { text: "Toda a verba do canal, dividida pelas conversas dele.", sum } : undefined} />
                  </dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      {known && loose > 0 && (
        <p className="pc-when">
          {loose === 1 ? "Mais 1 venda veio" : `Mais ${number(loose)} vendas vieram`} do Instagram ou do Facebook, mas não dá para
          saber de qual dos dois.
        </p>
      )}
      <p className="pc-when">
        O custo por conversa de cada canal usa toda a verba dele, inclusive a de topo. A mesma pessoa pode ser
        alcançada em mais de um canal.
      </p>
    </article>
  );
}

const STAGES = {
  topo: { title: "Topo: ser conhecido", about: "Campanhas que apresentam a marca e levam para o perfil." },
  fundo: { title: "Fundo: vender", about: "Campanhas que buscam conversa ou venda." },
};
function Stage({ month, stage }: { month: Month; stage: "topo" | "fundo" }) {
  const list = month.campaigns.filter((item) => item.stage === stage);
  if (!list.length) return null;
  const sum = stageTotals(month, stage);
  const [noFollowers, noVisits] = [hides(month, "seguidores"), hides(month, "visitas")];
  const main: Fact[] = (
    stage === "topo"
      ? [
          { label: "Seguidores", value: number(sum.followers) },
          { label: "Visitas", value: number(sum.visits) },
          { label: "Vídeos vistos", value: number(sum.views) },
        ]
      : [
          { label: "Conversas", value: number(sum.conversations) },
          { label: "Vídeos vistos", value: number(sum.views) },
          { label: "Seguidores", value: number(sum.followers) },
        ]
  ).filter((item) => !(noFollowers && item.label === "Seguidores") && !(noVisits && item.label === "Visitas"));
  return (
    <article>
      <h3>{STAGES[stage].title}</h3>
      <p>
        {STAGES[stage].about} {percent(sum.spent, month.total.spent)} da verba.
      </p>
      <Facts items={[
          {
            label: "Investido",
            value: reais(sum.spent),
            how: { text: "Soma das campanhas desta etapa.", sum: list.map((item) => reais(item.spent)).join(" + ") + ` = ${reais(sum.spent)}` },
          },
          ...main,
        ]} />
      <ul className="rv-list tr-campaigns">
        {list.map((item, i) => {
          const [count, one, many] = item.goal && !item.visits && !item.conversations
            ? ([item.goal.count, item.goal.one, item.goal.many] as const)
            : stage === "topo" && !noFollowers
              ? ([item.followers, "seguidor", "seguidores"] as const)
              : ([item.conversations, "conversa", "conversas"] as const);
          return (
            <li key={item.name + i}>
              <span>
                {item.name}
                <small>
                  {item.active ? "Ativa" : "Pausada"} · {number(count)} {count === 1 ? one : many} · {money(each(item.spent, count))} cada
                  {stage === "topo" && !noVisits && ` · ${number(item.visits)} visitas`}
                </small>
              </span>
              <b>{reais(item.spent)}</b>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

// ---------- Público ----------

function Ages({ ages }: { ages: Month["ages"] }) {
  const most = Math.max(0, ...ages.flatMap((age) => [age.women, age.men]));
  if (!most) return null;
  const [women, men] = [ages.reduce((sum, age) => sum + age.women, 0), ages.reduce((sum, age) => sum + age.men, 0)];
  return (
    <article>
      <h3>Quem conversou</h3>
      <ul className="crm-legend">
        <li data-who="women">
          <i />
          Mulheres, {number(women)}
        </li>
        <li data-who="men">
          <i />
          Homens, {number(men)}
        </li>
      </ul>
      <ul className="tr-ages">
        {ages.map((age) => (
          <li key={age.label}>
            <span>{age.label}</span>
            <div>
              {(
                [
                  ["women", age.women, "Mulheres"],
                  ["men", age.men, "Homens"],
                ] as const
              ).map(([who, value, label]) => (
                <div key={who} data-who={who}>
                  <i style={{ width: `${(value / most) * 100}%` }} />
                  <b>
                    <span className="sr-only">{label}: </span>
                    {number(value)}
                  </b>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="pc-when">Idade em anos, pela conta da Meta.</p>
    </article>
  );
}

// ---------- Evolução ----------

const SERIES = [
  { id: "followers", label: "Seguidores" },
  { id: "views", label: "Visualizações" },
  { id: "reach", label: "Alcance" },
  { id: "conversations", label: "Conversas" },
  { id: "spent", label: "Investido" },
] as const;
type SeriesId = (typeof SERIES)[number]["id"];
type Point = { label: string; short: string; partial?: boolean } & Partial<Record<SeriesId, number>>;

/** Um dado por vez, sempre em um eixo só. */
function Evolution({ title, points, first }: { title: string; points: Point[]; first: SeriesId }) {
  const [id, setId] = useState<SeriesId>(first);
  const [at, setAt] = useState<number>();
  if (points.length < 2) return null;
  const shown = SERIES.filter((item) => points.some((point) => point[item.id] !== undefined));
  // O dinheiro vem em centavos, e o eixo anda em reais inteiros.
  const read = (point: Point) => (point[id] ?? 0) / (id === "spent" ? 100 : 1);
  const write = (value: number) => (id === "spent" ? reais(Math.round(value * 100)) : number(value));
  const most = Math.max(...points.map(read));
  const step = chartStep(most);
  const best = points.find((point) => read(point) === most)!;
  const few = points.length <= 8;
  const partial = points.find((point) => point.partial);
  const every = (count: number) => Math.ceil(points.length / count);
  const over = at === undefined ? undefined : points[at];
  return (
    <article className="pc-wide">
      <header className="pc-line tr-chartbar">
        <h3>{title}</h3>
        <div className="os-segment" role="group" aria-label={`O que ver em ${title.toLowerCase()}`}>
          {shown.map((item) => (
            <button key={item.id} type="button" aria-pressed={item.id === id} onClick={() => setId(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      </header>
      {most > 0 && (
        <p>
          Maior número: <b>{write(most)}</b>, {best.label.toLowerCase()}.
        </p>
      )}
      <div
        className="tr-chart"
        onPointerLeave={(event) => event.pointerType !== "touch" && setAt(undefined)}
        onBlur={() => setAt(undefined)}
      >
        <div className="os-plot">
          {[0, 1, 2, 3, 4].map((line) => (
            <span key={line} style={{ bottom: `${line * 25}%` }}>
              <em>{write(line * step)}</em>
            </span>
          ))}
          {points.map((point, i) => (
            <button
              key={point.label}
              type="button"
              data-on={i === at}
              data-partial={point.partial}
              style={{ left: `${(i * 100) / points.length}%`, width: `${100 / points.length}%` }}
              aria-label={`${point.label}: ${write(read(point))}${point.partial ? ", ainda não acabou" : ""}`}
              onPointerEnter={() => setAt(i)}
              onFocus={() => setAt(i)}
              onClick={() => setAt(i)}
            >
              <i style={{ height: `${(read(point) / (4 * step)) * 100}%` }}>{few && <b>{write(read(point))}</b>}</i>
              {i % every(14) === 0 && <span className="os-axis-wide">{point.short}</span>}
              {i % every(7) === 0 && <span className="os-axis-narrow">{point.short}</span>}
            </button>
          ))}
          {!few && over && (
            <aside style={{ left: `clamp(74px, ${((at! + 0.5) / points.length) * 100}%, 100% - 74px)` } as CSSProperties}>
              <b>{over.label}</b>
              <div>
                <span>{SERIES.find((item) => item.id === id)!.label}</span>
                <strong>{write(read(over))}</strong>
              </div>
            </aside>
          )}
        </div>
      </div>
      {partial && <p className="pc-when">A barra listrada é de {partial.label.toLowerCase()}, que ainda não acabou.</p>}
    </article>
  );
}

// ---------- Anúncio por anúncio ----------

type Cell = { raw: number | null; label: string; value: string; strong?: boolean; detail?: string };
function Table({ title, about, rows, manageCovers }: { manageCovers?: boolean; title: string; about: string; rows: { name: string; preview?: AdPreview; cells: Cell[] }[] }) {
  const [order, sort] = useState({ index: 0, desc: true });
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => {
    const direction = order.desc ? -1 : 1;
    if (order.index < 0) return direction * a.name.localeCompare(b.name, "pt-BR", { numeric: true });
    const x = a.cells[order.index].raw,
      y = b.cells[order.index].raw;
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return (x - y) * direction;
  });
  const heading = (label: string, index: number) => (
    <th key={label} aria-sort={index !== order.index ? "none" : order.desc ? "descending" : "ascending"}>
      <button onClick={() => sort({ index, desc: index === order.index ? !order.desc : index >= 0 })}>
        {label} <span aria-hidden="true">{index !== order.index ? "↕" : order.desc ? "↓" : "↑"}</span>
      </button>
    </th>
  );
  return (
    <article className="pc-wide">
      <h3>{title}</h3>
      <p>{about}</p>
      <AdPreviews endpoint={manageCovers ? "/design-system/os/capa" : undefined} title={title} rows={sorted}>{label => (
      <table className="crm-rates">
        <thead>
          <tr>
            {heading("Anúncio", -1)}
            {rows[0].cells.map((cell, i) => heading(cell.label, i))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => (
            <tr key={row.preview?.key ?? row.name}>
              <th scope="row">{label(i)}</th>
              {row.cells.map((cell) => (
                <td key={cell.label} data-label={cell.label}>
                  {cell.strong ? <b>{cell.value}</b> : cell.value}
                  {cell.detail && <small>{cell.detail}</small>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      )}</AdPreviews>
    </article>
  );
}
const Ads = ({ month: { ads, profile, unknown }, manageCovers }: { month: Month; manageCovers?: boolean }) => (
  <>
    <Table manageCovers={manageCovers}
      title={ads.some((ad) => ad.conversations) ? "Anúncios que levam para o WhatsApp" : "Anúncios de fundo"}
      about={`${hides({ unknown }, "vendas por anúncio") ? "" : "As vendas são de quem clicou no anúncio e comprou depois. "}“Por conversa” é o gasto dividido pelas conversas.`}
      rows={ads.map((ad) => ({
        name: ad.name,
        preview: ad.preview,
        cells: [
          { raw: ad.spent, label: "Gasto", value: reais(ad.spent) },
          { raw: ad.conversations, label: "Conversas", value: number(ad.conversations) },
          { raw: each(ad.spent, ad.conversations), label: "Por conversa", value: money(each(ad.spent, ad.conversations)) },
          ...(hides({ unknown }, "vendas por anúncio") ? [] : [{ raw: ad.sales, label: "Vendas", value: number(ad.sales), strong: true },
          {
            raw: ad.priced ? ad.cents : null,
            label: "Vendido",
            value: ad.cents ? reais(ad.cents) : "–",
            strong: true,
            detail: ad.sales > ad.priced ? (ad.priced ? `valor em ${ad.priced} de ${ad.sales}` : "valor não aparece") : undefined,
          }]),
        ],
      }))}
    />
    <Table manageCovers={manageCovers}
      title={hides({ unknown }, "visitas") ? "Anúncios de topo" : "Anúncios que levam para o perfil"}
      about="Apresentam a marca, sem abrir conversa. Cada custo é o gasto dividido pelo resultado."
      rows={profile.map((ad) => ({
        name: ad.name,
        preview: ad.preview,
        cells: [
          { raw: ad.spent, label: "Gasto", value: reais(ad.spent) },
          ...(hides({ unknown }, "visitas") ? [] : [{ raw: ad.visits, label: "Visitas", value: number(ad.visits) },
          { raw: each(ad.spent, ad.visits), label: "Por visita", value: money(each(ad.spent, ad.visits)) }]),
          ...(hides({ unknown }, "seguidores") ? [] : [{ raw: ad.followers, label: "Seguidores", value: number(ad.followers), strong: true },
          { raw: each(ad.spent, ad.followers), label: "Por seguidor", value: money(each(ad.spent, ad.followers)) }]),
        ],
      }))}
    />
  </>
);
