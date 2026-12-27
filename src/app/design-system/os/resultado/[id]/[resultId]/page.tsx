import { readLocalMonth } from "../../../local-month";
import { monthSummary, summaryReport } from "@/lib/results/summary";
import { resolveResultsView } from "@/lib/results/month";
import { buildReport } from "@/lib/service/report";
import { notFound } from "next/navigation";
import { SharedReport } from "@/components/project-results-panel";
import { reports } from "../../../client-sample";
import { sampleReport } from "../../../sample";
export default async function Report({ params }: { params: Promise<{ id: string; resultId: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { id, resultId } = await params;
  const project = sampleReport().projects.find((p) => p.id === id);
  if (id === "pet-0" && resultId.startsWith("resumo-") && project) {
    const local = await readLocalMonth();
    if (!local || resultId !== `resumo-${local.month}`) notFound();
    const { period } = resolveResultsView({ mes: local.month }, local.readAt.slice(0, 10));
    const report = buildReport(local.contacts, local.client, Date.parse(local.readAt), period);
    const summary = monthSummary({ month: local.month, report, review: local.review, traffic: local.traffic });
    if (!summary) notFound();
    return <SharedReport projectName={local.name} result={summaryReport(id, summary, local.readAt)} />;
  }
  const result = reports(id).find((r) => r.id === resultId);
  if (!project || !result) notFound();
  return <SharedReport projectName={project.name} result={result} />;
}
