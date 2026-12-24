"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/avatar";
import type { BroadcastClient } from "@/components/broadcasts-view";
import { useConfirm } from "@/components/confirm-dialog";
import { ChatText } from "@/components/whatsapp-parts";
import { formatDateTime } from "@/lib/dates";
import { networkError, responseError } from "@/lib/request-error";
import type { SendRequest } from "@/lib/send-request";
import type { Broadcast } from "@/lib/whatsapp/service";

const STATUS: Record<Broadcast["status"], { label: string; tone: string }> = {
  sending: { label: "Enviando", tone: "violet" },
  done: { label: "Concluído", tone: "green" },
  cancelled: { label: "Cancelado", tone: "" },
};
const DELIVERY: Record<string, string> = { sent: "Enviado", pending: "Na fila", failed: "Falhou", skipped: "Cancelado", cancelled: "Cancelado" };

export function BroadcastHistory({ broadcasts, clients, request, reload, compose }: { broadcasts: Broadcast[]; clients: BroadcastClient[]; request: SendRequest; reload: () => Promise<void>; compose?: () => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const { confirm, ConfirmDialog } = useConfirm();
  const byId = new Map(clients.map((client) => [client.id, client]));

  async function cancel(broadcast: Broadcast, waiting: number) {
    if (!(await confirm({ title: "Cancelar o que falta?", message: `${waiting === 1 ? "1 grupo ainda não recebeu e não vai receber" : `${waiting} grupos ainda não receberam e não vão receber`}. O que já saiu não pode ser desfeito.`, confirmLabel: "Cancelar envios", cancelLabel: "Voltar", danger: true }))) return;
    setBusy(broadcast.id);
    setError("");
    try {
      const response = await request(`/api/whatsapp/broadcasts/${broadcast.id}`, { method: "DELETE" });
      if (!response.ok) return setError(await responseError(response, "cancelar o comunicado"));
      await reload();
    } catch {
      setError(networkError("cancelar o comunicado"));
    } finally {
      setBusy("");
    }
  }

  if (!broadcasts.length)
    return compose ? (
      <div className="rl-empty pl-surface">
        <h2>Nenhum comunicado enviado</h2>
        <p>Escreva uma vez e mande para o grupo de vários clientes: recesso, mudança de horário, novidade.</p>
        <button type="button" className="os-new" onClick={compose}>Escrever comunicado</button>
      </div>
    ) : null;
  return (
    <section className="pl-surface bc-history">
      <header className="pl-line"><h2>Enviados</h2></header>
      {error ? <p role="alert" className="rl-alert">{error}</p> : null}
      {broadcasts.map((broadcast) => {
        const total = broadcast.deliveries.length;
        const sent = broadcast.deliveries.filter((item) => item.status === "sent").length;
        const failed = broadcast.deliveries.filter((item) => item.status === "failed").length;
        const waiting = broadcast.deliveries.filter((item) => item.status === "pending").length;
        const status = STATUS[broadcast.status];
        return (
          <details key={broadcast.id}>
            <summary>
              <span className="cm-cell">
                <strong>{broadcast.title || broadcast.variations[0] || "Comunicado"}</strong>
                <small>{formatDateTime(broadcast.createdAt)}</small>
              </span>
              <div className="pl-progress" data-complete={sent === total}>
                <span><strong>{sent}</strong> de {total} {total === 1 ? "grupo" : "grupos"}{failed ? ` · ${failed} com falha` : ""}</span>
                <i><b style={{ width: (total ? (sent / total) * 100 : 0) + "%" }} /></i>
              </div>
              <span className="rl-tag" data-tone={failed && broadcast.status === "done" ? "red" : status.tone}>{failed && broadcast.status === "done" ? "Com falha" : status.label}</span>
              <ChevronDown size={17} />
            </summary>
            <div className="bc-open">
              <div>
                {broadcast.variations.map((text, index) => (
                  <div className="mg-bubble" key={index}>
                    {broadcast.variations.length > 1 ? <small>Texto {index + 1}</small> : null}
                    <ChatText>{text}</ChatText>
                  </div>
                ))}
                {broadcast.mediaUrl ? <a className="pl-text" href={broadcast.mediaUrl} target="_blank" rel="noreferrer">Ver {broadcast.mediaType === "video" ? "vídeo" : "imagem"}</a> : null}
              </div>
              <ul>
                {broadcast.deliveries.map((item) => {
                  const client = byId.get(item.projectId);
                  return (
                    <li key={item.projectId}>
                      <Avatar name={client?.name || "?"} imageUrl={client?.avatarUrl} color={client?.avatarColor} size={28} />
                      <span className="cm-cell">
                        <strong>{client?.name || "Cliente removido"}</strong>
                        <small data-late={item.status === "failed"}>{item.status === "failed" ? item.error || "Falhou" : `${DELIVERY[item.status] || item.status}${item.status === "sent" && item.sentAt ? " em " + formatDateTime(item.sentAt) : item.status === "pending" ? ", sai por volta de " + formatDateTime(item.scheduledAt) : ""}`}</small>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {broadcast.status === "sending" && waiting ? (
                <button type="button" className="pc-manage" onClick={() => cancel(broadcast, waiting)} disabled={busy === broadcast.id}>{busy === broadcast.id ? "Cancelando…" : "Cancelar o que falta"}</button>
              ) : null}
            </div>
          </details>
        );
      })}
      {ConfirmDialog}
    </section>
  );
}
