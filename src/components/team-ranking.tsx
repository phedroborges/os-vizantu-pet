"use client";
import { useState } from "react";
import { Avatar } from "./avatar";
import { ChevronDown, Crown, Info } from "lucide-react";
import type { DashboardRanking, DashboardRankingEntry, DashboardTeamRanking } from "@/lib/dashboard-metrics";
import { formatDuration } from "@/lib/dates";

const decimal = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const points = (value: number) => `${value} ${value === 1 ? "pt" : "pts"}`;

/** A pessoa contra ela mesma: continua dizendo algo quando só há uma na área. */
function change({ score, previous }: DashboardRankingEntry): string {
  if (!previous) return "";
  const diff = score - previous.score;
  return diff ? `${points(Math.abs(diff))} a ${diff > 0 ? "mais" : "menos"}` : "mesma nota";
}

function Leader({ group, board }: { group: string; board: DashboardRanking }) {
  const leader = board.entries[0];
  return (
    <div className="os-leader">
      <div>
        <span>
          <Crown size={17} />
          {group}
        </span>
        <h2>{leader?.name ?? "Sem classificação"}</h2>
        {leader ? (
          <p>
            {leader.deliveries} entregas · {formatDuration(leader.averageMs)} por entrega
          </p>
        ) : (
          <p>Aguardando o mínimo de entregas.</p>
        )}
        {leader?.previous && <p>{change(leader)} que no período anterior</p>}
      </div>
      {leader && (
        <div className="os-medal">
          <Avatar name={leader.name} imageUrl={leader.avatarUrl} size={70} />
          <b>{leader.score} pts</b>
        </div>
      )}
    </div>
  );
}

export function TeamRanking({
  ranking,
  periodLabel,
  compares = false,
}: {
  ranking: DashboardTeamRanking;
  periodLabel?: string;
  /** Há período anterior para comparar. "Todo o período" não tem. */
  compares?: boolean;
}) {
  const [group, setGroup] = useState<"todas" | "criacao" | "estrategia">("todas");
  const groups = (["criacao", "estrategia"] as const).filter((k) => group === "todas" || group === k);
  const name = { criacao: "Criação", estrategia: "Estratégia" };
  return (
    <section className="os-rank" aria-label="Ranking do time">
      <div className="os-duo">
        <Leader group="Liderança em criação" board={ranking.criacao} />
        <Leader group="Liderança em estratégia" board={ranking.estrategia} />
      </div>
      <div className="os-panel os-standing">
        <header>
          <h2>Ranking do time</h2>
          <div className="os-segment">
            {(["todas", "criacao", "estrategia"] as const).map((k) => (
              <button key={k} aria-pressed={k === group} onClick={() => setGroup(k)}>
                {k === "todas" ? "Todas as áreas" : name[k]}
              </button>
            ))}
          </div>
        </header>
        <p className="os-caption">
          Posição por área · {periodLabel ?? "histórico completo"} · Selecione uma pessoa para ver a composição da nota.
        </p>
        <div className="os-score-row os-col-label">
          <span>Posição e pessoa</span>
          <span>Entregas</span>
          <span>Tempo médio</span>
          <span>Sem refação</span>
          <span>Pontuação</span>
        </div>
        {groups.map((k) => (
          <div key={k}>
            {ranking[k].entries.map((e) => (
              <details className="os-expand" key={e.memberId}>
                <summary className="os-score-row">
                  <span className="os-identity">
                    <b className="os-place">{e.position}º</b>
                    <Avatar name={e.name} imageUrl={e.avatarUrl} size={34} />
                    <span>
                      <strong>{e.name}</strong>
                      <small>{[name[k], change(e)].filter(Boolean).join(" · ")}</small>
                    </span>
                  </span>
                  <span data-label="Entregas">{e.deliveries}</span>
                  <span data-label="Tempo médio">{formatDuration(e.averageMs)}</span>
                  <span data-label="Sem refação">{e.qualityScore}%</span>
                  <span className="os-score">
                    <i>
                      <i style={{ width: e.score + "%" }} />
                    </i>
                    <b>{e.score}</b>
                    <ChevronDown size={15} />
                  </span>
                </summary>
                <div className="os-breakdown">
                  <span>
                    Tempo <b>{decimal(e.speedScore * 0.3)} / 30</b>
                  </span>
                  <span>
                    Volume <b>{decimal(e.volumeScore * 0.2)} / 20</b>
                  </span>
                  <span>
                    Qualidade <b>{decimal(e.qualityScore / 2)} / 50</b>
                  </span>
                  <span>
                    Sem refação{" "}
                    <b>
                      {e.cleanDeliveries} de {e.deliveries}
                    </b>
                  </span>
                  <span>
                    Voltas para ajuste ou problema <b>{e.reworkRounds}</b>
                  </span>
                  {compares && (
                    <p className="os-before">
                      {e.previous
                        ? `Período anterior: ${points(e.previous.score)} · ${e.previous.deliveries} entregas · ${formatDuration(e.previous.averageMs)} por entrega · ${e.previous.qualityScore}% sem refação`
                        : `Sem nota no período anterior: menos de ${ranking.minDeliveries} entregas.`}
                    </p>
                  )}
                </div>
              </details>
            ))}
            {!ranking[k].entries.length && (
              <p className="os-note">
                {name[k]} ainda não tem ninguém com {ranking.minDeliveries} entregas.
              </p>
            )}
            {!!ranking[k].warmingUp.length && (
              <p className="os-note">
                Em classificação · {name[k]} ·{" "}
                {ranking[k].warmingUp.map((e) => e.name + " (" + e.deliveries + ")").join(", ")}
              </p>
            )}
          </div>
        ))}
        <details className="os-explain">
          <summary>
            <Info size={14} /> Como a nota é calculada
          </summary>
          <p>
            A partir de {ranking.minDeliveries} entregas, a comparação é feita dentro de cada área. A média mais rápida
            vale 30 pontos e o maior volume vale 20. Os demais recebem pontos proporcionais. A parcela de entregas sem
            refação vale até 50. A nota final é arredondada.
          </p>
          <p>
            Na criação, a entrega é a peça aprovada. O tempo começa em Pronto para criação e pausa com o cliente. Na
            estratégia, a entrega é o planejamento chegar à criação. Entram o rascunho, a espera por informações e os
            ajustes. Aprovação e gravação ficam fora.
          </p>
          <p>
            O período anterior tem a mesma quantidade de dias e termina na véspera deste. Com uma pessoa só na área,
            tempo e volume valem sempre o máximo, e a nota varia apenas pela refação.
          </p>
        </details>
      </div>
    </section>
  );
}
