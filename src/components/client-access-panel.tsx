"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";

type Access = { blocked: boolean; reason: string };

/** Pausar o acesso do cliente à página do plano. Só o dono vê. */
export function ClientAccessPanel({ projectId, projectName, request = sendRequest }: { projectId: string; projectName: string; request?: SendRequest }) {
  const url = `/api/projects/${projectId}/access`;
  const [access, setAccess] = useState<Access>();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stale = false;
    request(url)
      .then(async (response) => {
        const problem = response.ok ? "" : await responseError(response, "ver o acesso do cliente");
        const body = response.ok ? await response.json() : undefined;
        if (stale) return;
        setError(problem);
        if (body) setAccess(body);
      })
      .catch(() => !stale && setError(networkError("ver o acesso do cliente")));
    return () => { stale = true; };
  }, [request, url, attempt]);

  async function save(blocked: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await request(url, jsonBody("PUT", { blocked, reason: blocked ? reason.trim() : "" }));
      if (response.ok) {
        setAccess(await response.json());
        setAsking(false);
        setReason("");
      } else setError(await responseError(response, "mudar o acesso do cliente"));
    } catch {
      setError(networkError("mudar o acesso do cliente"));
    }
    setBusy(false);
  }
  return (
    <section className="mg-data fn-access" id="acesso-do-cliente">
      <div>
        <h3>Página do cliente</h3>
        <p>
          {!access ? (error ? "" : "Conferindo o acesso…") : access.blocked ? <>Acesso pausado. {projectName} vê um aviso para falar com a Vizantu.{access.reason ? <><br />Motivo: {access.reason}</> : null}</> : `${projectName} abre os planos e aprova os conteúdos pelo link.`}
        </p>
        {error && !asking ? <p role="alert">{error}</p> : null}
      </div>
      {access ? (
        access.blocked ? <button type="button" className="os-new" disabled={busy} onClick={() => void save(false)}><Play size={15} /> {busy ? "Liberando…" : "Liberar acesso"}</button> : <button type="button" className="pc-manage" onClick={() => { setError(""); setAsking(true); }}><Pause size={15} /> Pausar acesso</button>
      ) : error ? <button type="button" className="pc-manage" onClick={() => setAttempt((n) => n + 1)}>Tentar de novo</button> : null}
      {asking ? (
        <Dialog open onOpenChange={(open) => !open && !busy && setAsking(false)}>
          <DialogContent className="os-create pl-dialog rl-dialog !max-w-[460px]">
            <DialogTitle>Pausar o acesso de {projectName}?</DialogTitle>
            <p>O link para de abrir na hora, até para quem já está com a página aberta. Nada é apagado, e o motivo só você vê.</p>
            <label className="fn-reason">
              Motivo
              <input className="vz-input" autoFocus maxLength={500} placeholder="Por exemplo: pagamento em atraso" value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            {error ? <p role="alert">{error}</p> : null}
            <footer>
              <button type="button" className="pc-manage" onClick={() => setAsking(false)} disabled={busy}>Cancelar</button>
              <button type="button" className="os-new" onClick={() => void save(true)} disabled={busy || !reason.trim()}>{busy ? "Pausando…" : "Pausar acesso"}</button>
            </footer>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}
