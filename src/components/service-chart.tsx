"use client";
// O gráfico das semanas do atendimento. Cada quadro de cima mostra como está a
// semana e liga ou desliga a sua linha. Números de tamanhos diferentes (tempo,
// mensagens, porcentagem) ganham uma faixa própria, sempre nas mesmas semanas.
import { ArrowDown, ArrowUp, Equal } from "lucide-react";
import { useState } from "react";
import { Tally } from "@/components/tally";
import { formatWait, type ServiceReport, type ServiceStretch } from "@/lib/service/analysis";

type Unit = "quantidade" | "mensagens" | "tempo" | "parte";
type Series = { id: string; label: string; unit: Unit; paint: string; /** -1 quando subir é ruim. */ good: 1 | -1; read: (week: ServiceStretch) => number | null };
const UNITS: Record<Unit, { label: string; write: (value: number) => string; steps?: number[] }> = {
  quantidade: { label: "Quantidade por semana", write: (value) => value.toLocaleString("pt-BR") },
  mensagens: { label: "Mensagens trocadas por semana", write: (value) => value.toLocaleString("pt-BR") },
  tempo: { label: "Tempo da 1ª resposta", write: formatWait, steps: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 480] },
  parte: { label: "Atendimentos em que o vendedor se apresentou", write: (value) => `${Math.round(value)}%`, steps: [5, 10, 25] },
};
const series = (sale: ServiceReport["sale"]): Series[] => [
  { id: "novas", label: "Conversas novas", unit: "quantidade", paint: "a", good: 1, read: (week) => week.conversations },
  { id: "anuncio", label: "Novas de anúncio", unit: "quantidade", paint: "b", good: 1, read: (week) => week.ads },
  { id: "atendimentos", label: "Atendimentos", unit: "quantidade", paint: "c", good: 1, read: (week) => week.service.attendances },
  { id: "vendas", label: sale === "conversa" ? "Vendas na conversa" : "Compras marcadas", unit: "quantidade", paint: "d", good: 1, read: (week) => week.service.sold },
  { id: "sem", label: "Sem resposta", unit: "quantidade", paint: "e", good: -1, read: (week) => week.service.unanswered },
  { id: "mensagens", label: "Mensagens", unit: "mensagens", paint: "f", good: 1, read: (week) => week.service.messages },
  { id: "primeira", label: "1ª resposta", unit: "tempo", paint: "f", good: -1, read: (week) => week.service.firstReply },
  { id: "nome", label: "Se apresentaram", unit: "parte", paint: "f", good: 1, read: (week) => (week.service.attendances ? (week.service.introduced / week.service.attendances) * 100 : null) },
];

/** A mudança contra os mesmos dias da semana passada, e se ela é boa. */
function change(item: Series, now: number | null, before: number | null) {
  if (now === null || before === null || (!before && item.unit !== "parte")) return null;
  const by = Math.round(item.unit === "parte" ? now - before : ((now - before) / before) * 100);
  return { by, text: `${Math.abs(by)}${item.unit === "parte" ? " pontos" : "%"}`, trend: !by ? "flat" : by * item.good > 0 ? "up" : "down" };
}
const niceStep = (most: number, steps?: number[]) => {
  const least = most / 4;
  if (steps) return steps.find((step) => step >= least) ?? Math.ceil(least / 60) * 60;
  const ten = 10 ** Math.floor(Math.log10(Math.max(least, 1)));
  return Math.max(1, [1, 2, 2.5, 5, 10].map((part) => part * ten).find((step) => step >= least && Number.isInteger(step)) ?? ten * 10);
};

export function ServiceChart({ weeks, before, sale }: Pick<ServiceReport, "weeks" | "before" | "sale">) {
  const all = series(sale);
  const [shown, setShown] = useState(["novas", "atendimentos"]);
  const [at, setAt] = useState<number>();
  const picked = all.filter((item) => shown.includes(item.id));
  const lanes = Object.keys(UNITS).map((unit) => picked.filter((item) => item.unit === unit)).filter((lane) => lane.length);
  const last = weeks.at(-1)!;
  const partial = last.label.includes("(");
  const week = at === undefined ? undefined : weeks[at];
  const toggle = (id: string) => setShown(!shown.includes(id) ? [...shown, id] : shown.length > 1 ? shown.filter((item) => item !== id) : shown);
  return (
    <article className="pc-wide pc-weeks">
      <h3>Semana a semana</h3>
      <p>Toque no que você quer ver no gráfico. A seta compara a semana atual com os mesmos dias da semana passada.</p>
      <div className="pc-picks" role="group" aria-label="O que aparece no gráfico">
        {all.map((item) => {
          const value = item.read(last);
          const move = change(item, value, item.read(before));
          return (
            <button type="button" key={item.id} data-paint={item.paint} aria-pressed={shown.includes(item.id)} onClick={() => toggle(item.id)}>
              <span><i />{item.label}</span>
              <strong><Tally>{value === null ? "–" : UNITS[item.unit].write(value)}</Tally></strong>
              {move ? (
                <small data-trend={move.trend}>
                  {move.by > 0 ? <ArrowUp size={13} /> : move.by < 0 ? <ArrowDown size={13} /> : <Equal size={13} />}
                  <span className="sr-only">{move.by > 0 ? "subiu" : move.by < 0 ? "caiu" : "igual"} </span>{move.by ? move.text : "igual"}
                </small>
              ) : <small>sem comparação</small>}
            </button>
          );
        })}
      </div>
      <div className="pc-lanes" onPointerLeave={(event) => event.pointerType !== "touch" && setAt(undefined)} onBlur={() => setAt(undefined)}>
        {lanes.map((lane, index) => <Lane key={lane[0].unit} lane={lane} weeks={weeks} partial={partial} at={at} setAt={setAt} last={index === lanes.length - 1}
          tip={!index && week ? <><b>{week.label}</b>{picked.map((item) => { const value = item.read(week); return <div key={item.id} data-paint={item.paint}><span><i />{item.label}</span><strong>{value === null ? "–" : UNITS[item.unit].write(value)}</strong></div>; })}</> : null} />)}
      </div>
      {partial && <p className="pc-when">A última semana ainda está em andamento, por isso o trecho tracejado.</p>}
      <details>
        <summary>Ver todas as semanas em tabela</summary>
        <table>
          <thead><tr>{["Semana", "Conversas novas", "De anúncio", "Atendimentos", "Mensagens", "1ª resposta", "Em até 5 min", "Demais respostas", "Se apresentou", all[3].label, "Sem resposta"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>
            {weeks.map(({ label, conversations, ads, service }) => (
              <tr key={label}>
                <td>{label}</td>
                <td data-label="Conversas novas">{conversations}</td>
                <td data-label="De anúncio">{ads}</td>
                <td data-label="Atendimentos">{service.attendances}</td>
                <td data-label="Mensagens">{UNITS.mensagens.write(service.messages)}</td>
                <td data-label="1ª resposta">{formatWait(service.firstReply)}</td>
                <td data-label="Em até 5 min">{service.quick === null ? "–" : UNITS.parte.write(service.quick * 100)}</td>
                <td data-label="Demais respostas">{formatWait(service.laterReplies)}</td>
                <td data-label="Se apresentou">{service.attendances ? UNITS.parte.write((service.introduced / service.attendances) * 100) : "–"}</td>
                <td data-label={all[3].label}>{service.sold}</td>
                <td data-label="Sem resposta">{service.unanswered}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </article>
  );
}

const W = 400;
const H = 100;
function Lane({ lane, weeks, partial, at, setAt, last, tip }: { lane: Series[]; weeks: ServiceReport["weeks"]; partial: boolean; at?: number; setAt: (index: number) => void; last: boolean; tip: React.ReactNode }) {
  const { label, write, steps } = UNITS[lane[0].unit];
  const step = niceStep(Math.max(0, ...lane.flatMap((item) => weeks.map((week) => item.read(week) ?? 0))), steps);
  const x = (index: number) => (W / weeks.length) * (index + 0.5);
  const part = (value: number) => value / (4 * step);
  const curve = (points: { index: number; value: number }[]) => points.map(({ index, value }, i) => {
    const y = H - H * part(value);
    if (!i) return `M${x(index)} ${y}`;
    const middle = (x(points[i - 1].index) + x(index)) / 2;
    return `C${middle} ${H - H * part(points[i - 1].value)} ${middle} ${y} ${x(index)} ${y}`;
  }).join(" ");
  return (
    <section className="pc-lane" data-last={last}>
      <h4>{label}</h4>
      <div className="os-plot">
        {[0, 1, 2, 3, 4].map((line) => <span key={line} style={{ bottom: `${line * 25}%` }}><em>{write(line * step)}</em></span>)}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {lane.map((item) => {
            const points = weeks.flatMap((week, index) => { const value = item.read(week); return value === null ? [] : [{ index, value }]; });
            const open = partial && points.at(-1)?.index === weeks.length - 1 && points.length > 1;
            const line = { fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinecap: "round", vectorEffect: "non-scaling-stroke" } as const;
            return (
              <g key={item.id} data-paint={item.paint}>
                {lane.length === 1 && points.length > 1 && <path d={`${curve(points)} V${H} H${x(points[0].index)} Z`} fill="currentColor" fillOpacity={0.1} />}
                <path d={curve(open ? points.slice(0, -1) : points)} {...line} />
                {open && <path d={curve(points.slice(-2))} {...line} strokeDasharray="5 6" />}
              </g>
            );
          })}
        </svg>
        {lane.flatMap((item) => weeks.map((week, index) => {
          const value = item.read(week);
          return value === null ? null : (
            <i key={item.id + week.label} data-paint={item.paint} data-on={at === index} style={{ left: `${(x(index) / W) * 100}%`, bottom: `${part(value) * 100}%` }}>
              {lane.length === 1 && <b>{write(value)}</b>}
            </i>
          );
        }))}
        {weeks.map((week, index) => (
          <button type="button" key={week.label} style={{ left: `${(index * 100) / weeks.length}%`, width: `${100 / weeks.length}%` }} aria-label={`${week.label}: ${lane.map((item) => { const value = item.read(week); return `${item.label} ${value === null ? "sem dado" : write(value)}`; }).join(", ")}`}
            onPointerEnter={() => setAt(index)} onFocus={() => setAt(index)} onClick={() => setAt(index)}>
            {last && <span>{week.label}</span>}
          </button>
        ))}
        {tip && at !== undefined && <aside style={{ left: `clamp(98px, ${(x(at) / W) * 100}%, 100% - 98px)` }}>{tip}</aside>}
      </div>
    </section>
  );
}
