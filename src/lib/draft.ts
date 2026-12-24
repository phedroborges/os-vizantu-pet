"use client";
import { useMemo, useSyncExternalStore } from "react";

// Rascunho do que a pessoa está montando em um diálogo. Fica no navegador, vale
// para qualquer aba e sobrevive a recarregar: a tela pode cair, o trabalho não.
const PREFIX = "vz-rascunho:";
const CHANGED = "vz-rascunho";
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/** `open` diz se o diálogo estava aberto quando a tela caiu, e então ele volta sozinho. */
export type Draft<T> = { value: T; open: boolean; at: number };

/** A montagem da produção de um plano. Quem cria o plano já deixa a montagem aberta. */
export const productionDraftKey = (planId: string, userId: string) => "producao:" + planId + ":" + userId;

export function readDraft(key: string): string | null {
  try {
    const text = localStorage.getItem(PREFIX + key);
    if (!text) return null;
    const { at } = JSON.parse(text) as Draft<unknown>;
    if (Date.now() - at < MAX_AGE) return text;
    localStorage.removeItem(PREFIX + key);
  } catch {
    // Sem armazenamento ou conteúdo ilegível: segue sem rascunho.
  }
  return null;
}

export function saveDraft<T>(key: string, value: T, open = true) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ value, open, at: Date.now() } satisfies Draft<T>));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGED));
}

// Só escuta a própria aba: abrir um diálogo aqui não pode abrir outro ali.
function subscribe(update: () => void) {
  window.addEventListener(CHANGED, update);
  return () => window.removeEventListener(CHANGED, update);
}

export function useDraft<T>(key: string): Draft<T> | null {
  const text = useSyncExternalStore(
    subscribe,
    () => readDraft(key),
    () => null,
  );
  return useMemo(() => (text ? (JSON.parse(text) as Draft<T>) : null), [text]);
}
