"use client";

import { useEffect, useSyncExternalStore } from "react";
import { normalizePreferences, type TaskPanel } from "./preferences";

// Como cada pessoa abre a tarefa: na tela grande ou na barra lateral. A escolha
// vai para a conta e fica copiada no aparelho, para a tarefa já abrir do jeito certo.
const KEY = "vz-task-panel";
const WIDE = "(min-width: 801px)";
const listeners = new Set<() => void>();
let chosen: TaskPanel | undefined;
let asked = false;

const isPanel = (value: unknown): value is TaskPanel => value === "tela" || value === "lateral";
function read(): TaskPanel | undefined {
  if (chosen) return chosen;
  try { const saved = localStorage.getItem(KEY); if (isPanel(saved)) chosen = saved; } catch { /* sem armazenamento: vale só nesta visita */ }
  return chosen;
}
function keep(panel: TaskPanel) {
  chosen = panel;
  try { localStorage.setItem(KEY, panel); } catch { /* idem */ }
  for (const tell of listeners) tell();
}
function subscribe(tell: () => void) {
  const screen = window.matchMedia?.(WIDE);
  listeners.add(tell);
  screen?.addEventListener("change", tell);
  return () => { listeners.delete(tell); screen?.removeEventListener("change", tell); };
}
/** No celular a tarefa ocupa a tela toda de qualquer jeito. */
const isSide = () => read() === "lateral" && (window.matchMedia?.(WIDE).matches ?? true);

export function useTaskPanel(localOnly = false) {
  const side = useSyncExternalStore(subscribe, isSide, () => false);
  useEffect(() => {
    // Aparelho novo: pergunta uma vez o que a pessoa já tinha escolhido.
    if (localOnly || asked || read()) return;
    asked = true;
    void fetch("/api/preferences").then(async (response) => {
      if (response.ok && !read()) keep(normalizePreferences((await response.json()).preferences).taskPanel);
    }).catch(() => { asked = false; });
  }, [localOnly]);
  return {
    side,
    swap() {
      const panel: TaskPanel = side ? "tela" : "lateral";
      keep(panel);
      if (!localOnly) void fetch("/api/preferences", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskPanel: panel }), keepalive: true }).catch(() => undefined);
    },
  };
}
