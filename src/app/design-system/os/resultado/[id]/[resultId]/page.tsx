import { readLocalMonth } from "../../../local-month";
import { monthlyBrief } from "@/lib/results/monthly-brief";
import { notFound } from "next/navigation";
import { SharedReport } from "@/components/project-results-panel";
import { reports } from "../../../client-sample";
import { sampleReport } from "../../../sample";
export default async function Report({ params }: { params: Promise<{ id: string; resultId: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { id, resultId } = await params;
  const project = sampleReport().projects.find((p) => p.id === id);
  if (id==="pet-0" && resultId.startsWith("local-") && project) {
    const local=await readLocalMonth();
    const part=(["tudo","fisico","equipe","trafego"] as const).find(v=>resultId==="local-"+local?.month+"-"+v);
    if(!local?.review.evidence||!local.traffic||!part) notFound();
    return <SharedReport projectName={local.name} result={monthlyBrief(id,local.review,local.traffic,part)}/>;
  }
  const result = reports(id).find((r) => r.id === resultId);
  if (!project || !result) notFound();
  return <SharedReport projectName={project.name} result={result} />;
}
