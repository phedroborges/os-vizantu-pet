import { notFound } from "next/navigation";
import { SharedReport } from "@/components/project-results-panel";
import { reports } from "../../../client-sample";
import { sampleReport } from "../../../sample";
export default async function Report({ params }: { params: Promise<{ id: string; resultId: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { id, resultId } = await params;
  const project = sampleReport().projects.find((p) => p.id === id);
  const result = reports(id).find((r) => r.id === resultId);
  if (!project || !result) notFound();
  return <SharedReport projectName={project.name} result={result} />;
}
