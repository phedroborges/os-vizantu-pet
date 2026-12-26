"use client";
// O gráfico do atendimento no período escolhido. Cada quadro de cima mostra o
// número do período e liga ou desliga a sua linha. Números de tamanhos diferentes (tempo,
// mensagens, porcentagem) ganham uma faixa própria, sempre nos mesmos dias.
import { ArrowDown, ArrowUp, Equal, Info } from "lucide-react";
import { useState } from "react";
import { Tally } from "@/components/tally";
import { formatWait, type ServiceEvery, type ServiceReport, type ServiceStep, type ServiceStretch } from "@/lib/service/analysis";

type Unit = "quantidade" | "mensagens" | "tempo" | "parte";
type Series = { id: string; label: string; unit: Unit; paint: string; /** O que é e de onde sai o número. */ about: string; /** -1 quando subir é ruim. */ good: 1 | -1; read: (week: ServiceStretch) => number | null };
const UNITS: Record<Unit, { label: string; write: (value: number) => string; steps?: number[] }> = {
  quantidade: { label: "Quantidade", write: (value) => value.toLocaleString("pt-BR") },
  mensagens: { label: "Mensagens trocadas", write: (value) => value.toLocaleString("pt-BR") },
  tempo: { label: "Tempo da 1ª resposta", write: formatWait, steps: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 480] },
  parte: { label: "Atendimentos em que o vendedor se apresentou", write: (value) => `${Math.round(value)}%`, steps: [5, 10, 25] },
};
const series = (sale: ServiceReport["sale"]): Series[] => [
  { id: "novas", label: "Conversas novas", unit: "quantidade", paint: "a", about: "Contatos que falaram com a loja pela primeira vez neste período. Quem já tinha conversado antes não entra. Vem da data da primeira mensagem no Tintim.", good: 1, read: (week) => week.conversations },
  { id: "anuncio", label: "Novas de anúncio", unit: "quantidade", paint: "b", about: "Das conversas novas, as que o Tintim reconheceu como vindas de um anúncio da Meta ou do Google. É gente nova que chamou, ainda não quer dizer que comprou. Anúncio que ele não reconhece cai em “Sem origem”.", good: 1, read: (week) => week.ads },
  { id: "atendimentos", label: "Atendimentos", unit: "quantidade", paint: "c", about: "Cada vez que um cliente chamou a loja, novo ou antigo. Quem volta depois de 12 horas de silêncio conta de novo. Reação a status e conversa que a equipe puxou ficam fora.", good: 1, read: (week) => week.service.attendances },
  { id: "vendas", label: sale === "conversa" ? "Vendas na conversa" : "Compras marcadas", unit: "quantidade", paint: "d", about: sale === "conversa" ? "Atendimentos em que a equipe escreveu que separou ou mandou o pedido, ou agradeceu a preferência. Venda fechada com outras palavras, em áudio ou no balcão não aparece aqui." : "Contatos marcados como compra no Tintim, contados no atendimento que estava aberto quando a marca entrou. Venda que ninguém marcou não aparece.", good: 1, read: (week) => week.service.sold },
  { id: "sem", label: "Sem resposta", unit: "quantidade", paint: "e", about: "Atendimentos em que o cliente falou por último, esperava resposta e ela não veio, mesmo com a loja aberta depois disso. “Ok”, “obrigado” e figurinha não contam.", good: -1, read: (week) => week.service.unanswered },
  { id: "mensagens", label: "Mensagens", unit: "mensagens", paint: "f", about: "Tudo que o cliente e a equipe mandaram, somando texto, áudio, foto e figurinha. A resposta automática fica fora.", good: 1, read: (week) => week.service.messages },
  { id: "primeira", label: "1ª resposta", unit: "tempo", paint: "f", about: "Quanto o cliente esperou pela primeira resposta de uma pessoa. Conta só o tempo com a loja aberta e mostra o valor do meio, para um caso isolado não distorcer.", good: -1, read: (week) => week.service.firstReply },
  { id: "nome", label: "Se apresentaram", unit: "parte", paint: "f", about: "De cada 100 atendimentos, em quantos a equipe escreveu o próprio nome, como “Meu nome é…”.", good: 1, read: (week) => (week.service.attendances ? (week.service.introduced / week.service.attendances) * 100 : null) },
];

const EVERY: Record<ServiceEvery, { title: string; button: string }> = {
  hora: { title: "Hora a hora", button: "Hora" },
  dia: { title: "Dia a dia", button: "Dia" },
  semana: { title: "Semana a semana", button: "Semana" },
  mês: { title: "Mês a mês", button: "Mês" },
};
const SIZES = ["dia", "semana", "mês"] as const;

/** A mudança contra o período anterior, e se ela é boa. */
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

export function ServiceChart({ report }: { report: ServiceReport }) {
  const { views, total, before, sale } = report;
  const [size, setSize] = useState<ServiceEvery>();
  // O tamanho escolhido continua valendo ao trocar o período, se couber nele.
  const every = size && views[size] ? size : report.every;
  const steps = views[every] ?? [];
  const [about, setAbout] = useState("");
  const all = series(sale);
  const [shown, setShown] = useState(["novas", "atendimentos"]);
  const [at, setAt] = useState<number>();
  const picked = all.filter((item) => shown.includes(item.id));
  const lanes = Object.keys(UNITS).map((unit) => picked.filter((item) => item.unit === unit)).filter((lane) => lane.length);
  const week = at === undefined ? undefined : steps[at];
  const toggle = (id: string) => setShown(!shown.includes(id) ? [...shown, id] : shown.length > 1 ? shown.filter((item) => item !== id) : shown);
  return (
    <article className="pc-wide pc-weeks">
      <header className="pc-line">
        <h3>{EVERY[every].title}</h3>
        {every !== "hora" && <div className="os-segment" role="group" aria-label="Ver o gráfico por">
          {SIZES.map((item) => <button type="button" key={item} aria-pressed={item === every} disabled={!views[item]} title={views[item] ? undefined : "Não cabe no período escolhido"} onClick={() => { setSize(item); setAt(undefined); }}>{EVERY[item].button}</button>)}
        </div>}
      </header>
      <p>Toque no que você quer ver no gráfico. {before ? `A seta compara com ${before.label}.` : ""}</p>
      <div className="pc-picks" role="group" aria-label="O que aparece no gráfico">
        {all.map((item) => {
          const value = item.read(total);
          const move = change(item, value, before ? item.read(before) : null);
          return (
            <div className="pc-pick" key={item.id} onPointerLeave={() => setAbout("")}>
            <button type="button" data-paint={item.paint} aria-pressed={shown.includes(item.id)} onClick={() => toggle(item.id)}>
              <span><i />{item.label}</span>
              <strong><Tally>{value === null ? "–" : UNITS[item.unit].write(value)}</Tally></strong>
              {move ? (
                <small data-trend={move.trend}>
                  {move.by > 0 ? <ArrowUp size={13} /> : move.by < 0 ? <ArrowDown size={13} /> : <Equal size={13} />}
                  <span className="sr-only">{move.by > 0 ? "subiu" : move.by < 0 ? "caiu" : "igual"} </span>{move.by ? move.text : "igual"}
                </small>
              ) : before && <small>sem comparação</small>}
            </button>
            <button type="button" className="pc-info" aria-label={`O que é ${item.label}`} aria-expanded={about === item.id} onPointerEnter={(event) => event.pointerType === "mouse" && setAbout(item.id)} onClick={() => setAbout(item.id)} onBlur={() => setAbout("")} onKeyDown={(event) => event.key === "Escape" && setAbout("")}><Info size={15} /></button>
            {about === item.id && <p className="pc-about" role="status">{item.about}</p>}
            </div>
          );
        })}
      </div>
      <div className="pc-lanes" onPointerLeave={(event) => event.pointerType !== "touch" && setAt(undefined)} onBlur={() => setAt(undefined)}>
        {steps.length > 0 && lanes.map((lane, index) => <Lane key={lane[0].unit} lane={lane} steps={steps} at={at} setAt={setAt} last={index === lanes.length - 1}
          tip={!index && week ? <><b>{week.label}</b>{picked.map((item) => { const value = item.read(week); return <div key={item.id} data-paint={item.paint}><span><i />{item.label}</span><strong>{value === null ? "–" : UNITS[item.unit].write(value)}</strong></div>; })}</> : null} />)}
      </div>
      {!steps.length && <p>Nenhuma conversa neste período.</p>}
      {steps.length > 1 && steps.some((step) => step.partial) && <p className="pc-when">O trecho tracejado pega {every === "semana" ? "uma semana incompleta" : every === "mês" ? "um mês incompleto" : every === "dia" ? "o dia de hoje, que ainda não acabou" : "a hora de agora, que ainda não acabou"}.</p>}
    </article>
  );
}

const W = 400;
const H = 100;
/** Acima disso os números em cima dos pontos se atropelam: primeiro no celular, depois em qualquer tela. */
const FEW = 5;
const SOME = 9;
/** Quantas datas cabem embaixo do gráfico, na tela larga e no celular. */
const WIDE = 14;
const NARROW = 6;
/** Com muitos dias, os pontos se encostam e a linha basta. */
const DOTS = 45;
function Lane({ lane, steps: weeks, at, setAt, last, tip }: { lane: Series[]; steps: ServiceStep[]; at?: number; setAt: (index: number) => void; last: boolean; tip: React.ReactNode }) {
  const { label, write, steps: marks } = UNITS[lane[0].unit];
  const step = niceStep(Math.max(0, ...lane.flatMap((item) => weeks.map((week) => item.read(week) ?? 0))), marks);
  const x = (index: number) => (W / weeks.length) * (index + 0.5);
  const part = (value: number) => value / (4 * step);
  const y = (value: number) => H - H * part(value);
  type Point = { index: number; value: number };
  /** O trecho que encosta em ponto incompleto sai na linha tracejada, os outros na cheia. */
  const curve = (points: Point[], dashed?: boolean) => points.flatMap((point, i) => {
    const before = points[i - 1];
    if (!before) return dashed === undefined ? `M${x(point.index)} ${y(point.value)}` : [];
    if (dashed !== undefined && dashed !== (weeks[before.index].partial || weeks[point.index].partial)) return [];
    const middle = (x(before.index) + x(point.index)) / 2;
    return `${dashed === undefined ? "" : `M${x(before.index)} ${y(before.value)} `}C${middle} ${y(before.value)} ${middle} ${y(point.value)} ${x(point.index)} ${y(point.value)}`;
  }).join(" ");
  return (
    <section className="pc-lane" data-last={last} data-many={weeks.length > FEW} data-thin={weeks.length > WIDE}>
      <h4>{label}</h4>
      <div className="os-plot">
        {[0, 1, 2, 3, 4].map((line) => <span key={line} style={{ bottom: `${line * 25}%` }}><em>{write(line * step)}</em></span>)}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {lane.map((item) => {
            const points = weeks.flatMap((week, index) => { const value = item.read(week); return value === null ? [] : [{ index, value }]; });
            const line = { fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinecap: "round", vectorEffect: "non-scaling-stroke" } as const;
            return (
              <g key={item.id} data-paint={item.paint}>
                {lane.length === 1 && points.length > 1 && <path d={`${curve(points)} V${H} H${x(points[0].index)} Z`} fill="currentColor" fillOpacity={0.1} />}
                <path d={curve(points, false)} {...line} />
                <path d={curve(points, true)} {...line} strokeDasharray="5 6" />
              </g>
            );
          })}
        </svg>
        {lane.flatMap((item) => weeks.map((week, index) => {
          const value = item.read(week);
          return value === null || (weeks.length > DOTS && at !== index) ? null : (
            <i key={item.id + week.label} data-paint={item.paint} data-on={at === index} style={{ left: `${(x(index) / W) * 100}%`, bottom: `${part(value) * 100}%` }}>
              {lane.length === 1 && weeks.length <= SOME && <b>{write(value)}</b>}
            </i>
          );
        }))}
        {weeks.map((week, index) => (
          <button type="button" key={week.label} style={{ left: `${(index * 100) / weeks.length}%`, width: `${100 / weeks.length}%` }} tabIndex={index === (at ?? 0) ? 0 : -1} aria-label={`${week.label}: ${lane.map((item) => { const value = item.read(week); return `${item.label} ${value === null ? "sem dado" : write(value)}`; }).join(", ")}`}
            onKeyDown={(event) => { const to = event.key === "ArrowRight" ? event.currentTarget.nextElementSibling : event.key === "ArrowLeft" ? event.currentTarget.previousElementSibling : null; if (to instanceof HTMLButtonElement) { event.preventDefault(); to.focus(); } }}
            onPointerEnter={() => setAt(index)} onFocus={() => setAt(index)} onClick={() => setAt(index)}>
            {last && <>{index % Math.ceil(weeks.length / WIDE) === 0 && <span className="os-axis-wide">{week.label}</span>}{index % Math.ceil(weeks.length / NARROW) === 0 && <span className="os-axis-narrow">{week.short}</span>}</>}
          </button>
        ))}
        {tip && at !== undefined && <aside style={{ left: `clamp(98px, ${(x(at) / W) * 100}%, 100% - 98px)` }}>{tip}</aside>}
      </div>
    </section>
  );
}
