"use client";

// Tráfego do mês: quem o anúncio alcançou, quem veio para o perfil e para o
// WhatsApp, quem comprou e quanto custou. As contas ficam em lib/results/traffic.ts.

import { useState, type CSSProperties, type ReactNode } from "react";
import { ChannelMark } from "@/components/crm-icons";
import { plural, reais } from "@/components/finance-month";
import { chartStep, each, stageTotals, trafficMoney, type TrafficMonth as Month } from "@/lib/results/traffic";

const number = (value: number) => value.toLocaleString("pt-BR");
const decimal = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const money = (cents: number | null) => (cents === null ? "–" : reais(cents));
const percent = (part: number, whole: number) => `${whole ? Math.round((part / whole) * 100) : 0}%`;

type Fact = { label: string; value: string; detail?: string };
const Facts = ({ items }: { items: Fact[] }) => <dl className="tr-facts">{items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd>{item.detail && <dd>{item.detail}</dd>}</div>)}</dl>;

export function TrafficMonth({ month, short }: { month: Month; /** No Relatório vão só os números principais. */ short?: boolean }) {
  const { total, buyers } = month;
  const known = buyers.people - buyers.fresh;
  const engagement = [["Reações", total.reactions], ["Comentários", total.comments], ["Compartilhamentos", total.shares], ["Salvos", total.saves], ["Vídeos até o fim", total.finished]] as const;
  const metrics: Fact[] = [
    { label: "Investido", value: reais(total.spent), detail: month.source },
    { label: "Pessoas alcançadas", value: number(total.reach), detail: total.reach ? `Viram um anúncio ${decimal(total.impressions / total.reach)} vezes, em média` : undefined },
    { label: "Visualizações de vídeo", value: number(total.views), detail: "De 3 segundos ou mais" },
    { label: "Visitas ao perfil", value: number(total.visits), detail: "Vindas dos anúncios" },
    { label: "Seguidores novos", value: number(total.followers), detail: "Vindos dos anúncios" },
    { label: "Conversas", value: number(total.conversations), detail: "Começadas no WhatsApp" },
    { label: "Compradores", value: number(buyers.people), detail: buyers.people ? `${number(buyers.fresh)} ${buyers.fresh === 1 ? "novo" : "novos"} e ${number(known)} que já ${known === 1 ? "conhecia" : "conheciam"} a loja` : "Vindos de anúncio" },
  ];
  return (
    <section className="pc-report pc-service tr-month">
      <h2>{short ? "Tráfego do mês" : month.source}</h2>
      <p className="pc-muted pc-span">{month.days}</p>
      <div className="pc-metrics">{metrics.map((item) => <div key={item.label}><span>{item.label}</span><strong>{item.value}</strong>{item.detail && <small>{item.detail}</small>}</div>)}</div>
      <div className="pc-sections">
        <Funnel month={month} />
        <Money month={month} />
        <Channels month={month} />
        {!short && (
          <>
            <Stage month={month} stage="topo" />
            <Stage month={month} stage="fundo" />
            {engagement.some(([, value]) => value > 0) && (
              <article>
                <h3>Engajamento</h3>
                <p>{number(total.engagement)} interações com os anúncios. A Meta soma aqui também os vídeos vistos e os cliques.</p>
                <Facts items={engagement.map(([label, value]) => ({ label, value: number(value) }))} />
              </article>
            )}
            <Ages ages={month.ages} />
            <Evolution title="Mês a mês" first="followers" points={month.months.map((item) => ({ ...item, short: item.label.slice(0, 3) }))} />
            <Evolution title="Dia a dia" first="conversations" points={month.daily.map((item) => ({ ...item, label: `Dia ${item.day}`, short: String(item.day) }))} />
            <Ads month={month} />
          </>
        )}
      </div>
      {!short && month.notes.length > 0 && <details><summary>Como a conta é feita</summary>{month.notes.map((note) => <p key={note}>{note}</p>)}</details>}
    </section>
  );
}

// ---------- Funil ----------

const Step = ({ value, label, width }: { value: number; label: string; width: number }) => <div className="tr-step" style={{ width: `${width}%` }}><b>{number(value)}</b><span>{label}</span></div>;
/** A passagem de uma etapa para a outra, com a largura de cada uma. */
const Neck = ({ from, to, children }: { from: number; to: number; children?: ReactNode }) => (
  <div className="tr-neck">
    <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d={`M${50 - from / 2} 0H${50 + from / 2}L${50 + to / 2} 10H${50 - to / 2}Z`} /></svg>
    {children && <small>{children}</small>}
  </div>
);
const GAP = 4;

function Funnel({ month: { total, buyers } }: { month: Month }) {
  if (!total.reach) return null;
  const paths = [
    { id: "perfil", mark: "instagram", title: "Para o perfil", steps: [
      { label: "visitas ao perfil", value: total.visits, next: total.followers ? `1 seguidor a cada ${decimal(total.visits / total.followers)} visitas` : "" },
      { label: "seguidores novos", value: total.followers, next: "" },
    ] },
    { id: "whatsapp", mark: "whatsapp", title: "Para o WhatsApp", steps: [
      { label: "conversas, na conta da Meta", value: total.conversations, next: "" },
      { label: "contatos reconhecidos no Tintim", value: buyers.contacts, next: buyers.contacts ? `${percent(buyers.people, buyers.contacts)} compraram` : "" },
      { label: buyers.people === 1 ? "pessoa comprou" : "pessoas compraram", value: buyers.people, next: "" },
    ] },
  ].filter((path) => path.steps[0].value > 0);
  const column = (100 - GAP * (paths.length - 1)) / Math.max(1, paths.length);
  const last = total.views ? 88 : 100;
  return (
    <article className="pc-wide">
      <h3>O caminho de quem viu o anúncio</h3>
      <div className="tr-funnel">
        <Step value={total.reach} label="pessoas alcançadas" width={100} />
        {total.views > 0 && <><Neck from={100} to={last}>A mesma pessoa pode ver mais de um vídeo</Neck><Step value={total.views} label="vídeos vistos por 3 segundos ou mais" width={last} /></>}
        {paths.length > 0 && (
          <>
            <div className="tr-neck tr-split">
              <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
                {paths.map((path, i) => {
                  const [top, bottom] = [(100 - last) / 2 + (last / paths.length) * i, (column + GAP) * i];
                  return <path key={path.id} data-path={path.id} d={`M${top} 0H${top + last / paths.length}C${top + last / paths.length} 6 ${bottom + column} 4 ${bottom + column} 10H${bottom}C${bottom} 4 ${top} 6 ${top} 0Z`} />;
                })}
              </svg>
            </div>
            <div className="tr-paths" style={{ gridTemplateColumns: `repeat(${paths.length}, minmax(0, 1fr))`, columnGap: `${GAP}%` }}>
              {paths.map((path) => (
                <div key={path.id} data-path={path.id}>
                  <h4><ChannelMark id={path.mark} size={26} />{path.title}</h4>
                  {path.steps.map((step, i) => {
                    const width = 100 - i * 13;
                    return <div key={step.label}><Step {...step} width={width} />{i < path.steps.length - 1 && <Neck from={width} to={width - 13}>{step.next}</Neck>}</div>;
                  })}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <p className="pc-when">O desenho mostra a ordem das etapas, e a largura não segue a proporção dos números. Quem segue o perfil hoje pode comprar depois, e essa venda não aparece ligada ao anúncio.</p>
    </article>
  );
}

// ---------- Dinheiro ----------

function Money({ month }: { month: Month }) {
  const { total, buyers, customers } = month;
  const sum = trafficMoney(month);
  const top = stageTotals(month, "topo");
  if (!total.spent) return null;
  return (
    <article className="pc-wide">
      <h3>O que cada real trouxe</h3>
      <div className="tr-back">
        <div>
          <span>Venda direta</span>
          <strong>{money(sum.back === null ? null : Math.round(sum.back * 100))}</strong>
          <p>de volta para cada R$ 1 investido. Foram {reais(buyers.cents)} em {plural(buyers.sales, "venda", "vendas")} de quem veio de anúncio{buyers.priced < buyers.sales && `, com valor em ${buyers.priced} delas`}.</p>
        </div>
        {top.spent > 0 && (
          <div>
            <span>O que o topo deixou</span>
            <strong>{number(top.followers)} seguidores</strong>
            <p>e {number(top.visits)} visitas ao perfil, com {reais(top.spent)} da verba. São pessoas que continuam vendo a loja e ainda não entram na conta da venda direta.</p>
          </div>
        )}
      </div>
      <h4>Quanto custa trazer</h4>
      <Facts items={[
        { label: "CAC de anúncio", value: money(sum.cac), detail: buyers.people ? `Toda a verba dividida por ${plural(buyers.people, "comprador", "compradores")}` : "Ninguém de anúncio comprou ainda" },
        { label: "CAC de cliente novo", value: money(sum.freshCac), detail: buyers.fresh ? `Só ${buyers.fresh === 1 ? "a pessoa" : `as ${buyers.fresh} pessoas`} sem sinal de já ser cliente` : "Nenhum comprador novo ainda" },
        { label: "Por conversa", value: money(sum.perConversation), detail: "Só a verba de WhatsApp" },
        { label: "Por seguidor", value: money(sum.perFollower), detail: "Só a verba de perfil" },
        { label: "Por mil pessoas", value: money(sum.perThousand), detail: "Alcançadas pelos anúncios" },
      ]} />
      {customers.people > 0 && (
        <>
          <h4>Quanto vale quem compra pelo WhatsApp</h4>
          <Facts items={[
            { label: "LTV até agora", value: money(sum.ltv), detail: `Média por cliente, em ${number(customers.valued)} com valor` },
            { label: "Ticket médio", value: money(sum.ticket), detail: `Em ${plural(customers.priced, "venda", "vendas")} com valor` },
            { label: "Voltaram a comprar", value: percent(customers.again, customers.people), detail: `${number(customers.again)} de ${number(customers.people)} clientes` },
            ...(sum.toPay === null ? [] : [{ label: "Para pagar o CAC", value: `${decimal(sum.toPay)} ${sum.toPay < 2 ? "compra" : "compras"}`, detail: "Do ticket médio, em faturamento" }]),
          ]} />
          <p className="pc-when">O LTV conta todos que compraram pelo WhatsApp, de anúncio ou não, e só o que foi visto {customers.since}. Ele cresce conforme o cliente volta. Nenhum destes números desconta o custo dos produtos.</p>
        </>
      )}
    </article>
  );
}

// ---------- Canais e campanhas ----------

function Channels({ month: { channels, total } }: { month: Month }) {
  if (!channels.length) return null;
  const best = [...channels].sort((a, b) => b.conversations - a.conversations)[0];
  return (
    <article className="pc-wide">
      <h3>De onde vieram</h3>
      {best.conversations > 0 && <p>{best.name} trouxe {number(best.conversations)} das {number(total.conversations)} conversas.</p>}
      <ul className="tr-channels">
        {channels.map((item) => (
          <li key={item.id}>
            <h4><ChannelMark id={item.id} size={32} />{item.name}</h4>
            <div className="pc-bar">
              <div className="pc-line"><span>{plural(item.conversations, "conversa", "conversas")}</span><b>{percent(item.conversations, total.conversations)}</b></div>
              <i data-highlight="true" style={{ width: percent(item.conversations, total.conversations) }} />
            </div>
            <dl>
              {([["Investido", reais(item.spent)], ["Por conversa", money(each(item.spent, item.conversations))], ["Pessoas alcançadas", number(item.reach)], ["Vídeos vistos", number(item.views)], ["Reações", number(item.reactions)]]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
          </li>
        ))}
      </ul>
      <p className="pc-when">O custo por conversa de cada canal usa toda a verba dele, inclusive a de topo, que busca seguidor. A mesma pessoa pode ser alcançada em mais de um canal.</p>
    </article>
  );
}

const STAGES = {
  topo: { title: "Topo: ser conhecido", about: "Campanhas que levam para o perfil." },
  fundo: { title: "Fundo: vender", about: "Campanhas que levam para o WhatsApp." },
};
function Stage({ month, stage }: { month: Month; stage: "topo" | "fundo" }) {
  const list = month.campaigns.filter((item) => item.stage === stage);
  if (!list.length) return null;
  const sum = stageTotals(month, stage);
  const main: Fact[] = stage === "topo"
    ? [{ label: "Seguidores", value: number(sum.followers) }, { label: "Visitas", value: number(sum.visits) }, { label: "Vídeos vistos", value: number(sum.views) }]
    : [{ label: "Conversas", value: number(sum.conversations) }, { label: "Vídeos vistos", value: number(sum.views) }, { label: "Seguidores", value: number(sum.followers) }];
  return (
    <article>
      <h3>{STAGES[stage].title}</h3>
      <p>{STAGES[stage].about} {percent(sum.spent, month.total.spent)} da verba.</p>
      <Facts items={[{ label: "Investido", value: reais(sum.spent) }, ...main]} />
      <ul className="rv-list tr-campaigns">
        {list.map((item) => {
          const [count, one, many] = stage === "topo" ? [item.followers, "seguidor", "seguidores"] as const : [item.conversations, "conversa", "conversas"] as const;
          return <li key={item.name}><span>{item.name}<small>{item.active ? "Ativa" : "Pausada"} · {plural(count, one, many)} · {money(each(item.spent, count))} cada{stage === "topo" && ` · ${number(item.visits)} visitas`}</small></span><b>{reais(item.spent)}</b></li>;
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
      <ul className="crm-legend"><li data-who="women"><i />Mulheres, {number(women)}</li><li data-who="men"><i />Homens, {number(men)}</li></ul>
      <ul className="tr-ages">
        {ages.map((age) => (
          <li key={age.label}>
            <span>{age.label}</span>
            <div>{([["women", age.women, "Mulheres"], ["men", age.men, "Homens"]] as const).map(([who, value, label]) => <div key={who} data-who={who}><i style={{ width: `${(value / most) * 100}%` }} /><b><span className="sr-only">{label}: </span>{number(value)}</b></div>)}</div>
          </li>
        ))}
      </ul>
      <p className="pc-when">Idade em anos, pela conta da Meta.</p>
    </article>
  );
}

// ---------- Evolução ----------

const SERIES = [
  { id: "followers", label: "Seguidores" }, { id: "views", label: "Visualizações" }, { id: "reach", label: "Alcance" },
  { id: "conversations", label: "Conversas" }, { id: "spent", label: "Investido" },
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
        <div className="os-segment" role="group" aria-label={`O que ver em ${title.toLowerCase()}`}>{shown.map((item) => <button key={item.id} type="button" aria-pressed={item.id === id} onClick={() => setId(item.id)}>{item.label}</button>)}</div>
      </header>
      {most > 0 && <p>Maior número: <b>{write(most)}</b>, {best.label.toLowerCase()}.</p>}
      <div className="tr-chart" onPointerLeave={(event) => event.pointerType !== "touch" && setAt(undefined)} onBlur={() => setAt(undefined)}>
        <div className="os-plot">
          {[0, 1, 2, 3, 4].map((line) => <span key={line} style={{ bottom: `${line * 25}%` }}><em>{write(line * step)}</em></span>)}
          {points.map((point, i) => (
            <button key={point.label} type="button" data-on={i === at} data-partial={point.partial} style={{ left: `${(i * 100) / points.length}%`, width: `${100 / points.length}%` }} aria-label={`${point.label}: ${write(read(point))}${point.partial ? ", ainda não acabou" : ""}`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)}>
              <i style={{ height: `${(read(point) / (4 * step)) * 100}%` }}>{few && <b>{write(read(point))}</b>}</i>
              {i % every(14) === 0 && <span className="os-axis-wide">{point.short}</span>}
              {i % every(7) === 0 && <span className="os-axis-narrow">{point.short}</span>}
            </button>
          ))}
          {!few && over && <aside style={{ left: `clamp(74px, ${((at! + 0.5) / points.length) * 100}%, 100% - 74px)` } as CSSProperties}><b>{over.label}</b><div><span>{SERIES.find((item) => item.id === id)!.label}</span><strong>{write(read(over))}</strong></div></aside>}
        </div>
      </div>
      {partial && <p className="pc-when">A barra listrada é de {partial.label.toLowerCase()}, que ainda não acabou.</p>}
    </article>
  );
}

// ---------- Anúncio por anúncio ----------

type Cell = { label: string; value: string; strong?: boolean; detail?: string };
function Table({ title, about, rows }: { title: string; about: string; rows: { name: string; cells: Cell[] }[] }) {
  if (!rows.length) return null;
  return (
    <article className="pc-wide">
      <h3>{title}</h3>
      <p>{about}</p>
      <table className="crm-rates">
        <thead><tr><th>Anúncio</th>{rows[0].cells.map((cell) => <th key={cell.label}>{cell.label}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.name}><th scope="row">{row.name}</th>{row.cells.map((cell) => <td key={cell.label} data-label={cell.label}>{cell.strong ? <b>{cell.value}</b> : cell.value}{cell.detail && <small>{cell.detail}</small>}</td>)}</tr>)}</tbody>
      </table>
    </article>
  );
}
const Ads = ({ month: { ads, profile } }: { month: Month }) => (
  <>
    <Table title="Anúncios que levam para o WhatsApp" about="As vendas são de quem clicou no anúncio e comprou depois." rows={ads.map((ad) => ({ name: ad.name, cells: [
      { label: "Gasto", value: reais(ad.spent) }, { label: "Conversas", value: number(ad.conversations) }, { label: "Por conversa", value: money(each(ad.spent, ad.conversations)) },
      { label: "Vendas", value: number(ad.sales), strong: true },
      { label: "Vendido", value: ad.cents ? reais(ad.cents) : "–", strong: true, detail: ad.sales > ad.priced ? (ad.priced ? `valor em ${ad.priced} de ${ad.sales}` : "valor não aparece") : undefined },
    ] }))} />
    <Table title="Anúncios que levam para o perfil" about="Trazem visita e seguidor, sem abrir conversa." rows={profile.map((ad) => ({ name: ad.name, cells: [
      { label: "Gasto", value: reais(ad.spent) }, { label: "Visitas", value: number(ad.visits) }, { label: "Por visita", value: money(each(ad.spent, ad.visits)) },
      { label: "Seguidores", value: number(ad.followers), strong: true }, { label: "Por seguidor", value: money(each(ad.spent, ad.followers)) },
    ] }))} />
  </>
);
