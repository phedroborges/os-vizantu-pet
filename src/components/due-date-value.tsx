"use client";

import { TriangleAlert } from "lucide-react";
import { formatTaskDate, type DateFormatKey } from "@/lib/date-format";
import { overdueDays } from "@/lib/dates";
import type { TaskStatus } from "@/lib/types";

// Atraso é cobrado em toda etapa ainda não entregue. Enviar para aprovação
// encerra o prazo operacional, mesmo se a publicação acontecer depois.
export function DueDateValue({
  dueDate,
  status,
  dateFormat,
}: {
  dueDate?: string;
  status: TaskStatus;
  dateFormat: DateFormatKey;
}) {
  const late = overdueDays(dueDate, status);
  // A segunda linha já informa os dias de atraso.
  const dateStyle = late && (dateFormat === "inteligente" || dateFormat === "relativo") ? "curto" : dateFormat;
  const label = formatTaskDate(dueDate, dateStyle);
  // Sempre num <span> com classe, mesmo no prazo: sem elemento pra estilizar,
  // "daqui 5 dias" quebrava em duas linhas na coluna estreita e esticava a
  // altura da linha inteira da tabela.
  if (!late) return <span className="due-value">{label}</span>;

  const dias = `${late} ${late === 1 ? "dia" : "dias"}`;
  return (
    <span className="due-value overdue" title={`Atrasada há ${dias}`}>
      <span className="due-value-date">
        <TriangleAlert size={12} strokeWidth={2.4} />
        {label}
      </span>
      <small>atrasada há {dias}</small>
    </span>
  );
}
