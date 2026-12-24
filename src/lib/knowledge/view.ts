// O que a tela da base recebe. A prévia monta igual, com os exemplos dela.
import { clientAnswers, currentMoments, suggestionsFromReviews, type Answer, type ApprovedContent, type ClientFacts, type Learning, type ReviewEvent } from "./model";
import type { KnowledgeDoc, Project, ProjectProfile } from "../types";

export type KnowledgeClient = Pick<Project, "id" | "name" | "avatarUrl" | "avatarColor"> & { answered: number; total: number };
export type KnowledgeData = { docs: KnowledgeDoc[]; learnings: Learning[]; clients: KnowledgeClient[]; formats: string[]; canEdit: boolean };
export type ClientKnowledge = { answers: Answer[]; missing: string[]; total: number; timeline: ReturnType<typeof currentMoments>; approved: ApprovedContent[] };

/** O dono vê tudo. A equipe vê o que foi liberado e as sugestões que ela mesma mandou. */
export function knowledgeData(input: { docs: KnowledgeDoc[]; learnings: Learning[]; events: ReviewEvent[]; projects: Project[]; profiles: ProjectProfile[]; formats: string[]; userId: string; canEdit: boolean }): KnowledgeData {
  const visible = new Set(input.projects.map((project) => project.id));
  const profiles = new Map(input.profiles.map((profile) => [profile.projectId, profile]));
  const reachable = input.learnings.filter((item) => !item.projectId || visible.has(item.projectId));
  return {
    docs: input.canEdit ? input.docs : input.docs.filter((doc) => doc.shared),
    learnings: input.canEdit
      ? [...suggestionsFromReviews(input.events.filter((event) => visible.has(event.projectId)), input.learnings), ...reachable.filter((item) => item.status !== "recusado")]
      : reachable.filter((item) => item.status === "valendo" || (item.status === "pendente" && item.createdBy === input.userId)),
    clients: input.projects.map(({ id, name, avatarUrl, avatarColor }) => {
      const { answers, total } = clientAnswers(profiles.get(id));
      return { id, name, avatarUrl, avatarColor, answered: answers.length, total };
    }),
    formats: input.formats,
    canEdit: input.canEdit,
  };
}

export const clientKnowledge = (facts: ClientFacts, today: string): ClientKnowledge => ({ ...clientAnswers(facts.profile), timeline: currentMoments(facts.timeline, today), approved: facts.approved });
