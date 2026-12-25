"use client";

import { CircleDot } from "lucide-react";
import { MetaRow } from "@/components/meta-row";
import { StatusChoice } from "./task-options";
import type { TaskStatus } from "@/lib/types";

// Só a etapa. O play fica no rodapé da tarefa e o tempo em cada etapa, no Dashboard.
export function TaskStatusControl({ status, colors, onChange }: { status: TaskStatus; colors: Map<TaskStatus, string>; onChange: (next: TaskStatus) => void }) {
  return (
    <MetaRow icon={<CircleDot size={13} />} label="Status">
      <StatusChoice value={status} colors={colors} choose={onChange} />
    </MetaRow>
  );
}
