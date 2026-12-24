"use client";
import { Check, Copy, ExternalLink, RefreshCw } from "lucide-react";
import { useState, useEffect } from "react";
import { useConfirm } from "./confirm-dialog";
import type { ClientLink } from "@/lib/types";
export function ClientLinkPanel({
  projectId,
  projectName,
  planId,
  canEdit,
  preview,
}: {
  projectId: string;
  projectName: string;
  planId: string;
  canEdit: boolean;
  preview: boolean;
}) {
  const [url, setUrl] = useState(preview ? "/design-system/os/planos/" + planId + "/cliente" : "");
  const [busy, setBusy] = useState(!preview);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const { confirm, ConfirmDialog } = useConfirm();
  const endpoint = "/api/projects/" + projectId + "/link";
  const suffix = "?plan=" + encodeURIComponent(planId);
  useEffect(() => {
    if (preview) return;
    const ctrl = new AbortController();
    fetch(endpoint, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const { links } = await r.json();
        const link = links.find(
          (l: ClientLink) => !l.revokedAt && (!l.expiresAt || Date.parse(l.expiresAt) > Date.now()),
        );
        if (link) setUrl("/c/" + link.token + suffix);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError("Não foi possível consultar o link.");
      })
      .finally(() => setBusy(false));
    return () => ctrl.abort();
  }, [endpoint, suffix, preview]);
  async function copy(rotate = false) {
    if (
      rotate &&
      !(await confirm({
        title: "Substituir o link do projeto?",
        message: "O endereço anterior de " + projectName + " deixa de funcionar para todos os planos.",
        confirmLabel: "Substituir link",
        danger: true,
      }))
    )
      return;
    setError("");
    setBusy(true);
    try {
      let value = url;
      if (!preview && (!value || rotate)) {
        const res = await fetch(endpoint + (rotate ? "?rotate=1" : ""), { method: "POST" });
        if (!res.ok) return setError("Não foi possível gerar o link.");
        value = "/c/" + (await res.json()).link.token + suffix;
        setUrl(value);
      }
      await navigator.clipboard.writeText(location.origin + value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setError("Não foi possível copiar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="pl-actions">
      {url && (
        <a className="pc-manage" target="_blank" rel="noopener noreferrer" href={url}>
          <ExternalLink size={15} />
          Ver como cliente
        </a>
      )}
      {(url || canEdit) && (
        <button className="pc-manage" disabled={busy} onClick={() => copy()} data-success={copied}>
          {copied ? (
            <>
              <Check size={16} />
              Copiado
            </>
          ) : (
            <>
              <Copy size={15} />
              {url || busy ? "Copiar link" : "Gerar e copiar link"}
            </>
          )}
        </button>
      )}
      {canEdit && url && !preview && (
        <button aria-label="Substituir link do projeto" title="Substituir link do projeto" onClick={() => copy(true)}>
          <RefreshCw size={15} />
        </button>
      )}
      {error && <small role="alert">{error}</small>}
      {ConfirmDialog}
    </div>
  );
}
