import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { ProjectSetupView } from "@/components/project-setup-view";
import { podeAbrirProjeto } from "@/lib/authz";
import { requirePageAccess } from "@/lib/page-guard";
import { podeGerenciarEquipe, podePlanejar } from "@/lib/permissions";
import { contractsWithClient, getProject, getProjectProfile, listContracts, listMembers, listProjectTeam } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Novo projeto" };

export default async function NovoProjetoPage({ searchParams }: { searchParams: Promise<{ projeto?: string }> }) {
  const [user, { projeto: id }] = await Promise.all([requirePageAccess("projetos"), searchParams]);
  if (!podePlanejar(user.role) || (id && !podeAbrirProjeto(user, id))) notFound();
  const canContract = user.role === "dono";
  const canTeam = podeGerenciarEquipe(user.role);
  const [project, profile, contracts, team, members] = await Promise.all([
    id ? getProject(id) : undefined,
    id ? getProjectProfile(id) : null,
    id && canContract ? listContracts(id).then(contractsWithClient) : [],
    id && canTeam ? listProjectTeam(id) : [],
    canTeam ? listMembers() : [],
  ]);
  if (id && !project) notFound();
  if (project && !project.setupStep) redirect(`/projetos/${project.id}`);
  return (
    <AdminShell active="projetos" user={user}>
      <ProjectSetupView initialProject={project ?? undefined} initialProfile={profile} initialContract={contracts.find((item) => item.status === "rascunho")} initialTeam={team} members={members} canContract={canContract} canTeam={canTeam} />
    </AdminShell>
  );
}
