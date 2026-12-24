"use client";
import { LockKeyhole } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { responseError } from "@/lib/request-error";
import type { ProjectCredential } from "@/lib/types";

export function CredentialConfirm({
  credential,
  preview,
  onClose,
  onReveal,
}: {
  credential: ProjectCredential;
  preview: boolean;
  onClose: () => void;
  onReveal: (secret: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector("input")?.focus();
    const hide = () => {
      if (document.hidden) el.close();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      pending.current?.abort();
    };
  }, []);
  async function check(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const input = e.currentTarget.querySelector("input")!;
    const password = input.value;
    input.value = "";
    setError("");
    if (preview) {
      if (password !== "vizantu-demo") {
        setError("Senha de demonstração incorreta.");
        input.focus();
        return;
      }
      onReveal(
        demoPasswords.get(credential.id) ?? (credential.kind === "instagram" ? "Caramelo!Insta-26" : "Caramelo!Ads-26"),
      );
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const res = await fetch("/api/credentials/" + credential.id + "/reveal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) {
        setError(await responseError(res, "confirmar sua senha"));
        return;
      }
      const { secret } = await res.json();
      if (!controller.signal.aborted && dialog.current?.open) onReveal(secret);
    } catch {
      if (!controller.signal.aborted) setError("Falha na conexão. Tente novamente.");
    } finally {
      setBusy(false);
      input.focus();
    }
  }
  return (
    <dialog
      className="mg-confirm"
      aria-labelledby={"confirm-" + credential.id}
      ref={dialog}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <form onSubmit={check} autoComplete="off">
        <LockKeyhole size={24} />
        <h3 id={"confirm-" + credential.id}>Confirme sua identidade</h3>
        <p>
          Para ver a senha de <strong>{credential.label}</strong>, confirme a senha do seu login no Vizantu OS.
        </p>
        {preview && (
          <p className="mg-demo">
            Use apenas a senha de teste <strong>vizantu-demo</strong>.
          </p>
        )}
        <label>
          Senha do Vizantu OS
          <input
            type="password"
            required
            autoComplete={preview ? "off" : "current-password"}
            maxLength={4096}
            readOnly={busy}
          />
        </label>
        {error && (
          <p role="alert" className="pc-danger">
            {error}
          </p>
        )}
        <div className="mg-tools">
          <button type="button" className="pc-manage" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="os-new" disabled={busy}>
            {busy ? "Verificando…" : "Confirmar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

// Apenas dados fictícios da prévia. Desaparecem ao recarregar a página.
export const demoPasswords = new Map<string, string>();
export const demoAccounts = new Map<string, ProjectCredential[]>();
