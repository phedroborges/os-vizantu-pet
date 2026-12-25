"use client";

import { useSyncExternalStore } from "react";

// Um relógio só para a tela inteira: vinte demandas contando dividem o mesmo
// intervalo, e só quem mostra o tempo desenha de novo.
let now = 0;
let timer: number | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (timer === undefined) {
    now = Date.now();
    timer = window.setInterval(() => {
      now = Date.now();
      listeners.forEach((run) => run());
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

/** Agora, em milissegundos. Zero até a tela montar. */
export const useNow = () => useSyncExternalStore(subscribe, () => now, () => 0);
