import { notFound, redirect } from "next/navigation";
import { verifyReportLink } from "@/lib/client-session";
import { isClientBlocked } from "@/lib/client-access";
import { projectOfActiveLink } from "@/lib/client-links";
import { findProjectResult } from "@/lib/results/store";
import { getProject } from "@/lib/storage";
import { SharedReport } from "@/components/project-results-panel";
export const dynamic = "force-dynamic";
export const metadata = { title: "Resultados · Vizantu", referrer: "no-referrer" as const };
export default async function Report({ params }: { params: Promise<{ resultId: string; token: string }> }) {
  const { resultId, token } = await params;
  const linkId = verifyReportLink(token, resultId);
  const id = linkId && (await projectOfActiveLink(linkId));
  if (!id) notFound();
  if (await isClientBlocked(id)) redirect("/c/bloqueado");
  const [project, result] = await Promise.all([getProject(id), findProjectResult(id, resultId)]);
  if (!project || !result) notFound();
  return <SharedReport projectName={result.report.clientName || project.name} result={result} />;
}
