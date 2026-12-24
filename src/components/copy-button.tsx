"use client";
import { Check, Copy, Link2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Copia o link ou o texto. Dando certo, só o check e “Copiado” em verde por instantes. */
export function CopyButton({ text, label = "Copiar link", compact }: { text: () => string; label?: string; compact?: boolean }) {
  const [state, setState] = useState<"" | "copied" | "error">("");
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const Icon = label.includes("link") ? Link2 : Copy;
  async function copy() {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text());
      setState("copied");
    } catch {
      setState("error");
    }
    timer.current = window.setTimeout(() => setState(""), 3200);
  }
  return (
    <button type="button" className="pc-manage rl-copy" data-state={state} data-compact={compact} aria-live="polite" onClick={copy}>
      {state === "copied" ? <Check size={16} /> : <Icon size={16} />}
      {state === "copied" ? "Copiado" : state === "error" ? "Não copiou, tente de novo" : label}
    </button>
  );
}
