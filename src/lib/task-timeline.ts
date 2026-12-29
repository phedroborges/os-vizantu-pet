import type { Comment, TaskActivityEvent } from "./types";

// O que conta a história da tarefa para quem bate o olho: mudou de etapa,
// mudou de mão, mudou de prazo. Todo o resto (texto, tags, link) continua
// registrado e restaurável no histórico completo, mas na linha do tempo vira
// um grupo recolhido — uma descrição salva a cada pausa de digitação
// soterrava as três coisas que importam.
export const KEY_ACTIVITY_FIELDS = new Set(["created", "status", "assigneeId", "dueDate"]);

export function isKeyActivity(event: Pick<TaskActivityEvent, "fieldKey">): boolean {
  return KEY_ACTIVITY_FIELDS.has(event.fieldKey);
}

export type TimelineItem =
  | { kind: "comment"; id: string; createdAt: string; comment: Comment }
  | { kind: "event"; id: string; createdAt: string; event: TaskActivityEvent }
  | { kind: "minor"; id: string; createdAt: string; events: TaskActivityEvent[] };

/** Linha do tempo da mais recente para a mais antiga. Edições menores
 * seguidas, sem um comentário ou uma mudança importante entre elas, viram um
 * grupo só. */
export function buildTimeline(activity: TaskActivityEvent[], comments: Comment[]): TimelineItem[] {
  const entries = [
    ...activity.map((event) => ({ at: new Date(event.createdAt).getTime(), event, comment: undefined })),
    ...comments.map((comment) => ({ at: new Date(comment.createdAt).getTime(), event: undefined, comment })),
  ].toSorted((a, b) => b.at - a.at);
  const items: TimelineItem[] = [];
  for (const entry of entries) {
    if (entry.comment) {
      items.push({ kind: "comment", id: `comment-${entry.comment.id}`, createdAt: entry.comment.createdAt, comment: entry.comment });
    } else if (isKeyActivity(entry.event)) {
      items.push({ kind: "event", id: `activity-${entry.event.id}`, createdAt: entry.event.createdAt, event: entry.event });
    } else {
      const last = items.at(-1);
      if (last?.kind === "minor") last.events.push(entry.event);
      else items.push({ kind: "minor", id: `minor-${entry.event.id}`, createdAt: entry.event.createdAt, events: [entry.event] });
    }
  }
  return items;
}

const EDIT_SESSION_MS = 60 * 60_000;
// Apagar um trecho grande abre um registro novo: é a versão que alguém vai querer de volta.
const BIG_REMOVAL = 80;

const plain = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, "") : JSON.stringify(value ?? "");
const sameValue = (a: unknown, b: unknown) => plain(a) === plain(b) || (plain(a) || '""') === (plain(b) || '""');

/** O trecho que mudou entre dois textos, em palavras inteiras. */
export function changedText(before: string, after: string): { lead: string; removed: string; added: string; tail: string } {
  const limit = Math.min(before.length, after.length);
  let start = 0;
  while (start < limit && before[start] === after[start]) start++;
  if (/\S/.test(before[start] ?? "") || /\S/.test(after[start] ?? "")) while (start > 0 && /\S/.test(before[start - 1])) start--;
  let end = 0;
  while (end < limit - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  if (/\S/.test(before[before.length - 1 - end] ?? "") || /\S/.test(after[after.length - 1 - end] ?? "")) while (end > 0 && /\S/.test(before[before.length - end])) end--;
  return { lead: after.slice(0, start), tail: after.slice(after.length - end), removed: before.slice(start, before.length - end).trim(), added: after.slice(start, after.length - end).trim() };
}

/** O texto salva a cada pausa de digitação. Aqui as edições seguidas da mesma
 * pessoa no mesmo campo viram uma só, do primeiro "antes" ao último "depois", e
 * o que não mudou nada no fim das contas (ou só espaço) some. Os registros
 * continuam inteiros no banco. Recebe e devolve da mais recente para a mais antiga. */
export function mergeEdits(events: TaskActivityEvent[]): TaskActivityEvent[] {
  const kept: (TaskActivityEvent | null)[] = [];
  const open = new Map<string, number>();
  for (const event of events.toReversed()) {
    // Arrastar um cartão muda a ordem de vários: não conta nada sobre a tarefa.
    if (event.fieldKey === "sequenceOrder") continue;
    if (event.fieldKey === "created" || event.fieldKey === "status") {
      open.clear();
      kept.push(event);
      continue;
    }
    const at = open.get(event.fieldKey);
    const previous = at === undefined ? null : kept[at];
    const together = previous
      && previous.actorMemberId === event.actorMemberId
      && Date.parse(event.createdAt) - Date.parse(previous.createdAt) <= EDIT_SESSION_MS
      && sameValue(previous.newValue, event.oldValue)
      && !(typeof event.oldValue === "string" && changedText(event.oldValue, typeof event.newValue === "string" ? event.newValue : "").removed.length > BIG_REMOVAL);
    if (together) kept[at!] = null;
    kept.push(together ? { ...event, oldValue: previous.oldValue } : event);
    open.set(event.fieldKey, kept.length - 1);
  }
  return kept.filter((event): event is TaskActivityEvent => event !== null && (event.fieldKey === "created" || !sameValue(event.oldValue, event.newValue))).reverse();
}

// Campos de texto e escolha única voltam como string vazia quando o valor
// antigo era "nenhum": é assim que o PATCH da tarefa entende "limpar".
const RESTORABLE_TEXT = new Set(["name", "description", "dueDate", "driveLink", "captacaoId"]);
const RESTORABLE_LISTS = new Set(["formatTagIds", "channelTagIds", "categoryTagIds"]);
const RESTORABLE_AS_IS = new Set(["status", "kind", "projectId"]);

/** O corpo do PATCH que devolve o campo ao valor que ele tinha ANTES desta
 * mudança. `null` quando o registro não guarda o bastante para restaurar
 * (imagens gravam só a contagem; criação não tem "antes"). */
export function restorePayload(event: Pick<TaskActivityEvent, "fieldKey" | "oldValue">): Record<string, unknown> | null {
  const { fieldKey, oldValue } = event;
  if (RESTORABLE_TEXT.has(fieldKey)) {
    // Uma tarefa sem nome não salva: não há o que restaurar.
    if (fieldKey === "name" && (typeof oldValue !== "string" || !oldValue.trim())) return null;
    return { [fieldKey]: typeof oldValue === "string" ? oldValue : "" };
  }
  // Etiqueta que saiu do sistema fica no histórico pelo nome: não há id para devolver.
  if (RESTORABLE_LISTS.has(fieldKey)) return Array.isArray(oldValue) && !oldValue.some((id) => /[^\w-]|^[A-ZÀ-Ú]/.test(String(id))) ? { [fieldKey]: oldValue } : null;
  if (RESTORABLE_AS_IS.has(fieldKey)) return typeof oldValue === "string" && oldValue ? { [fieldKey]: oldValue } : null;
  if (fieldKey === "assigneeId") return { assigneeId: typeof oldValue === "string" && oldValue ? oldValue : null };
  if (fieldKey === "seasonal" || fieldKey === "isAd") return typeof oldValue === "boolean" ? { [fieldKey]: oldValue } : null;
  return null;
}
