"use client";
import { useState, type ReactNode } from "react";
import { MonthPicker, plural, reais, shortMonth } from "@/components/finance-month";
import { worth } from "@/components/crm-parts";
import { currentMonthKey } from "@/lib/dates";
import { monthAdd } from "@/lib/finance/calculations";
import { forecast, results } from "@/lib/crm/figures";
import { channelInfo } from "@/lib/crm/origin";
import type { CrmData } from "@/lib/crm/types";

const percent = (part: number, all: number) => (all ? Math.round((part / all) * 100) : 0);
type Row = ReturnType<typeof results>["channels"][number];

function Table({ title, note, head, rows, name }: { title: string; note?: string; head: string; rows: Row[]; name: (id: string) => ReactNode }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  return (
    <section className="pl-surface crm-table">
      <header><h2>{title}</h2>{note ? <p>{note}</p> : null}</header>
      <div className="crm-scrollx"><table>
        <thead><tr><th>{head}</th><th>Leads</th><th>Em aberto</th><th>Vendas</th><th>De cada 100</th><th>Valor vendido</th></tr></thead>
        <tbody>
          {(all ? rows : rows.slice(0, 8)).map((row) => (
            <tr key={row.id}><th scope="row">{name(row.id)}</th><td>{row.leads}</td><td>{row.open}</td><td>{row.won}</td><td>{percent(row.won, row.leads)}</td><td>{worth(row) || "–"}</td></tr>
          ))}
        </tbody>
      </table></div>
      {rows.length > 8 ? <button type="button" className="pl-text" onClick={() => setAll(!all)}>{all ? "Mostrar menos" : `Ver todos (${rows.length})`}</button> : null}
    </section>
  );
}

const SPANS = [{ id: "mes", label: "Mês" }, { id: "ano", label: "Este ano" }, { id: "tudo", label: "Desde o início" }] as const;
export function CrmResults({ data, adjust }: { data: CrmData; adjust: () => void }) {
  const now = currentMonthKey();
  const [month, setMonth] = useState(now);
  const [span, setSpan] = useState<(typeof SPANS)[number]["id"]>("mes");
  const period = span === "tudo" ? { from: null, to: null } : span === "ano" ? { from: `${now.slice(0, 4)}-01-01`, to: null } : { from: `${month}-01`, to: monthEnd(month) };
  const report = results(data.deals, data.stages, period);
  const next = forecast(data.deals, data.stages);
  const sold = report.won.month + report.won.once;
  const goal = span === "mes" ? data.settings.goalCents : 0;
  const top = Math.max(1, ...report.reasons.map((reason) => reason.count));
  const pair = (id: string) => id.split("\n");
  return (
    <>
      <section className="pl-surface fn-total crm-sold">
        <div>
          <div className="crm-span">
            <div className="os-segment" role="group" aria-label="Período">{SPANS.map((item) => <button type="button" key={item.id} aria-pressed={span === item.id} onClick={() => setSpan(item.id)}>{item.label}</button>)}</div>
            {span === "mes" ? <MonthPicker value={month} change={setMonth} latest={now} /> : null}
          </div>
          <h2>Vendido {span === "mes" ? `em ${shortMonth(month)}` : span === "ano" ? "este ano" : "até hoje"}</h2>
          <p className="fn-big">{reais(sold)}</p>
          <p className="fn-move">{report.won.count ? `${plural(report.won.count, "venda", "vendas")}: ${worth(report.won)}` : "Nenhuma venda no período"}</p>
          {span === "mes" ? goal ? <div className="crm-goal"><i role="progressbar" aria-label="Meta do mês" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent(sold, goal))}><b style={{ width: `${Math.min(100, percent(sold, goal))}%` }} /></i><small>{sold >= goal ? `Meta de ${reais(goal)} batida` : `${percent(sold, goal)}% da meta de ${reais(goal)}`}</small></div> : <button type="button" className="pl-text" onClick={adjust}>Definir meta do mês</button> : null}
        </div>
        <dl className="crm-kpis">
          <div><dt>Leads que chegaram</dt><dd>{report.arrived}</dd></div>
          <div><dt>De cada 100 decididos, compraram</dt><dd>{report.winRate ?? "–"}</dd></div>
          <div><dt>Tempo até fechar</dt><dd>{report.cycleDays === null ? "–" : report.cycleDays === 0 ? "No dia" : plural(report.cycleDays, "dia", "dias")}</dd></div>
          <div><dt>Previsão do que está aberto</dt><dd>{reais(Math.round((next.month + next.once) / 100) * 100)}</dd></div>
        </dl>
      </section>

      {report.arrived ? (
        <div className="crm-pair">
          <section className="pl-surface crm-funnel">
            <header><h2>Até onde os leads chegaram</h2><p>Dos {report.arrived} que chegaram no período.</p></header>
            <ol>
              {report.funnel.map((step, index) => (
                <li key={step.id}><span>{step.label}</span><i><b style={{ width: `${Math.max(step.count ? 1.5 : 0, percent(step.count, report.arrived))}%` }} /></i><strong>{step.count}</strong><small>{index ? `${percent(step.count, report.arrived)}%` : ""}</small></li>
              ))}
            </ol>
          </section>
          <section className="pl-surface crm-funnel">
            <header><h2>Por que não fecharam</h2><p>{report.lost ? plural(report.lost, "lead perdido", "leads perdidos") + " no período." : "Nenhum lead perdido no período."}</p></header>
            <ol>{report.reasons.map((reason) => <li key={reason.label}><span>{reason.label}</span><i><b style={{ width: `${percent(reason.count, top)}%` }} /></i><strong>{reason.count}</strong></li>)}</ol>
          </section>
        </div>
      ) : <div className="rl-empty pl-surface"><h2>Nenhum lead chegou neste período</h2><p>Quando chegar, aqui aparece de onde veio e o que virou venda.</p></div>}

      <Table title="Origem" note="Quem chegou no período, por onde entrou, e o que já comprou." head="Origem" rows={report.channels} name={(id) => channelInfo(id).label} />
      <Table title="Campanhas" head="Campanha" rows={report.campaigns} name={(id) => <>{pair(id)[1]}<small>{channelInfo(pair(id)[0]).short}</small></>} />
      <Table title="Anúncios" head="Anúncio" rows={report.ads} name={(id) => <>{pair(id)[1]}<small>{channelInfo(pair(id)[0]).short}</small></>} />
      <Table title="Páginas do site" note="Qual das duas traz mais venda." head="Página" rows={report.pages} name={(id) => (id === "simples" ? <>Página simples<small>lps.vizantu.pet</small></> : <>Página completa<small>lp.vizantu.pet</small></>)} />
    </>
  );
}
/** Último dia do mês. */
function monthEnd(month: string): string {
  const next = new Date(`${monthAdd(`${month}-01`, 1)}T12:00:00Z`);
  return new Date(next.getTime() - 86_400_000).toISOString().slice(0, 10);
}
