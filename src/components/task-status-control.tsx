"use client";

import { ChevronDown, CircleDot, Clock3 } from "lucide-react";
import { useMemo, useState } from "react";
import { MetaRow } from "@/components/meta-row";
import { StartTaskButton } from "@/components/start-task-button";
import { StatusChoice } from "./task-options";
import { formatDuration, summarizeStatusDurations } from "@/lib/dates";
import { TASK_STATUSES, type StatusHistoryEntry, type TaskStatus } from "@/lib/types";

export function TaskStatusControl({
  status,
  statusHistory,
  colors,
  canStart = true,
  onChange,
}: {
  status: TaskStatus;
  statusHistory: StatusHistoryEntry[];
  colors: Map<TaskStatus, string>;
  /** Mostra o play enquanto a tarefa está em "Pronto para criação". */
  canStart?: boolean;
  onChange: (next: TaskStatus) => void;
}) {
  const [showTiming, setShowTiming] = useState(false);
  // Uma tarefa nova ainda não tem histórico — não faz sentido mostrar tempo
  // de um status que ainda nem começou a contar.
  const hasHistory = statusHistory.length > 0;

  const visitedDurations = useMemo(() => {
    if (!hasHistory) return [];
    const summary = summarizeStatusDurations(statusHistory);
    const byStatus = new Map(summary.map((entry) => [entry.status, entry]));
    return TASK_STATUSES.filter((def) => byStatus.has(def.value)).map((def) => ({
      def,
      entry: byStatus.get(def.value)!,
    }));
  }, [statusHistory, hasHistory]);

  const currentEntry = hasHistory ? visitedDurations.find(({ def }) => def.value === status)?.entry : undefined;
  // Atraso não entra aqui: quem passou do prazo continua na etapa em que
  // está. O aviso fica na linha de Entrega (ver task-modal).
  return (
    <MetaRow icon={<CircleDot size={13} />} label="Status">
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flexWrap: "wrap" }}>
        <StatusChoice value={status} colors={colors} choose={onChange} />
        {canStart && status === "pronto_para_criacao" ? (
          <StartTaskButton label onStart={() => onChange("em_criacao")} />
        ) : null}
        {currentEntry ? (
          <span style={{ color: "var(--muted-text)", fontSize: 10.5 }}>há {formatDuration(currentEntry.totalMs)}</span>
        ) : null}
        {hasHistory ? (
          <button
            type="button"
            className="status-timing-toggle"
            onClick={() => setShowTiming((current) => !current)}
            style={{ marginTop: 0 }}
          >
            <Clock3 size={10} />
            Tempo por status
            <ChevronDown size={10} style={{ transform: showTiming ? "rotate(180deg)" : undefined }} />
          </button>
        ) : null}
      </div>
      {showTiming && hasHistory ? (
        <div className="status-timing">
          <ul className="status-timing-list">
            {visitedDurations.map(({ def, entry }) => (
              <li key={def.value} className={`status-timing-row ${def.value === status ? "current" : ""}`}>
                <span>{def.label}</span>
                <span className="status-timing-value">{formatDuration(entry.totalMs)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </MetaRow>
  );
}
