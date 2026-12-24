"use client";
import { Check } from "lucide-react";

export type Notice = { text: string; error?: boolean } | null;

/** Aparece só quando há o que salvar, ou para dizer que salvou ou falhou. */
export function SaveBar({ dirty, busy, notice, save, discard, hint = "Alterações não salvas" }: { dirty: boolean; busy: boolean; notice: Notice; save: () => void; discard: () => void; hint?: string }) {
  if (!dirty && !notice) return null;
  return (
    <div className="rl-savebar">
      <p role={notice?.error ? "alert" : "status"} data-ok={!dirty && !notice?.error}>
        {!dirty && !notice?.error ? <Check size={16} /> : null}
        {notice?.text || hint}
      </p>
      {dirty ? (
        <div className="pl-actions">
          <button type="button" className="pc-manage" onClick={discard} disabled={busy}>Descartar</button>
          <button type="button" className="os-new" onClick={save} disabled={busy}>{busy ? "Salvando…" : notice?.error ? "Tentar de novo" : "Salvar"}</button>
        </div>
      ) : null}
    </div>
  );
}
