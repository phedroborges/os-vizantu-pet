import { useCallback, useEffect, useRef, useState } from "react";

/** Grava sozinho, com folga. Uma gravação por vez: o que mudou no meio do
 * caminho vai na próxima, e o que falhou volta para a fila em vez de sumir.
 * `send` devolve o texto do erro, ou vazio quando deu certo. */
export function useAutosave<T extends object>(send: (patch: T, last: () => boolean) => Promise<string>, delay = 700) {
  const [state, setState] = useState<"" | "saving" | "saved" | "error">("");
  const [error, setError] = useState("");
  const pending = useRef<T | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<number>(undefined);
  const sender = useRef(send);
  useEffect(() => {
    sender.current = send;
  });

  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current);
    if (running.current) await running.current;
    const patch = pending.current;
    if (!patch) return true;
    pending.current = null;
    const run = (async () => {
      setState("saving");
      const problem = await sender.current(patch, () => !pending.current);
      if (problem) pending.current = { ...patch, ...(pending.current as T | null) };
      setError(problem);
      setState(problem ? "error" : "saved");
      return !problem;
    })();
    running.current = run;
    const ok = await run;
    running.current = null;
    return ok;
  }, []);
  // Sair no meio da digitação ainda grava o que falta.
  useEffect(() => () => void flush(), [flush]);

  const push = useCallback(
    (patch: T, now = false) => {
      pending.current = { ...(pending.current as T | null), ...patch };
      window.clearTimeout(timer.current);
      if (now) return void flush();
      timer.current = window.setTimeout(() => void flush(), delay);
    },
    [delay, flush],
  );
  return { push, flush, state, error };
}
