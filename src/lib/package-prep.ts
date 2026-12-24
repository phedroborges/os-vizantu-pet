import { parseDescription } from "./description-sections";
import type { PlanCaptacao, PlanItemApproval, Task } from "./types";

type Piece = Pick<Task, "id" | "status" | "description">;
type Approval = Pick<PlanItemApproval, "taskId" | "status" | "reviewVersion">;
type Pack = Pick<PlanCaptacao, "packageKind" | "recordingAssigneeId" | "editingAssigneeId" | "clientProduces">;

export type PrepKey = "data" | "grava" | "edita" | "textos" | "liberados";
export type PrepStep = { key: PrepKey; label: string; done: boolean; count?: number; total?: number; firstMissing?: string };

const isCapture = (pack: Pack) => pack.packageKind === "capture";

/** O texto que a pessoa vai seguir. Item antigo guarda tudo fora das seções. */
export function scriptOf(task: Pick<Task, "description">, capture: boolean): string {
  const { roteiro, livre, direcionamento } = parseDescription(task.description);
  return roteiro || livre || (capture ? "" : direcionamento);
}

/** O cliente já liberou o texto: dá para gravar ou criar sem risco de refazer. */
export function isReleased(task: Piece, approvals: Approval[]): boolean {
  if (["rascunho", "aguardando_informacao", "aprovacao_copy"].includes(task.status)) return false;
  if (task.status !== "ajuste") return true;
  // "Ajuste" vale para o texto e para a arte. Só o do texto segura a gravação.
  const approval = approvals.find((item) => item.taskId === task.id);
  return !approval || approval.reviewVersion >= 100 || approval.status !== "changes_requested";
}

export const isRecorded = (task: Piece, approvals: Approval[]) => isReleased(task, approvals) && task.status !== "aguardando_captacao";

/** Tudo é tirado do estado real do pacote. Nada aqui se marca à mão. */
export function packagePrep({ pack, date, tasks, approvals }: { pack: Pack; date?: string; tasks: Piece[]; approvals: Approval[] }) {
  const capture = isCapture(pack);
  // O que o cliente reprovou saiu da fila e não segura o pacote.
  const live = tasks.filter((task) => task.status !== "problema");
  const count = (key: PrepKey, label: string, ok: (task: Piece) => boolean): PrepStep => {
    const missing = live.filter((task) => !ok(task));
    return { key, label, done: live.length > 0 && !missing.length, count: live.length - missing.length, total: live.length, firstMissing: missing[0]?.id };
  };
  const steps: PrepStep[] = [
    { key: "data", label: capture ? "Data da gravação" : "Data da criação", done: Boolean(date) },
    ...(capture ? [{ key: "grava" as const, label: "Quem grava", done: Boolean(pack.recordingAssigneeId) }] : []),
    { key: "edita", label: capture ? "Quem edita" : "Quem cria", done: Boolean(pack.editingAssigneeId || pack.clientProduces) },
    count("textos", capture ? "Roteiros escritos" : "Textos escritos", (task) => Boolean(scriptOf(task, capture))),
    count("liberados", "Textos liberados", (task) => isReleased(task, approvals)),
  ];
  const missing = steps.filter((step) => !step.done).length;
  const recorded = live.filter((task) => isRecorded(task, approvals)).length;
  return { capture, steps, missing, recorded, total: live.length, finished: capture && live.length > 0 && recorded === live.length };
}

/** Só o que falta, em uma linha: "Falta quem grava e 1 roteiro". */
export function prepSummary({ steps, missing, finished, total }: ReturnType<typeof packagePrep>): string {
  if (finished) return "Tudo gravado";
  if (!total) return "Sem conteúdo ainda";
  if (!missing) return "Tudo pronto";
  const names = steps.filter((step) => !step.done).map((step) => {
    const left = (step.total ?? 0) - (step.count ?? 0);
    if (step.key === "textos") return left === 1 ? "1 texto" : `${left} textos`;
    if (step.key === "liberados") return left === 1 ? "liberar 1 texto" : `liberar ${left} textos`;
    return step.key === "data" ? "a data" : step.label.toLowerCase();
  });
  return "Falta " + (names.length > 1 ? names.slice(0, -1).join(", ") + " e " : "") + names.at(-1);
}

/** Troca de lugar com o vizinho e devolve só os itens que mudaram de posição. */
export function reorder<T extends { id: string; sequenceOrder?: number }>(tasks: T[], id: string, step: 1 | -1): { order: T[]; changed: T[] } {
  const from = tasks.findIndex((task) => task.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= tasks.length) return { order: tasks, changed: [] };
  const moved = [...tasks];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  const order = moved.map((task, index) => ({ ...task, sequenceOrder: index }));
  return { order, changed: order.filter((task) => tasks.find((old) => old.id === task.id)?.sequenceOrder !== task.sequenceOrder) };
}
