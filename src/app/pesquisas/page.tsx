import { AdminShell } from "@/components/admin-shell";
import { SurveyManager } from "@/components/survey-manager";
import { requirePageAccess } from "@/lib/page-guard";
import { listProjects, listSurveys } from "@/lib/storage";

export const dynamic = "force-dynamic";
export default async function PesquisasPage({ searchParams }: { searchParams: Promise<{ pesquisa?: string }> }) {
  const user = await requirePageAccess("pesquisas");
  const { pesquisa } = await searchParams;
  const [projects, allSurveys] = await Promise.all([listProjects(), listSurveys()]);
  const access = user.accessibleProjectIds;
  const allowedProjects = access === "all" ? projects : projects.filter((project) => access.includes(project.id));
  const surveys = access === "all" ? allSurveys : allSurveys.filter((survey) => access.includes(survey.projectId));
  return (
    <AdminShell active="pesquisas" user={user}>
      <SurveyManager initialSurveys={surveys} projects={allowedProjects} initialSurveyId={pesquisa} />
    </AdminShell>
  );
}
