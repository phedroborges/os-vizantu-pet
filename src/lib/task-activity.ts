import { parseDescription, type DescriptionSections } from "./description-sections";
import { isKeyActivity, mergeEdits } from "./task-timeline";
import type { Comment, TaskActivityEvent } from "./types";

export type TaskActivityChange = [fieldKey: string, oldValue: unknown, newValue: unknown];

// Notas antigas de automação usavam type: "activity" e não tinham author.
// Preservamos essas notas visíveis, sem atribuí-las a uma pessoa inventada.
export function commentAuthor(comment: { author?: string | null; type?: string; kind?: string }): string {
  return comment.author?.trim() || (comment.type === "activity" || comment.kind === "activity" ? "Sistema" : "Autor não identificado");
}

export function isUserComment(comment: Comment): boolean {
  return comment.kind !== "activity";
}

export function createActivityComments(
  changes: TaskActivityChange[],
  actorMemberId: string | undefined,
  createdAt: string,
  createId: () => string,
): Comment[] {
  return changes.map(([fieldKey, oldValue, newValue]) => ({
    id: createId(), author: "Sistema", authorMemberId: actorMemberId, text: "", createdAt,
    kind: "activity", fieldKey, oldValue, newValue,
  }));
}

export function activityEventsFromComments(
  comments: Comment[], taskId: string, actorNames: Map<string, string>, limit = 100,
): TaskActivityEvent[] {
  return comments
    .filter((comment) => comment.kind === "activity" && comment.fieldKey)
    .slice(-limit)
    .reverse()
    .map((event) => ({
      id: event.id, taskId, actorMemberId: event.authorMemberId,
      actorName: event.authorMemberId ? actorNames.get(event.authorMemberId) || "Usuário" : "Sistema",
      fieldKey: event.fieldKey!, oldValue: event.oldValue, newValue: event.newValue, createdAt: event.createdAt,
    }));
}

/** Para a linha do tempo: as mudanças importantes vão inteiras; das edições
 * menores segue só quem, quando e em qual campo. Uma tarefa com centenas de
 * autosaves de descrição deixaria de mandar megabytes a cada abertura. */
export function trimMinorActivity(events: TaskActivityEvent[]): TaskActivityEvent[] {
  return events.map((event) => isKeyActivity(event) ? event : { ...event, oldValue: undefined, newValue: undefined, trimmed: true });
}

/** Quais blocos da descrição a edição tocou: "o roteiro" diz mais que "a descrição". */
function changedSections(event: TaskActivityEvent): (keyof DescriptionSections)[] {
  const text = (value: unknown) => parseDescription(typeof value === "string" ? value : "");
  const before = text(event.oldValue), after = text(event.newValue);
  return (Object.keys(after) as (keyof DescriptionSections)[]).filter((key) => before[key] !== after[key]);
}

/** O que as telas mostram. "timeline" deixa de fora o texto das edições menores. */
export function taskActivity(comments: Comment[], taskId: string, names: Map<string, string>, mode: "timeline" | "full"): TaskActivityEvent[] {
  const events = mergeEdits(activityEventsFromComments(comments, taskId, names, Infinity))
    .map((event) => event.fieldKey === "description" ? { ...event, sections: changedSections(event) } : event);
  return mode === "full" ? events : trimMinorActivity(events);
}
