import { ChartColumn, ChartSpline } from "lucide-react";
import { useId, useState } from "react";
import type { DashboardPeriod } from "@/lib/dashboard-period";
import type { DashboardMetrics } from "@/lib/dashboard-metrics";

type Series = "completed" | "created";
const labels = { completed: "Finalizadas", created: "Criadas" };
const keys: Series[] = ["created", "completed"];

export function ProductionChart({
  metrics,
  period,
  info,
}: {
  metrics: DashboardMetrics;
  period?: DashboardPeriod;
  info?: React.ReactNode;
}) {
  const unit = metrics.bucketUnit;
  // A série histórica inclui no mínimo 7 dias e, sem recorte, as últimas 8 semanas.
  const rows =
    unit === "dia" && period?.range
      ? metrics.throughput.filter((r) => r.start >= period.range!.from)
      : metrics.throughput;
  const [bars, setBars] = useState(false);
  const [solo, setSolo] = useState<Series>();
  const [active, setActive] = useState<number>();
  const id = useId();
  const series = keys.filter((k) => !solo || k === solo);
  const peak = Math.max(1, ...rows.flatMap((row) => series.map((k) => row[k])));
  const tick = Math.ceil(peak / 4);
  const W = 640,
    H = 190;
  const step = W / Math.max(1, rows.length);
  const x = (i: number) => step * (i + 0.5);
  const y = (v: number) => H - (H * v) / (4 * tick);
  const current = active !== undefined ? rows[active] : undefined;
  const columns = bars || rows.length === 1;
  const labelIndexes = (count: number) =>
    new Set(
      Array.from({ length: Math.min(rows.length, count) }, (_, i) =>
        Math.round(((rows.length - 1) * i) / Math.min(count - 1, Math.max(1, rows.length - 1))),
      ),
    );
  const wide = labelIndexes(7),
    narrow = labelIndexes(4);
  return (
    <section className="os-panel os-chart">
      <header>
        <h2>Ritmo de produção{info}</h2>
        <div className="os-switch">
          <button
            aria-label="Gráfico de linhas"
            disabled={rows.length === 1}
            aria-pressed={!columns}
            onClick={() => setBars(false)}
          >
            <ChartSpline size={17} />
          </button>
          <button aria-label="Gráfico de barras" aria-pressed={columns} onClick={() => setBars(true)}>
            <ChartColumn size={17} />
          </button>
        </div>
      </header>
      <div className="os-legend">
        {keys.toReversed().map((k) => (
          <button
            key={k}
            aria-pressed={series.includes(k)}
            onClick={() => setSolo(solo ? undefined : k === "created" ? "completed" : "created")}
          >
            <i className={k} />
            {labels[k]}
          </button>
        ))}
        <span>{period?.preset === "tudo" || !period ? "8 semanas" : "Por " + (unit === "mes" ? "mês" : unit)}</span>
      </div>
      <div
        className="os-plot"
        onPointerLeave={(e) => {
          if (e.pointerType !== "touch") setActive(undefined);
        }}
        onBlur={() => setActive(undefined)}
      >
        {[0, 1, 2, 3, 4].map((n) => (
          <span key={n} style={{ bottom: n * 25 + "%" }}>
            {n * tick}
          </span>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Tarefas criadas e finalizadas">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--line-a)" stopOpacity=".25" />
              <stop offset="1" stopColor="var(--line-a)" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {series.map((k, idx) => {
            const path = rows
              .map((r, i) => {
                if (!i) return `M${x(i)} ${y(r[k])}`;
                const cx = x(i) - step / 2;
                return `C${cx} ${y(rows[i - 1][k])} ${cx} ${y(r[k])} ${x(i)} ${y(r[k])}`;
              })
              .join(" ");
            const bw = Math.min(40, step * 0.36);
            return (
              <g key={k} className={k}>
                {columns ? (
                  rows.map((r, i) => (
                    <rect
                      key={i}
                      x={x(i) + bw * (idx - series.length / 2)}
                      width={bw * 0.93}
                      y={y(r[k])}
                      height={H - y(r[k])}
                      fill="currentColor"
                      rx="2"
                    />
                  ))
                ) : (
                  <>
                    {k === "completed" && (
                      <path d={path + ` L${x(rows.length - 1)} ${H} H${x(0)} Z`} fill={`url(#${id})`} />
                    )}
                    <path
                      d={path}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={k === "completed" ? 3 : 2}
                      strokeDasharray={k === "created" ? "5 5" : undefined}
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                    />
                    {current && active !== undefined && (
                      <circle
                        cx={x(active)}
                        cy={y(current[k])}
                        r="5"
                        fill="currentColor"
                        stroke="white"
                        strokeWidth="2"
                      />
                    )}
                  </>
                )}
              </g>
            );
          })}
        </svg>
        {rows.map((r, i) => (
          <button
            key={r.start}
            aria-label={r.label + ", " + r.completed + " finalizadas, " + r.created + " criadas"}
            style={{ left: (i * 100) / rows.length + "%", width: 100 / rows.length + "%" }}
            onFocus={() => setActive(i)}
            onPointerEnter={() => setActive(i)}
            onClick={() => setActive(i)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setActive(undefined);
            }}
          >
            {wide.has(i) && <span className="os-axis-wide">{r.label}</span>}
            {narrow.has(i) && <span className="os-axis-narrow">{r.label}</span>}
          </button>
        ))}
        {current && active !== undefined && (
          <aside style={{ left: `clamp(76px, ${(x(active) * 100) / W}%, 100% - 76px)` }}>
            <b>{current.label}</b>
            <div>
              Saldo <strong>{current.created - current.completed}</strong>
            </div>
            {series.map((k) => (
              <div key={k}>
                {labels[k]} <strong>{current[k]}</strong>
              </div>
            ))}
          </aside>
        )}
      </div>
    </section>
  );
}
