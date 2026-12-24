import { notFound } from "next/navigation";
import { PublicSurvey, PublicSurveyMessage } from "@/components/public-survey";
import { getProject, getSurveyByToken } from "@/lib/storage";

export const dynamic = "force-dynamic";
export default async function PublicSurveyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const survey = await getSurveyByToken(token);
  if (!survey || survey.status === "draft") notFound();
  const project = await getProject(survey.projectId);
  if (!project) notFound();
  const avatar = { url: project.avatarUrl, color: project.avatarColor };
  if (survey.status === "closed")
    return (
      <main className="ps-root">
        <PublicSurveyMessage projectName={project.name} projectAvatar={avatar} dog="pastor" title="Esta pesquisa foi encerrada" detail="Ela não recebe mais respostas. Se você ainda queria responder, fale com a equipe da Vizantu no grupo." />
      </main>
    );
  return <PublicSurvey survey={{ ...survey, responses: [] }} projectName={project.name} projectAvatar={avatar} />;
}
