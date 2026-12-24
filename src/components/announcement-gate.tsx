"use client";

import { Megaphone } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { Announcement } from "@/lib/types";

// Renderizado uma vez em AdminShell (presente em toda página autenticada) —
// busca os avisos ainda não confirmados PARA este usuário e mostra um modal
// bloqueante: sem botão de fechar, sem fechar no ESC, sem fechar clicando
// fora (Dialog fica sempre "open" enquanto houver pendência, e não recebe
// onOpenChange — nada faz ele fechar sozinho). Só o botão "Ok, entendi"
// grava o ack; aí passa pro próximo pendente, se houver, ou desmonta.
export function AnnouncementGate() {
  const [queue, setQueue] = useState<Announcement[]>([]);
  const [acking, setAcking] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/announcements?pending=1")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.announcements)) setQueue(data.announcements);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const current = queue[0];
  if (!current) return null;

  async function ack() {
    if (acking) return;
    setAcking(true);
    setFailed(false);
    const ok = await fetch(`/api/announcements/${current.id}/ack`, { method: "POST" }).then((r) => r.ok, () => false);
    setAcking(false);
    // Sem gravar a leitura, o aviso voltaria a cobrir a tela na próxima página.
    if (!ok) return setFailed(true);
    setQueue((q) => q.slice(1));
  }

  return (
    // Controlado sempre aberto, cancelando qualquer tentativa de fechar (ESC,
    // clique fora) — só o botão "Ok, entendi" avança a fila via ack().
    <Dialog open onOpenChange={(_open, eventDetails) => eventDetails.cancel()} disablePointerDismissal>
      <DialogContent showCloseButton={false} className="os-create pl-dialog rl-dialog !max-w-[460px]">
        <i className="rl-gate-icon"><Megaphone size={20} /></i>
        <DialogTitle>{current.title || "Aviso"}</DialogTitle>
        <p className="rl-gate-text">{current.body}</p>
        {failed ? <p role="alert">Não deu para registrar a leitura. Tente de novo.</p> : null}
        <footer>
          <span>{queue.length > 1 ? `Mais ${queue.length - 1} depois deste` : ""}</span>
          <button type="button" className="os-new" onClick={ack} disabled={acking}>{acking ? "Confirmando…" : "Ok, entendi"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
