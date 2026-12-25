// Saiu versão nova: a aba aberta troca sozinha, sem ninguém precisar recarregar.
//
// As telas comuns já fazem isso pelo Next: o router.refresh() percebe que o
// servidor mudou e recarrega. O CRM e as Tarefas buscam os próprios dados, então
// ficavam na versão antiga até alguém apertar F5, com dado novo em tela velha.
//
// A troca só acontece com a pessoa parada e sem nada pela metade.

const QUIET_MS = 30_000;
let mine: string | null = null;
let touched = 0;
const holds = new Set<string>();

/** O que não pode se perder e não está à vista: rascunho de outra conversa, envio no meio. */
export function holdVersion(key: string, on: boolean) { if (on) holds.add(key); else holds.delete(key); }

async function live(): Promise<string | null> {
  try {
    const response = await fetch("/api/version", { cache: "no-store" });
    return response.ok ? ((await response.json()) as { version?: string }).version ?? null : null;
  } catch { return null; }
}

/** Guarda a versão desta aba e passa a notar quando a pessoa mexe nela. */
export function watchVersion() {
  const touch = () => { touched = Date.now(); };
  const events = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
  events.forEach((name) => window.addEventListener(name, touch, { passive: true, capture: true }));
  if (!mine) void live().then((version) => { mine ??= version; });
  return () => events.forEach((name) => window.removeEventListener(name, touch, { capture: true }));
}

/** Nada escrito, aberto, marcado, tocando ou saindo. */
export function nothingAtStake(now = Date.now()): boolean {
  if (holds.size || now - touched < QUIET_MS) return false;
  if (document.querySelector('[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [data-slot="dialog-content"], [data-slot="popover-content"], [data-recording], .bulk-bar')) return false;
  if ([...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("textarea, input:not([type=checkbox], [type=radio], [type=file], [type=hidden])")].some((field) => field.value.trim())) return false;
  return ![...document.querySelectorAll<HTMLMediaElement>("audio, video")].some((media) => !media.paused);
}

/** Verdadeiro quando a aba está velha e pode recarregar agora. */
export async function shouldReload(): Promise<boolean> {
  if (!nothingAtStake()) return false;
  const now = await live();
  if (!now) return false;
  mine ??= now;
  return now !== mine && nothingAtStake();
}
