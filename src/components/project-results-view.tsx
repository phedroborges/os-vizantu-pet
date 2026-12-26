"use client";

// Resultados do cliente, do jeito que são apresentados a ele: o ano, o mês e
// os três caminhos (Orgânico, Tráfego e Físico).

import { FileText, Megaphone, Sprout, Store } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ProjectResultsPanel } from "@/components/project-results-panel";
import { ProjectServicePanel } from "@/components/project-service-panel";
import { ServiceMonth } from "@/components/service-review";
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

type Part = "tudo" | "fisico" | "trafego";
const PARTS: [Part, string][] = [["tudo", "Tudo junto"], ["fisico", "Só o Físico"], ["trafego", "Só o Tráfego"]];

function Unlinked({ channels }: { channels: string[] }) {
  return (
    <ul className="rs-channels">
      {channels.map((name) => (
        <li key={name}><b>{name}</b><span>Conta ainda não ligada</span></li>
      ))}
    </ul>
  );
}

export function ProjectResultsView({ projectId, projectName, view, today, service, traffic, notice, canSeeService, canShare, previewResults, previewHours }: {
  projectId: string;
  projectName: string;
  view: ResultsView;
  today: string;
  /** Ausente quando o cliente não tem conta no Tintim. */
  service?: ServiceState;
  traffic?: Traffic;
  /** De onde vêm os números, quando não é da conta ligada. */
  notice?: string;
  canSeeService: boolean;
  canShare: boolean;
  previewResults?: ProjectResult[];
  previewHours?: (hours: OpeningHours) => void;
}) {
  const router = useRouter();
  const address = usePathname();
  const [pending, start] = useTransition();
  const [results, setResults] = useState<ProjectResult[] | null>(previewResults ?? null);
  const [problem, setProblem] = useState("");
  const [part, setPart] = useState<Part>("tudo");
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
    return () => { alive = false; };
  }, [projectId, previewResults]);

  const free = !view.chosen && !view.path && !service;
  if (free && !results) return <VzLoading label="Carregando os resultados…" />;
  const published = (results ?? []).map((result) => ({ result, month: reportMonth(result) }));
  const newest = published.map((item) => item.month).sort().at(-1);
  // Sem atendimento para mostrar, abre no último relatório publicado.
  const month = free && newest ? newest : view.month;
  const reports = published.filter((item) => item.month === month).map((item) => item.result);
  const path: ResultsPath = view.path ?? (service ? "fisico" : reports.length ? "relatorio" : "organico");
  const current = today.slice(0, 7);
  const year = month.slice(0, 4);
  const firstYear = Math.min(2026, Number(year), ...published.map((item) => Number(item.month.slice(0, 4))));
  const lastYear = Math.max(Number(current.slice(0, 4)), Number(year));
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => String(firstYear + i));
  const go = (to: string, by: ResultsPath) => start(() => router.push(`${address}?aba=resultados&mes=${to}&caminho=${by}`, { scroll: false }));

  return (
    <div className="rs-view" aria-busy={pending}>
      <div className="rs-when">
        <div className="rs-years" role="group" aria-label="Ano">
          {years.map((item) => (
            <button key={item} type="button" aria-pressed={item === year} onClick={() => go([`${item}-${month.slice(5)}`, current].sort()[0], path)}>{item}</button>
          ))}
        </div>
        <div className="rs-months" role="group" aria-label="Mês">
          {MONTH_NAMES.map((name, i) => {
            const id = `${year}-${String(i + 1).padStart(2, "0")}`;
            const filled = published.some((item) => item.month === id);
            return (
              <button key={id} type="button" aria-pressed={id === month} aria-label={name + (filled ? ", com relatório" : "")} title={filled ? "Tem relatório publicado" : undefined} disabled={id > current && !filled} onClick={() => go(id, path)}>
                {name.slice(0, 3)}{filled && <i />}
              </button>
            );
          })}
        </div>
      </div>
      <nav className="os-tabs rs-paths" aria-label={`Resultados de ${monthLabel(month)}`}>
        {PATHS.map(({ id, label, Icon }) => (
          <button key={id} type="button" aria-current={id === path ? "page" : undefined} onClick={() => go(month, id)}><Icon size={16} />{label}</button>
        ))}
      </nav>
      {problem && <p className="pc-danger" role="alert">{problem}</p>}
      <div className="rs-body">
        {notice && <p className="rs-notice">{notice}</p>}
        {path === "organico" && <Unlinked channels={["Instagram", "Facebook", "TikTok"]} />}
        {path === "trafego" && (
          <>
            {traffic && <TrafficMonth month={traffic} />}
            <Unlinked channels={traffic ? ["Google Ads"] : ["Meta Ads", "Google Ads"]} />
          </>
        )}
        {path === "fisico" && (
          <>
            <Unlinked channels={["Google Meu Negócio"]} />
            {canSeeService && (service
              ? <ProjectServicePanel {...service} projectId={projectId} previewHours={previewHours} />
              : <p className="pc-muted">Este cliente ainda não tem o WhatsApp ligado no Tintim, por isso o atendimento não aparece.</p>)}
          </>
        )}
        {path === "relatorio" && (
          <>
            {service?.report && traffic && (
              <div className="os-segment rs-part" role="group" aria-label="O que entra no relatório">
                {PARTS.map(([id, label]) => <button key={id} type="button" aria-pressed={id === part} onClick={() => setPart(id)}>{label}</button>)}
              </div>
            )}
            {service?.report && (part !== "trafego" || !traffic) && <ServiceMonth key={month} report={service.report} review={service.review} />}
            {traffic && (part !== "fisico" || !service?.report) && <TrafficMonth month={traffic} short={part === "tudo"} />}
            {!results ? <VzLoading label="Carregando os relatórios…" /> : (reports.length > 0 || !service?.report) && (
              <details key={"publicados" + month} className="rs-published" open={!service?.report}>
                <summary>Relatórios publicados para o cliente{reports.length ? ` (${reports.length})` : ""}</summary>
                <ProjectResultsPanel results={reports} preview={!!previewResults} canShare={canShare} projectId={projectId} projectName={projectName} />
              </details>
            )}
          </>
        )}
      </div>
    </div>
  );
}
