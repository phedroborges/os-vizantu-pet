"use client";

// Resultados do cliente, do jeito que são apresentados a ele: o ano, o mês e
// os três caminhos (Orgânico, Tráfego e Físico).

import { ArrowRight, FileText, Megaphone, Sprout, Store, Upload } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ProjectResultsPanel } from "@/components/project-results-panel";
import { ProjectServicePanel } from "@/components/project-service-panel";
import { ServiceMonth } from "@/components/service-review";
import { monthlyBrief, takeaways } from "@/lib/results/monthly-brief";
import { TrafficMonth } from "@/components/traffic-month";
import { VzLoading } from "@/components/vz/loading";
import { responseError } from "@/lib/request-error";
import { MONTH_NAMES, monthLabel, reportMonth, type ResultsPath, type ResultsView } from "@/lib/results/month";
import type { TrafficMonth as Traffic } from "@/lib/results/traffic";
import type { ProjectResult } from "@/lib/results/types";
import type { OpeningHours } from "@/lib/service/analysis";
import type { ServiceState } from "@/lib/service/tintim";

const PATHS = [
  { id: "organico", label: "Orgânico", Icon: Sprout },
  { id: "trafego", label: "Tráfego", Icon: Megaphone },
  { id: "fisico", label: "Físico", Icon: Store },
  { id: "relatorio", label: "Relatório", Icon: FileText },
] as const;

function Unlinked({ channels }: { channels: string[] }) {
  return (
    <ul className="rs-channels">
      {channels.map((name) => (
        <li key={name}>
          <b>{name}</b>
          <span>Conta ainda não ligada</span>
        </li>
      ))}
    </ul>
  );
}

/** Guarda a leitura das conversas de um mês, que chega pronta em um arquivo. */
function SendReading({ projectId, done }: { projectId: string; done: () => void }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  async function send(file?: File) {
    if (!file) return;
    setState({ busy: true });
    try {
      const response = await fetch(`/api/projects/${projectId}/service/leitura`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: file });
      if (!response.ok) throw new Error(await responseError(response, "enviar a leitura"));
      setState({});
      done();
    } catch (error) {
      setState({ error: error instanceof Error && error.message ? error.message : "Não foi possível enviar a leitura." });
    }
  }
  return (
    <div className="rs-send">
      <label className="rs-detail" aria-busy={state.busy}>
        <Upload size={16} />
        {state.busy ? "Enviando…" : "Enviar leitura do mês"}
        <input type="file" accept="application/json,.json" aria-label="Enviar leitura do mês" className="sr-only" disabled={state.busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void send(file); }} />
      </label>
      {state.error && <p className="pc-danger" role="alert">{state.error}</p>}
    </div>
  );
}

export function ProjectResultsView({
  projectId,
  projectName,
  view,
  today,
  service,
  traffic,
  trafficProblem,
  notice,
  canSeeService,
  canShare,
  canSendReading,
  previewResults,
  previewHours,
}: {
  projectId: string;
  projectName: string;
  view: ResultsView;
  today: string;
  /** Ausente quando o cliente não tem conta no Tintim. */
  service?: ServiceState;
  traffic?: Traffic;
  /** Por que os anúncios não puderam ser lidos ou atualizados agora. */
  trafficProblem?: string;
  /** De onde vêm os números, quando não é da conta ligada. */
  notice?: string;
  canSeeService: boolean;
  canShare: boolean;
  /** O dono envia a leitura das conversas do mês. */
  canSendReading?: boolean;
  previewResults?: ProjectResult[];
  previewHours?: (hours: OpeningHours) => void;
}) {
  const router = useRouter();
  const address = usePathname();
  const [pending, start] = useTransition();
  const [results, setResults] = useState<ProjectResult[] | null>(previewResults ?? null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (previewResults) return;
    let alive = true;
    (async () => {
      const response = await fetch(`/api/projects/${projectId}/results`);
      if (!response.ok) throw new Error(await responseError(response, "carregar os resultados"));
      const { results } = await response.json();
      if (alive) setResults(results);
    })().catch((error) => {
      if (!alive) return;
      setResults([]);
      setProblem(error instanceof Error && error.message ? error.message : "Não foi possível abrir os relatórios.");
    });
    return () => {
      alive = false;
    };
  }, [projectId, previewResults]);

  const free = !view.chosen && !view.path && !service;
  if (free && !results) return <VzLoading label="Carregando os resultados…" />;
  const published = (results ?? []).map((result) => ({ result, month: reportMonth(result) }));
  const newest = published
    .map((item) => item.month)
    .sort()
    .at(-1);
  // Sem atendimento para mostrar, abre no último relatório publicado.
  const month = free && newest ? newest : view.month;
  const reports = published.filter((item) => item.month === month).map((item) => item.result);
  const path: ResultsPath = view.path ?? (service ? "fisico" : reports.length ? "relatorio" : "organico");
  const review = canSeeService && service?.review;
  const brief =
    review && review.evidence && traffic && month === review.evidence.month
      ? monthlyBrief(projectId, review, traffic, "tudo")
      : undefined;
  const proofs = previewResults ? undefined : `/api/projects/${projectId}/service/provas`;
  const send = canSendReading && <SendReading projectId={projectId} done={() => router.refresh()} />;
  const current = today.slice(0, 7);
  const year = month.slice(0, 4);
  const firstYear = Math.min(2026, Number(year), ...published.map((item) => Number(item.month.slice(0, 4))));
  const lastYear = Math.max(Number(current.slice(0, 4)), Number(year));
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => String(firstYear + i));
  const go = (to: string, by: ResultsPath) =>
    start(() => router.push(`${address}?aba=resultados&mes=${to}&caminho=${by}`, { scroll: false }));

  return (
    <div className="rs-view" aria-busy={pending}>
      <div className="rs-when">
        <div className="rs-years" role="group" aria-label="Ano">
          {years.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === year}
              onClick={() => go([`${item}-${month.slice(5)}`, current].sort()[0], path)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="rs-months" role="group" aria-label="Mês">
          {MONTH_NAMES.map((name, i) => {
            const id = `${year}-${String(i + 1).padStart(2, "0")}`;
            const filled = published.some((item) => item.month === id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={id === month}
                aria-label={name + (filled ? ", com relatório" : "")}
                title={filled ? "Tem relatório publicado" : undefined}
                disabled={id > current && !filled}
                onClick={() => go(id, path)}
              >
                {name.slice(0, 3)}
                {filled && <i />}
              </button>
            );
          })}
        </div>
      </div>
      <nav className="os-tabs rs-paths" aria-label={`Resultados de ${monthLabel(month)}`}>
        {PATHS.map(({ id, label, Icon }) => (
          <button key={id} type="button" aria-current={id === path ? "page" : undefined} onClick={() => go(month, id)}>
            <Icon size={16} />
            {label}
          </button>
        ))}
      </nav>
      {problem && (
        <p className="pc-danger" role="alert">
          {problem}
        </p>
      )}
      <div className="rs-body">
        {notice && <p className="rs-notice">{notice}</p>}
        {path === "organico" && <Unlinked channels={["Instagram", "Facebook", "TikTok"]} />}
        {path === "trafego" && (
          <>
            {trafficProblem && <p className="rs-notice" role="status">{trafficProblem}</p>}
            {traffic && <TrafficMonth month={traffic} manageCovers={!!previewResults && canShare} />}
            <Unlinked channels={traffic || trafficProblem ? ["Google Ads"] : ["Meta Ads", "Google Ads"]} />
          </>
        )}
        {path === "fisico" && (
          <>
            {canSeeService &&
              (service ? (
                <>
                  <ProjectServicePanel {...service} projectId={projectId} previewHours={previewHours} />
                  {service.report && service.review && <ServiceMonth key={month} report={service.report} review={service.review} proofs={proofs} />}
                  {service.reviewAway && <p className="pc-muted">Vendas em reais, notas da equipe e motivos das vendas perdidas são do mês inteiro. Para ver, escolha “Este mês” ou o mês na linha do tempo.</p>}
                  {send}
                </>
              ) : (
                <p className="pc-muted">
                  Este cliente ainda não tem o WhatsApp ligado no Tintim, por isso o atendimento não aparece.
                </p>
              ))}
            <Unlinked channels={["Google Meu Negócio"]} />
          </>
        )}
        {path === "relatorio" && (
          <>
            {traffic && review && (
              <div className="ev-brief">
                {brief && (
                  <ProjectResultsPanel
                    key={brief.id}
                    actionsOnly
                    preview
                    canShare={canShare && !!previewResults}
                    projectId={projectId}
                    projectName={projectName}
                    results={[brief]}
                  />
                )}
                <div className="ev-takeaways">
                  {takeaways(review, traffic, "tudo").map((item) => (
                    <div key={item.title}>
                      <b>{item.title}</b>
                      <p>{item.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {canSeeService && service?.report && (
              <>
                <ServiceMonth short key={month} report={service.report} review={service.review} />
                <button type="button" className="rs-detail" onClick={() => go(month, "fisico")}>
                  Ver o atendimento completo em Físico
                  <ArrowRight size={16} />
                </button>
              </>
            )}
            {traffic && (
              <>
                <TrafficMonth month={traffic} short />
                <button type="button" className="rs-detail" onClick={() => go(month, "trafego")}>
                  Ver o tráfego completo
                  <ArrowRight size={16} />
                </button>
              </>
            )}
            {!results ? (
              <VzLoading label="Carregando os relatórios…" />
            ) : (
              (reports.length > 0 || !service?.report) && (
                <details key={"publicados" + month} className="rs-published" open={!service?.report}>
                  <summary>Relatórios publicados para o cliente{reports.length ? ` (${reports.length})` : ""}</summary>
                  <ProjectResultsPanel
                    results={reports}
                    preview={!!previewResults}
                    canShare={canShare}
                    projectId={projectId}
                    projectName={projectName}
                  />
                </details>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
}
