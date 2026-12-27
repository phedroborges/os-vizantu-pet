"use client";

// Resultados do cliente: os relatórios publicados e o PDF de cada um.
//
// Não há criação nem edição aqui, de propósito. O relatório é montado fora do
// app, a partir dos dados de cada canal, e chega pronto. Esta tela mostra o que
// existe e gera o PDF na hora, com o mesmo código que define o seu desenho.

import { AdPreviews } from "./ad-previews";
import { FunnelChart } from "./traffic-month";
import { ProjectSelect } from "./project-choice";
import { comparison } from "@/lib/results/comparison";
import type { ResultsSection, ResultsMetric } from "@/lib/results/types";
import { Check, Download, TrendingUp, Link2, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Card, EmptyState } from "@/components/vz";
import { responseError } from "@/lib/request-error";
import type { ProjectResult } from "@/lib/results/types";

export function ProjectResultsPanel({
  projectId,
  projectName,
  canShare = false,
  results,
  preview = false,
  actionsOnly = false,
}: {
  canShare?: boolean;
  actionsOnly?: boolean;
  results: ProjectResult[];
  /** Na prévia, o link é montado aqui, sem o servidor. */
  preview?: boolean;
  projectId: string;
  projectName: string;
}) {
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [selected, select] = useState("");
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 2400);
    return () => clearTimeout(timer);
  }, [copied]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  async function download(result: ProjectResult) {
    setBusy(result.id);
    setMessage("");
    try {
      const [{ buildResultsPdf }, { loadStatementAssets }, { loadReportImages, loadReportEmoji }] = await Promise.all([
        import("@/lib/results/report-pdf"),
        import("@/lib/finance/statement-assets"),
        import("@/lib/results/report-assets"),
      ]);
      const [assets, { images, failed }] = await Promise.all([loadStatementAssets(), loadReportImages(result.report)]);
      const { pdf, filename } = buildResultsPdf({
        clientName: result.report.clientName || projectName,
        title: result.title,
        report: result.report,
        assets,
        images,
        emoji: loadReportEmoji(result.report),
      });
      await pdf.save(filename, { returnPromise: true });
      if (failed.length)
        setMessage(
          `O PDF foi gerado sem ${failed.length === 1 ? "1 imagem que não carregou" : `${failed.length} imagens que não carregaram`}.`,
        );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível gerar o PDF. Tente novamente.");
    } finally {
      setBusy("");
    }
  }

  const original = results.find((r) => r.id === selected) ?? results[0];
  const result = original && Object.keys(saved).length ? structuredClone(original) : original;
  if (result && result !== original) {
    for (const item of result.report.sections.flatMap(s => s.table?.previews ?? [])) {
      if (item?.key && saved[projectId + ":" + item.key]) item.poster = saved[projectId + ":" + item.key];
    }
  }
  if (!result)
    return (
      <Card>
        <EmptyState
          icon={<TrendingUp />}
          title="Nenhum relatório neste mês"
          description="Os relatórios publicados aparecem no mês deles."
        />
      </Card>
    );
  const report = result.report;
  async function share() {
    setBusy("link");
    setMessage("");
    try {
      let path = "/design-system/os/resultado/" + projectId + "/" + result.id;
      if (!preview) {
        const response = await fetch("/api/projects/" + projectId + "/results/" + result.id + "/link", {
          method: "POST",
        });
        if (!response.ok) throw new Error(await responseError(response, "gerar o link"));
        path = (await response.json()).path;
      }
      const address = location.origin + path;
      try {
        await navigator.clipboard.writeText(address);
        setCopied(result.id);
      } catch {
        setMessage("O navegador não permitiu copiar o link. Autorize a cópia e tente novamente.");
      }
    } catch {
      setMessage("Não foi possível gerar o link deste relatório.");
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="pc-report">
      <header className="pc-line">
        <div>
          {results.length > 1 ? (
            <ProjectSelect
              label="Relatório"
              value={result.id}
              options={results.map((r) => ({ value: r.id, label: r.report.period + " · " + r.title }))}
              change={(id) => {
                select(id);
                setCopied("");
                setMessage("");
              }}
            />
          ) : (
            <span className="pc-muted">{report.period}</span>
          )}
        </div>
        <div className="pc-actions">
          {canShare && (
            <button
              className="pc-manage pc-copy"
              aria-live="polite"
              data-copied={copied === result.id}
              onClick={share}
              disabled={!!busy}
            >
              {copied === result.id ? (
                <>
                  <Check size={16} />
                  Copiado
                </>
              ) : (
                <>
                  <Link2 size={16} />
                  {busy === "link" ? "Gerando…" : "Copiar link"}
                </>
              )}
            </button>
          )}
          <button className="os-new" onClick={() => download(result)} disabled={!!busy}>
            <Download size={15} />
            {busy === result.id ? "Gerando…" : "Baixar PDF"}
          </button>
        </div>
      </header>
      {message && (
        <p className="pc-danger" role="alert">
          {message}
        </p>
      )}
      {!actionsOnly && <>
      <h2>{result.title}</h2>
      {report.previousPeriod && (
        <p className="pc-period">
          {report.previousPeriod}
          <ArrowRight size={15} />
          <strong>{report.period}</strong>
        </p>
      )}
      <Metrics items={report.kpis} />
      {report.intro && <p className="pc-intro">{report.intro}</p>}
      <div className="pc-sections">
        {report.sections?.map((section, i) => (
          <ReportSection key={result.id + "-" + i} s={section}
            endpoint={canShare && !preview ? "/api/projects/" + projectId + "/results/" + result.id + "/capa" : undefined}
            onCover={(key, poster) => setSaved(prev => ({ ...prev, [projectId + ":" + key]: poster }))} />
        ))}
      </div>
      {report.nextSteps?.length ? (
        <article className="pc-next">
          <h3>{report.nextStepsTitle || "Próximos passos"}</h3>
          <ol>
            {report.nextSteps.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ol>
        </article>
      ) : null}
      {report.notes?.length ? (
        <details>
          <summary>{report.labels?.notes || "Sobre este relatório"}</summary>
          {report.notes.map((text, i) => (
            <p key={i}>{text}</p>
          ))}
        </details>
      ) : null}
      </>}
    </section>
  );
}

function Metrics({ items }: { items?: ResultsMetric[] }) {
  if (!items?.length) return null;
  return (
    <div className="pc-metrics">
      {items.map((m, i) => (
        <div key={i}>
          <span>{m.label}</span>
          <strong>{m.value}</strong>
          {m.detail && <small>{m.detail}</small>}
          <div className="pc-line">
            {m.previous && <small>Antes {m.previous}</small>}
            {m.delta && <b data-trend={m.trend}>{m.delta}</b>}
          </div>
          {comparison(m.previous, m.value)?.map((value, j) => (
            <i key={j} style={{ width: value * 100 + "%" }} />
          ))}
        </div>
      ))}
    </div>
  );
}
type CoverOptions = { endpoint?: string; onCover: (key: string, poster: string) => void };
function ReportSection({ s, ...cover }: { s: ResultsSection } & CoverOptions) {
  const max = Math.max(...(s.bars?.items.map((item) => item.value) || []), 1);
  return (
    <article
      className={
        s.funnel ||
        s.images ||
        s.table ||
        s.conversations ||
        s.flows?.some((f) => f.steps.length > 3) ||
        s.triggers?.length ||
        s.metrics?.length ||
        s.callouts?.length ||
        s.alerts?.length
          ? "pc-wide"
          : ""
      }
    >
      <small>{s.eyebrow}</small>
      <h3>{s.title}</h3>
      <Metrics items={s.metrics} />
      {s.funnel && <div className="tr-month"><FunnelChart {...s.funnel}/></div>}
      {s.bars && (
        <div>
          {s.bars.title}
          {s.bars.items.map((item, i) => (
            <div className="pc-bar" key={i}>
              <div className="pc-line">
                {item.label}
                <b>{item.display ?? item.value.toLocaleString("pt-BR")}</b>
              </div>
              <i data-highlight={item.highlight} style={{ width: Math.max(0, item.value / max) * 100 + "%" }} />
            </div>
          ))}
        </div>
      )}
      {s.flows?.map((f, i) => (
        <div key={i}>
          {f.title} {f.tag}
          {/* Número grande só quando a etapa traz número; texto segue a ordem do PDF. */}
          {f.steps.every((step) => step.detail && /^(R\$ ?)?[\d.,]+ ?%?$/.test(step.detail.trim())) ? (
            <div className="pc-flow">
              {f.steps.map((step, j) => (
                <span key={j}>
                  <b>{step.detail}</b>
                  {step.label}
                </span>
              ))}
            </div>
          ) : (
            <div className="pc-flow" data-text>
              {f.steps.map((step, j) => (
                <span key={j}>
                  <b>{step.label}</b>
                  {step.detail}
                </span>
              ))}
            </div>
          )}
        </div>
      ))}
      {s.triggers?.length ? (
        <dl className="pc-triggers">
          {s.triggers.map((item, i) => (
            <div key={i}>
              <dt>
                <small>{item.stage}</small>
                {item.phrase}
              </dt>
              <dd>{item.message.split("**").map((part, j) => (j % 2 ? <mark key={j}>{part}</mark> : part))}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {s.summary && <p>{s.summary}</p>}
      {s.highlights?.length ? (
        <div>
          <h4>{s.highlightsTitle || "O que funcionou"}</h4>
          {s.highlights.map((text, i) => (
            <p key={i}>{text}</p>
          ))}
        </div>
      ) : null}
      {s.table && <ReportTable {...cover} table={s.table} title={s.title} />}
      {[s.callouts, s.alerts].map((group, index) =>
        group?.map((c, i) => (
          <aside className={index ? "pc-danger" : ""} key={i}>
            <small>{c.tag}</small>
            <h4>{c.title}</h4>
            {c.detail}
          </aside>
        )),
      )}
      {s.conversations?.length ? (
        <div className="pc-chats">
          {s.conversations.map((conv, i) => (
            <div key={i} data-tone={conv.tone}>
              <strong>{conv.title}</strong>
              {conv.caption && <small>{conv.caption}</small>}
              {conv.messages.map((msg, j) => (
                <p key={j} data-from={msg.from}>
                  {msg.from !== "note" && <b>{msg.from === "client" ? "Cliente" : "Equipe"}</b>}
                  {msg.text}
                </p>
              ))}
            </div>
          ))}
        </div>
      ) : null}
      {s.images?.map(
        (img, i) =>
          /^https:\/\//i.test(img.url) && (
            <figure key={i}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={img.caption || s.title} loading="lazy" referrerPolicy="no-referrer" />
              <figcaption>{img.caption}</figcaption>
            </figure>
          ),
      )}
    </article>
  );
}
export function SharedReport({ projectName, result }: { projectName: string; result: ProjectResult }) {
  return (
    <div className="os-shell pc-public">
      <main className="os-dashboard">
        <header className="os-title">
          <h1>{projectName}</h1>
          <b>
            Vizantu<span>.</span>
          </b>
        </header>
        <ProjectResultsPanel results={[result]} projectId={result.projectId} projectName={projectName} />
      </main>
    </div>
  );
}

function ReportTable({ table, title, ...cover }: { table: NonNullable<ResultsSection["table"]>; title: string } & CoverOptions) {
  const rows = table.rows.map(([name, ...values], i) => ({
    name,
    preview: table.previews?.[i],
    cells: values.map((value, j) => ({ label: table.columns[j + 1], value })),
  }));
  return <AdPreviews {...cover} title={title} rows={rows}>{label => (

        <div style={{ overflowX: "auto" }}>
          <table className={table.previews ? "ad-table" : undefined}>
            <thead>
              <tr>
                {table.columns.map((col, i) => (
                  <th key={i}>{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} data-label={table.columns[j]}>
                      {j === 0 ? label(i) : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
  )}</AdPreviews>;
}
