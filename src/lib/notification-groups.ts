import type { Notification, NotificationType } from "./types";

// O aviso de atraso é gravado de novo a cada dia enquanto a tarefa não anda.
// Mostrar um por um enche a caixa com a mesma tarefa e esconde o que é novo,
// então aqui cada tarefa atrasada vale uma linha só.

/** O que a página sabe da tarefa do aviso. */
export type NotificationTask = { projectId: string; overdue: boolean };

export type NotificationGroup = {
  key: string;
  type: NotificationType;
  latest: Notification;
  ids: string[];
  unread: boolean;
  title: string;
  detail: string;
  /** Vencimento da tarefa atrasada (AAAA-MM-DD). */
  dueDate?: string;
};

export function notificationKey(item: Pick<Notification, "id" | "type" | "taskId">): string {
  return item.type === "task_overdue" && item.taskId ? `overdue:${item.taskId}` : item.id;
}

const brDate = (iso: string) => iso.split("-").reverse().join("/");

/** Título e detalhe como a pessoa lê. O texto gravado traz a data como veio do
 * banco, e em “Nova tarefa atribuída a você” o nome da tarefa fica no detalhe. */
export function notificationText(item: Notification): Pick<NotificationGroup, "title" | "detail" | "dueDate"> {
  if (item.type === "task_overdue") {
    const match = item.body.match(/^([\s\S]*) venceu em (\d{4}-\d{2}-\d{2})$/);
    if (match) return { title: match[1], detail: `Venceu em ${brDate(match[2])}`, dueDate: match[2] };
  }
  // O texto gravado é “tarefa · cliente”, e o nome da tarefa também pode ter “ · ”.
  if (item.type === "task_assigned" && item.body) return { title: item.body.replace(/ · [^·]*$/, ""), detail: item.title };
  return { title: item.title, detail: item.body.replace(/\d{4}-\d{2}-\d{2}/g, brDate) };
}

/** Uma linha por assunto, da mais recente para a mais antiga. */
export function groupNotifications(items: Notification[]): NotificationGroup[] {
  const groups = new Map<string, Notification[]>();
  for (const item of items) {
    const key = notificationKey(item);
    const same = groups.get(key);
    if (same) same.push(item);
    else groups.set(key, [item]);
  }
  return [...groups]
    .map(([key, same]) => {
      const latest = same.reduce((a, b) => (b.createdAt > a.createdAt ? b : a));
      return {
        key,
        type: latest.type,
        latest,
        ids: same.map((item) => item.id),
        unread: same.some((item) => !item.readAt),
        ...notificationText(latest),
      };
    })
    .sort((a, b) => b.latest.createdAt.localeCompare(a.latest.createdAt));
}

/** Dias corridos entre o vencimento e hoje. */
export function daysLate(dueDate: string, today: string): number {
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(dueDate)) / 86_400_000));
}
