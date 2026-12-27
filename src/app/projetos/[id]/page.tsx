import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { ProjectProfileView } from "@/components/project-profile-view";
import { requirePageAccess } from "@/lib/page-guard";
import { abasDoProjeto, podeGerenciarCredenciais, podePlanejar, podeVerCredenciais } from "@/lib/permissions";
import { projectSection, projectStats } from "@/lib/project-overview";
import { filterTasksByListAccess, podeAbrirProjeto } from "@/lib/authz";
import { secretsAvailable } from "@/lib/crypto-secrets";
import { getProjectCommunication } from "@/lib/whatsapp/queue";
import { readReading, readService } from "@/lib/service/tintim";
import { getTraffic } from "@/lib/meta/traffic";
import { withBuyers, withReadSales } from "@/lib/results/traffic";
import { listTimeline } from "@/lib/timeline/store";
import { todayIso } from "@/lib/dates";
import { resolveResultsView } from "@/lib/results/month";
import {
  contractsWithClient,
  getProject,
  getProjectProfile,
  listContracts,
  listMembers,
  listPlans,
  listProjectCredentials,
  listProjectSources,
  listProjectTeam,
  listSatisfactionScores,
  listSurveys,
  listTags,
  listTasks,
  listTaskSummaries,
  listPlanProgressItems,
  listStatusColors,
  readMemberPreferences,
} from "@/lib/storage";

export const dynamic = "force-dynamic";
export default async function ProjetoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string; mes?: string | string[]; caminho?: string | string[]; periodo?: string | string[]; de?: string | string[]; ate?: string | string[] }>;
}) {
  const [user, { id }, { aba, ...query }] = await Promise.all([requirePageAccess("projetos"), params, searchParams]);
  if (!podeAbrirProjeto(user, id)) notFound();
  const abas = abasDoProjeto(user.role);
  const resultsView = resolveResultsView({ aba, ...query }, todayIso());
  const tab = projectSection(aba, abas);
  const home = tab === "informacoes",
    tasks = tab === "calendario",
    team = tab === "equipe" || (home && abas.includes("equipe"));
  const scope = { projectIds: [id], listKinds: user.accessibleListKinds };
  // As consultas seguem a aba autorizada. Nunca enviar o cofre ou documentos na carga inicial.
  const [
    project,
    profile,
    credentials,
    allTasks,
    scores,
    tags,
    members,
    plans,
    surveys,
    ids,
    contracts,
    sources,
    colors,
    summaries,
    communication,
    timeline,
    preferences,
    progress,
    service,
    ads,
  ] = await Promise.all([
    getProject(id),
    home || tab === "gestao" ? getProjectProfile(id) : null,
    tab === "acessos" && podeVerCredenciais(user.role) ? listProjectCredentials(id) : [],
    tasks ? listTasks({ ...scope, projection: "list", all: true }) : [],
    tab === "pesquisas" ? listSatisfactionScores(id) : [],
    tasks ? listTags() : [],
    tasks || team || home ? listMembers() : [],
    tab === "planos" ? listPlans(id) : [],
    tab === "pesquisas" ? listSurveys(id) : [],
    team ? listProjectTeam(id) : [],
    tab === "documentos" ? listContracts(id).then(contractsWithClient) : [],
    tab === "gestao" ? listProjectSources(id) : [],
    tasks ? listStatusColors() : [],
    home ? listTaskSummaries(scope) : [],
    home && abas.includes("comunicacao") ? getProjectCommunication(id) : null,
    home ? listTimeline(id) : [],
    tasks ? readMemberPreferences(user.id) : null,
    tab === "planos" ? listPlanProgressItems(scope) : [],
    // O atendimento avalia pessoas: só para quem conduz a conta, e só onde aparece.
    tab === "resultados" && abas.includes("atendimento") && ["fisico", "relatorio"].includes(resultsView.path ?? "fisico") ? readService(id, resultsView.period) : undefined,
    // Só com o caminho pedido: sem ele, a tela pode abrir em outro mês.
    tab === "resultados" && ["trafego", "relatorio"].includes(resultsView.path ?? "") ? getTraffic(id, resultsView.month) : undefined,
  ]);
  if (!project) notFound();
  const visible = filterTasksByListAccess(
    allTasks.filter((t) => t.projectId === id),
    user.accessibleListKinds,
  );
  const teamIds = new Set<string>(ids);
  const authors = new Map(members.map((m) => [m.id, m.name]));
  const history = timeline.map((i) => ({ ...i, createdByName: i.createdBy ? authors.get(i.createdBy) : undefined }));
  const prefs = preferences?.preferences;
  // Quem comprou vem do atendimento, então segue a mesma permissão, e sempre pelo mês inteiro.
  const seesSales = !!ads?.month && abas.includes("atendimento");
  const reading = seesSales ? await readReading(id, resultsView.month).catch(() => undefined) : undefined;
  const sales = seesSales && !reading?.sales ? await readService(id, resolveResultsView({ mes: resultsView.month }, todayIso()).period) : undefined;
  return (
    <AdminShell active="projetos" user={user}>
      <ProjectProfileView
        key={id + tab}
        tab={tab}
        abas={abas}
        project={project}
        initialProfile={profile ?? null}
        initialCredentials={credentials}
        canViewCredentials={podeVerCredenciais(user.role)}
        canManageCredentials={podeGerenciarCredenciais(user.role)}
        secretsConfigured={tab === "acessos" && secretsAvailable()}
        initialTasks={tasks ? visible : []}
        planTasks={filterTasksByListAccess(progress, user.accessibleListKinds)}
        stats={home ? projectStats(filterTasksByListAccess(summaries, user.accessibleListKinds)) : undefined}
        satisfactionScores={scores}
        canEditProfile={podePlanejar(user.role)}
        isOwner={user.role === "dono"}
        canEditTasks
        initialTeam={ids}
        formatTags={tags.filter((t) => t.kind === "formato")}
        channelTags={tags.filter((t) => t.kind === "canal")}
        categoryTags={tags.filter((t) => t.kind === "categoria")}
        members={home ? members.filter((m) => teamIds.has(m.id) && m.active) : members}
        initialPlans={plans}
        initialSurveys={surveys}
        initialContracts={contracts.filter((c) => c.projectId === id)}
        initialSources={sources}
        aiEnabled={user.aiEnabled}
        currentUserId={user.id}
        owner={user.role === "dono"}
        colors={colors}
        preferences={prefs}
        approvalDays={communication?.approvalDeadlineDays}
        resultsView={resultsView}
        service={service}
        traffic={ads?.month && (reading?.sales ? withReadSales(ads.month, reading.sales, reading.readAt) : withBuyers(ads.month, sales?.report))}
        trafficProblem={ads?.problem}
        timeline={{ itens: history, hoje: todayIso() }}
      />
    </AdminShell>
  );
}
