"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { playEffect } from "@/lib/play-effect";

/** O play do aviso de demandas paradas. Na lista, no calendário e na demanda, ver task-play. */
export function StartTaskButton({ onStart }: { onStart: () => void | Promise<void> }) {
  const [starting, setStarting] = useState(false);
  async function start(event: React.MouseEvent<HTMLButtonElement>) {
    if (starting) return;
    playEffect("comecar", event.currentTarget);
    setStarting(true);
    try { await onStart(); } finally { setStarting(false); }
  }
  return (
    <button type="button" className="start-task" onClick={start} disabled={starting} title="Leva a tarefa para Em criação">
      <Play size={11} fill="currentColor" strokeWidth={0} />
      {starting ? "Começando…" : "Começar"}
    </button>
  );
}
