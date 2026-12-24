import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser, semAcesso } from "@/lib/authz";
import { saveOnboarding, todayInSaoPaulo } from "@/lib/onboarding/store";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import { STARTED, startChecks, startTimeline } from "@/lib/project-setup";
import { getProject, getProjectProfile, listContracts, listProjectTeam, updateProject } from "@/lib/storage";
import { createTimelineItem, listTimeline } from "@/lib/timeline/store";

// O último passo do projeto novo: registra o começo na linha do tempo, marca no
// Onboarding o que o cadastro já respondeu e libera o ambiente. Repetir o pedido
// não escreve nada duas vezes.
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id)) return semAcesso();
  try {
    const project = await getProject(id);
    if (!project) return NextResponse.json({ error: "Projeto não encontrado." }, { status: 404 });
    const [profile, team, contracts, timeline] = await Promise.all([getProjectProfile(id), listProjectTeam(id), listContracts(id), listTimeline(id)]);
    if (!timeline.some((item) => item.title === STARTED)) {
      for (const input of startTimeline(profile, contracts[0], todayInSaoPaulo())) await createTimelineItem(id, input, auth.id);
    }
    await saveOnboarding(id, startChecks(profile, team));
    return NextResponse.json({ project: await updateProject(id, { setupStep: null }) });
  } catch (error) {
    return apiFailure(error, "abrir o ambiente do projeto");
  }
}
