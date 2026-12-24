export type AssigneeSource = "manual" | "captacao" | "cliente" | undefined;

/** Escolha "o cliente produz" nos seletores de responsável. Não é um membro. */
export const CLIENT_ASSIGNEE = "cliente";

export function inheritsCaptureEditor(assigneeId: string | undefined, source: AssigneeSource): boolean {
  return source === "captacao" || source === "cliente" || (!assigneeId && source !== "manual");
}

/** Quem o pacote define para os seus conteúdos: alguém da equipe ou o cliente. */
export function packageAssignee(pack?: { editingAssigneeId?: string; clientProduces?: boolean }) {
  return pack?.clientProduces
    ? { assigneeId: undefined, assigneeSource: "cliente" as const }
    : { assigneeId: pack?.editingAssigneeId, assigneeSource: "captacao" as const };
}

export function producedByClient(task: { assigneeId?: string; assigneeSource?: AssigneeSource }): boolean {
  return !task.assigneeId && task.assigneeSource === "cliente";
}
