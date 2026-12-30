"use client";

// Manter a tela viva sem F5.
//
// Todas as páginas do admin são server components com force-dynamic, e o
// navegador nunca fala com o Supabase (a chave de service role é só do
// servidor, ver supabase-client.ts). Então Realtime do Supabase está fora:
// exigiria abrir RLS e expor as tabelas ao anon, que é uma troca ruim só pra
// economizar um poll.
//
// O que sobra é revalidar o server component. router.refresh() faz exatamente
// isso e preserva o estado de cliente, então formulário aberto, rascunho não
// salvo e popover não somem no meio do caminho.
//
// Dois gatilhos, na ordem de importância:
// 1. Voltar pra aba. É o momento em que a tela está mais velha e é o que o
//    usuário percebe como "não atualiza".
// 2. Intervalo, só com a aba visível. Aba de fundo não gasta consulta.
//
// E uma trava: enquanto a pessoa digita, não atualiza. router.refresh() não
// derruba o que já está no estado, mas re-renderizar a árvore embaixo do
// cursor é desconfortável o bastante pra valer o cuidado.

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";
import { shouldReload, watchVersion } from "@/lib/new-version";

// Tela que guarda os dados em estado próprio (a de tarefas) não ganha nada com
// router.refresh(): as props novas chegam e o estado continua o antigo. Pior,
// com uma tarefa aberta a barra de endereço aponta pra /tarefas/[id] enquanto
// a árvore do Next ainda é a de /tarefas, e o refresh troca de rota: desmonta
// a tela, mostra o loading e reabre a tarefa. Essa tela registra aqui o seu
// próprio jeito de buscar o que mudou, e os gatilhos passam a chamar ele.
type ScreenRefresher = () => Promise<void>;
let screenRefresher: ScreenRefresher | null = null;

/** A tela assume a atualização enquanto estiver montada. */
export function useScreenRefresh(refresher: ScreenRefresher | null) {
  useEffect(() => {
    screenRefresher = refresher;
    return () => { if (screenRefresher === refresher) screenRefresher = null; };
  }, [refresher]);
}

/** Atualiza a tela atual pelo caminho certo pra ela. Falha de rede fica
 * calada: a próxima rodada tenta de novo. */
export async function refreshScreen(router: { refresh: () => void }) {
  if (!screenRefresher) return router.refresh();
  try { await screenRefresher(); } catch { /* tenta de novo no próximo ciclo */ }
}

/** 20s é o meio-termo entre o sino (60s) e o painel do cliente (15s). */
export const LIVE_REFRESH_MS = 20_000;

/** Enquanto o foco está num campo de texto, adiar. */
export function isEditing(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return (element as HTMLElement).isContentEditable === true;
}

export function useLiveRefresh(intervalMs: number = LIVE_REFRESH_MS) {
  const router = useRouter();
  useEffect(() => watchVersion(), []);
  useEffect(() => {
    const auto = () => {
      if (document.visibilityState !== "visible") return;
      if (isEditing(document.activeElement)) return;
      startTransition(() => refreshScreen(router));
      // Só as telas que buscam os próprios dados: nas outras o Next já troca.
      if (screenRefresher) void shouldReload().then((old) => { if (old) window.location.reload(); });
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") auto();
    };

    window.addEventListener("focus", auto);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(auto, intervalMs);

    return () => {
      window.removeEventListener("focus", auto);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [intervalMs, router]);
}
