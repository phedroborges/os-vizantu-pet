"use client";
// A arquitetura de canais: de onde as pessoas vêm, por qual porta entram e no
// que dá. O resto da tela explica cada pedaço desse caminho.
import { Tally } from "@/components/tally";
import { ArrowRight, ChevronRight, CircleDollarSign, Clock, Inbox, Link2, Percent, Table2, Target, ThumbsDown, TrendingUp, Trophy, UsersRound, type LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { useCrm } from "@/components/crm-context";
import type { LeadFilter } from "@/components/crm-filters";
import { ChannelMark, DoorMark, StageIcon } from "@/components/crm-icons";
import { ago, worth } from "@/components/crm-parts";
import { FlowMap, Legend } from "@/components/flow-map";
import { MonthPicker, plural, reais, shortMonth } from "@/components/finance-month";
import { shortDate } from "@/lib/contract-summary";
import { flows, forecast, funnelStages, inPeriod, results, timeline } from "@/lib/crm/figures";
import { CHANNELS, channelInfo } from "@/lib/crm/origin";
import { CRM_FUNNELS, type CrmFunnel } from "@/lib/crm/types";
import { currentMonthKey } from "@/lib/dates";
import { monthAdd } from "@/lib/finance/calculations";
import { addDays } from "@/lib/plan-schedule";

const percent = (part: number, all: number) => (all ? Math.round((part / all) * 100) : 0);
const SPANS = [{ id: "mes", label: "Mês" }, { id: "ano", label: "Este ano" }, { id: "tudo", label: "Desde o início" }] as const;
type Pick = (patch: Partial<LeadFilter>) => void;

export function CrmChannels({ showLeads, links }: { showLeads: Pick; links: () => void }) {
  const { data, today, adjust, full } = useCrm();
  const now = currentMonthKey();
  const [month, setMonth] = useState(now);
  const [span, setSpan] = useState<(typeof SPANS)[number]["id"]>("mes");
  const [funnel, setFunnel] = useState<CrmFunnel>("aquisicao");
  const [focus, setFocus] = useState("");
  const period = useMemo(() => span === "tudo" ? { from: null, to: null } : span === "ano" ? { from: `${now.slice(0, 4)}-01-01`, to: null } : { from: `${month}-01`, to: addDays(monthAdd(`${month}-01`, 1), -1) }, [span, month, now]);
  const funnelDeals = useMemo(() => data.deals.filter((deal) => deal.funnel === funnel), [data.deals, funnel]);
  const activeStages = useMemo(() => funnelStages(data.stages, funnel), [data.stages, funnel]);
  const arrived = useMemo(() => funnelDeals.filter((deal) => inPeriod(deal.createdAt, period)), [funnelDeals, period]);
  const report = results(data.deals, data.stages, period, funnel);
  const next = forecast(funnelDeals, activeStages);
  const sold = report.won.month + report.won.once;
  const goal = span === "mes" && funnel === "aquisicao" ? data.settings.goalCents : 0;
  const part = Math.min(100, percent(sold, goal));
  const kpis: [LucideIcon, string, string, string | number][] = [
    [Inbox, "violet", funnel === "recorrencia" ? "Entraram no ciclo" : "Leads que chegaram", report.arrived], [Trophy, "green", funnel === "recorrencia" ? "Recompras" : "Vendas", report.won.count], [Percent, "teal", "Fecham a cada 100", report.winRate ?? "–"],
    [Clock, "amber", "Tempo até fechar", report.cycleDays === null ? "–" : report.cycleDays === 0 ? "No dia" : plural(report.cycleDays, "dia", "dias")], [TrendingUp, "blue", "Previsão do funil", reais(Math.round((next.month + next.once) / 100) * 100)],
  ];
  return (
    <div className="crm-channels">
      <div className="crm-span">
        <div className="os-segment" role="group" aria-label="Funil">{CRM_FUNNELS.map((item) => <button type="button" key={item.id} aria-pressed={funnel === item.id} onClick={() => setFunnel(item.id)}>{item.label}</button>)}</div>
        <div className="os-segment" role="group" aria-label="Período">{SPANS.map((item) => <button type="button" key={item.id} aria-pressed={span === item.id} onClick={() => setSpan(item.id)}>{item.label}</button>)}</div>
        {span === "mes" ? <MonthPicker value={month} change={setMonth} latest={now} /> : null}
      </div>
      <section className="pl-surface crm-sold">
        <div className="crm-soldmain">
          <h2>Vendido {span === "mes" ? `em ${shortMonth(month)}` : span === "ano" ? "este ano" : "até hoje"}</h2>
          <p className="fn-big"><Tally>{reais(sold)}</Tally></p>
          <p className="fn-move">{report.won.count ? worth(report.won) : "Nenhuma venda no período"}</p>
          {span !== "mes" || funnel !== "aquisicao" ? null : goal ? <div className="crm-goal"><i role="progressbar" aria-label="Meta do mês" aria-valuemin={0} aria-valuemax={100} aria-valuenow={part}><b style={{ width: `${part}%` }} /></i><small><Target size={13} />{sold >= goal ? `Meta de ${reais(goal)} batida` : `${percent(sold, goal)}% da meta de ${reais(goal)}`}</small></div> : full ? <button type="button" className="pl-text" onClick={adjust}><Target size={15} /> Definir meta do mês</button> : null}
        </div>
        <dl className="crm-kpis">{kpis.map(([Icon, look, label, value]) => <div key={label}><span className="crm-mark" data-look={look}><Icon size={17} /></span><dt>{label}</dt><dd><Tally>{value}</Tally></dd></div>)}</dl>
      </section>

      <section className="pl-surface crm-map">
        <header><div><h2>O caminho até a venda</h2><p>De onde vieram, por qual porta entraram e no que deu.</p></div><Legend items={[["pago", "Anúncio"], ["livre", "Sem anúncio"]]} /></header>
        {arrived.length ? <FlowMap list={flows(arrived)} focus={focus} setFocus={setFocus} showLeads={showLeads} /> : <div className="rl-empty"><Inbox size={28} /><h3>Nenhum lead chegou neste período</h3><p>Troque o período, ou crie um link e comece a divulgar.</p></div>}
      </section>

      <Tiles report={report} focus={focus} setFocus={setFocus} showLeads={showLeads} links={links} />

      {arrived.length ? <Arrivals line={timeline(arrived, period, today)} /> : null}

      <div className="crm-pair">
        <section className="pl-surface crm-steps">
          <header><h2>Até onde chegaram</h2></header>
          {report.arrived ? <ol>{report.funnel.map((step, index) => {
            const stage = data.stages.find((item) => item.id === step.id);
            const before = report.funnel[index - 1]?.count;
            return <li key={step.id} data-look={stage?.color ?? "green"}><span className="crm-mark" data-look={stage?.color ?? "green"}>{stage ? <StageIcon icon={stage.icon} size={16} /> : <Trophy size={16} />}</span><div><p><b>{step.label}</b><strong>{step.count}</strong></p><i><b style={{ width: `${Math.max(step.count ? 2 : 0, percent(step.count, report.arrived))}%` }} /></i></div><small title="Passaram da etapa anterior para esta">{index && before ? `${percent(step.count, before)}%` : ""}</small></li>;
          })}</ol> : <p className="crm-nothing">Ninguém chegou no período.</p>}
          {report.arrived ? <footer>A porcentagem é de quem passou da etapa anterior.</footer> : null}
        </section>
        <section className="pl-surface crm-steps">
          <header><h2>{funnel === "recorrencia" ? "Por que saíram" : "Por que não fecharam"}</h2></header>
          {report.reasons.length ? <ol>{report.reasons.map((reason) => <li key={reason.label} data-look="red"><span className="crm-mark" data-look="red"><ThumbsDown size={15} /></span><div><p><b>{reason.label}</b><strong>{reason.count}</strong></p><i><b style={{ width: `${percent(reason.count, report.reasons[0].count)}%` }} /></i></div><small>{percent(reason.count, report.lost)}%</small></li>)}</ol> : <p className="crm-nothing">Nenhum lead perdido no período.</p>}
        </section>
      </div>
      {arrived.length ? <details className="pl-surface crm-astable"><summary><Table2 size={16} /> Ver os canais em tabela <ChevronRight size={16} /></summary><div className="crm-scrollx"><table><thead><tr><th>Canal</th><th>Leads</th><th>Em aberto</th><th>Vendas</th><th>Perdidos</th><th>Vendido</th></tr></thead><tbody>{report.channels.map((row) => <tr key={row.id}><th scope="row">{channelInfo(row.id).label}</th><td>{row.leads}</td><td>{row.open}</td><td>{row.won}</td><td>{row.lost}</td><td>{worth(row) || "–"}</td></tr>)}</tbody></table></div></details> : null}
    </div>
  );
}

// ---------- Os canais ----------

type Report = ReturnType<typeof results>;
function Tiles({ report, focus, setFocus, showLeads, links }: { report: Report; focus: string; setFocus: (id: string) => void; showLeads: Pick; links: () => void }) {
  const { data, link } = useCrm();
  const [chosen, setChosen] = useState("");
  const rows = new Map(report.channels.map((row) => [row.id, row]));
  const most = Math.max(1, ...report.channels.map((row) => row.leads));
  const lastOf = (id: string) => data.deals.filter((deal) => deal.channel === id).reduce((last, deal) => (deal.createdAt > last ? deal.createdAt : last), "");
  const site = data.deals.filter((deal) => deal.form).reduce((last, deal) => (deal.createdAt > last ? deal.createdAt : last), "");
  const sources = [
    { id: "whatsapp", mark: <DoorMark id="whatsapp" size={36} />, label: "WhatsApp da Vizantu", ok: Boolean(link?.online && link.receiving), text: !link ? "Conferindo…" : !link.configured ? "Não está ligado neste servidor" : link.problem ? "Não respondeu agora" : !link.online ? "Número desconectado" : !link.receiving ? "Falta ligar o recebimento" : link.lastAt ? `Recebendo, última ${ago(link.lastAt)}` : "Ligado, esperando a primeira" },
    { id: "site", mark: <DoorMark id="site" size={36} />, label: "Formulários do site", ok: true, text: site ? `Ligado, último lead ${ago(site)}` : "Ligado, esperando o primeiro lead" },
    { id: "meta", mark: <ChannelMark id="meta_ads" size={36} />, label: "Anúncios da Meta", ok: Boolean(lastOf("meta_ads")), text: lastOf("meta_ads") ? `Reconhecidos sozinhos, último ${ago(lastOf("meta_ads"))}` : "Reconhece sozinho quando chegar o primeiro" },
  ];
  const groups = [true, false].map((paid) => ({ paid, ids: Object.keys(CHANNELS).filter((id) => channelInfo(id).paid === paid && (id !== "outro_ads" || rows.has(id))).sort((x, y) => (rows.get(y)?.leads ?? 0) - (rows.get(x)?.leads ?? 0)) }));
  const detail = chosen ? rows.get(chosen) : undefined;
  const of = (list: Report["campaigns"]) => list.filter((row) => row.id.split("\n")[0] === chosen).map((row) => ({ ...row, name: row.id.split("\n")[1] }));
  const parts: [string, string, ReturnType<typeof of>][] = detail ? [["Campanhas", "campanha", of(report.campaigns)], ["Anúncios", "anúncio", of(report.ads)]] : [];
  return (
    <section className="pl-surface crm-tiles">
      <header><div><h2>Seus canais</h2><p>Clique em um canal para abrir campanhas e anúncios.</p></div><button type="button" className="pc-manage" onClick={links}><Link2 size={15} /> Criar link</button></header>
      <ul className="crm-sources">{sources.map((source) => <li key={source.id} data-ok={source.ok}>{source.mark}<span><b>{source.label}</b><small><i />{source.text}</small></span></li>)}</ul>
      {groups.map(({ paid, ids }) => (
        <div key={String(paid)}>
          <h3>{paid ? "Anúncio" : "Sem anúncio"}</h3>
          <ul>{ids.map((id) => { const row = rows.get(id); return (
            <li key={id}><button type="button" data-empty={!row} data-on={chosen === id || focus === id} aria-expanded={row ? chosen === id : undefined} disabled={!row} onClick={() => setChosen(chosen === id ? "" : id)} onMouseEnter={() => row && setFocus(id)} onMouseLeave={() => setFocus("")}>
              <span><ChannelMark id={id} size={34} /><b>{channelInfo(id).short}</b></span>
              <strong>{row?.leads ?? 0}<small>{row?.leads === 1 ? "lead" : "leads"}</small></strong>
              <i data-paint={paid ? "pago" : "livre"}><b style={{ width: `${percent(row?.leads ?? 0, most)}%` }} /></i>
              <em>{row ? row.won ? <><Trophy size={13} />{plural(row.won, "venda", "vendas")}<CircleDollarSign size={13} />{reais(row.month + row.once)}</> : <>{row.open} em aberto</> : "Ninguém no período"}</em>
            </button></li>
          ); })}</ul>
          {detail && ids.includes(chosen) ? (
            <div className="crm-channeldetail">
              <header><ChannelMark id={chosen} size={30} /><h3>{channelInfo(chosen).label}</h3><button type="button" className="pl-text" onClick={() => showLeads({ channels: [chosen] })}><UsersRound size={15} /> Ver leads <ArrowRight size={14} /></button></header>
              {parts.some(([, , list]) => list.length) ? parts.map(([title, one, list]) => list.length ? <div key={title}><h4>{title}</h4><ol>{list.map((row) => <li key={row.id}><p><b>{row.name}</b><span>{plural(row.leads, "lead", "leads")}{row.won ? ` · ${plural(row.won, "venda", "vendas")}` : ""}</span></p><i data-paint={paid ? "pago" : "livre"}><b style={{ width: `${percent(row.leads, list.reduce((max, item) => Math.max(max, item.leads), 1))}%` }} /></i></li>)}</ol><span className="sr-only">Leads por {one}</span></div> : null) : <p>{paid ? "Os leads deste canal chegaram sem o nome da campanha. Confira os parâmetros do anúncio na aba Links." : "Este canal não traz campanha no link."}</p>}
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}

// ---------- Chegada no tempo ----------

function Arrivals({ line }: { line: ReturnType<typeof timeline> }) {
  const [at, setAt] = useState<number | null>(null);
  const { points, step } = line;
  const most = Math.max(1, ...points.map((point) => point.paid + point.free));
  const top = most <= 4 ? most : Math.ceil(most / 4) * 4;
  const ticks = most <= 4 ? Array.from({ length: most + 1 }, (_, index) => index) : [0, top / 4, top / 2, (top * 3) / 4, top];
  const name = (point: (typeof points)[number]) => (step === "mes" ? shortMonth(point.from.slice(0, 7)) : step === "dia" ? shortDate(point.from).slice(0, 5) : `${shortDate(point.from).slice(0, 5)} a ${shortDate(point.to).slice(0, 5)}`);
  const every = Math.max(1, Math.ceil(points.length / 8));
  const point = at === null ? null : points[at];
  return (
    <section className="pl-surface crm-arrivals">
      <header><div><h2>Leads por {step === "mes" ? "mês" : step}</h2><p aria-live="polite">{point ? <><b>{name(point)}</b>: {point.paid} de anúncio, {point.free} sem anúncio</> : `${points.reduce((sum, item) => sum + item.paid, 0)} de anúncio e ${points.reduce((sum, item) => sum + item.free, 0)} sem anúncio`}</p></div><Legend items={[["pago", "Anúncio"], ["livre", "Sem anúncio"]]} /></header>
      <div className="crm-plot" onMouseLeave={() => setAt(null)}>
        <div className="crm-axis" aria-hidden="true">{ticks.map((tick) => <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>{tick}</span>)}</div>
        <ol>{points.map((item, index) => <li key={item.from} data-on={at === index} tabIndex={0} aria-label={`${name(item)}: ${item.paid} de anúncio, ${item.free} sem anúncio`} onMouseEnter={() => setAt(index)} onFocus={() => setAt(index)} onBlur={() => setAt(null)}><span>{item.free ? <i data-paint="livre" style={{ height: `${(item.free / top) * 100}%` }} /> : null}{item.paid ? <i data-paint="pago" style={{ height: `${(item.paid / top) * 100}%` }} /> : null}</span>{index % every === 0 ? <small>{step === "semana" ? shortDate(item.from).slice(0, 5) : name(item)}</small> : null}</li>)}</ol>
      </div>
    </section>
  );
}
