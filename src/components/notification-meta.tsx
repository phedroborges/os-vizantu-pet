import { AtSign, Clock3, FileText, Megaphone, Receipt, UserCheck, type LucideIcon } from "lucide-react";
import type { NotificationType } from "@/lib/types";

export const NOTIFICATION_META: Record<NotificationType, { label: string; plural: string; icon: LucideIcon }> = {
  mention: { label: "Menção", plural: "Menções", icon: AtSign },
  task_assigned: { label: "Nova tarefa", plural: "Tarefas novas", icon: UserCheck },
  task_overdue: { label: "Atraso", plural: "Atrasos", icon: Clock3 },
  announcement: { label: "Aviso", plural: "Avisos", icon: Megaphone },
  contract_ending: { label: "Contrato", plural: "Contratos", icon: FileText },
  finance_closing: { label: "Pagamento", plural: "Pagamentos", icon: Receipt },
};

/** Para onde o aviso leva. Na prévia, as páginas ficam em outro endereço. */
export function notificationHref(actionUrl: string | undefined, preview?: boolean): string {
  if (!actionUrl) return preview ? "/design-system/os/notificacoes" : "/notificacoes";
  if (!preview) return actionUrl;
  const task = actionUrl.match(/^\/tarefas\/(.+)$/);
  if (task) return "/design-system/os/tarefas?tarefa=" + task[1];
  return "/design-system/os" + (actionUrl.startsWith("/contratos") ? actionUrl : "/notificacoes");
}
