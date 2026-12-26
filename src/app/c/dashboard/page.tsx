import { clientSessionProject, isClientBlocked } from "@/lib/client-access";
import { redirect } from "next/navigation";
import { ClientDashboard } from "@/components/client-dashboard";
import { getProject, listPlanEvents, clientPlanView, listSatisfactionScores } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Seu painel — Vizantu" };

export default async function ClientDashboardPage({ searchParams }: { searchParams: Promise<{ item?: string; plan?: string }> }) {
  const { item: initialItemId, plan: requestedPlanId } = await searchParams;
  const projectId = await clientSessionProject();
  if (!projectId) redirect("/c/invalido");
  if (await isClientBlocked(projectId)) redirect("/c/bloqueado");

  let project, view, events, scores;
  try {
    project = await getProject(projectId);
    if (!project) redirect("/c/invalido");
    [view, events, scores] = await Promise.all([
      clientPlanView(projectId, requestedPlanId, initialItemId),
      listPlanEvents(projectId),
      listSatisfactionScores(projectId),
    ]);
  } catch (err) {
    // redirect() do Next sinaliza por exceção — deixa ela passar, senão o
    // redirect vira "erro de config" por engano.
    if (err && typeof err === "object" && "digest" in err && String(err.digest).startsWith("NEXT_REDIRECT")) throw err;
    console.error("[/c/dashboard] falha ao carregar:", err);
    redirect("/c/invalido?motivo=config");
  }

  return (
    <ClientDashboard
      clientName={project.client || project.name}
      initialItems={view.items}
      initialPlans={view.plans}
      initialPlanId={view.selectedPlanId}
      initialAnswered={view.answered}
      initialCaptures={view.captures}
      approvalDeadlineDays={view.approvalDeadlineDays}
      initialReviewers={view.reviewers}
      approvalAutoRelease={view.approvalAutoRelease}
      initialItemId={initialItemId}
      events={events.map((e: { id: string; title: string; eventDate: string; eventType: string }) => ({ id: e.id, title: e.title, date: e.eventDate, eventType: e.eventType }))}
      initialScore={scores[0]?.score ?? null}
    />
  );
}
