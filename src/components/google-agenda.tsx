"use client";

import { useCallback, useEffect, useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import type { Ask } from "@/components/settings-view";
import { formatDateTime } from "@/lib/dates";

export type AgendaState = { ready: boolean; email?: string; connectedAt?: string; syncedAt?: string; problem?: string; count?: number };
const RESULTS: Record<string, string> = {
  "agenda-cancelado": "Você saiu antes de permitir. Nada foi ligado.",
  "agenda-falhou": "A conexão não terminou. Tente de novo e deixe marcada a permissão da agenda.",
};

/** A agenda do CRM no Google Agenda de quem está usando. Cada pessoa liga a sua. */
export function GoogleAgenda({ ask, preview, result }: { ask: Ask; preview: boolean; result?: string }) {
  const [data, setData] = useState<AgendaState>();
  const [problem, setProblem] = useState(result ? RESULTS[result] ?? "" : "");
  const { confirm, ConfirmDialog } = useConfirm();
  const load = useCallback(async () => {
    const answer = await ask<AgendaState>("/api/google/agenda", "abrir a agenda do Google");
    if (answer.error) return setProblem(answer.error);
    setData(answer.data);
  }, [ask]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function disconnect() {
    if (!(await confirm({ title: "Desconectar o Google Agenda?", message: "A agenda CRM Vizantu sai do seu Google. Nada muda no CRM, nem nas suas outras agendas.", confirmLabel: "Desconectar", danger: true }))) return;
    const { error } = await ask("/api/google/agenda", "desconectar a agenda", { method: "DELETE" });
    setProblem(error);
    if (!error) await load();
  }
  const connect = (label: string) => preview
    ? <button type="button" className="os-new" onClick={async () => { await ask("/api/google/agenda", "conectar", { method: "POST" }); setProblem(""); await load(); }}>{label}</button>
    : <a className="os-new" href="/api/google/connect?para=agenda">{label}</a>;
  const on = Boolean(data?.connectedAt);
  const count = data?.count ?? 0;
  const detail = !on ? "Os próximos passos, as mensagens agendadas e as vendas previstas dos seus leads aparecem no seu Google Agenda; as tarefas dos projetos, não. Da sua agenda principal, o sistema só vê quais horas estão ocupadas, nunca o compromisso."
    : [data?.email, count === 1 ? "1 compromisso" : `${count} compromissos`, data?.syncedAt ? `atualizada ${formatDateTime(data.syncedAt)}` : ""].filter(Boolean).join(" · ");
  return (
    <section className="pl-surface st-block">
      <header className="st-head">
        <div><h2>{on ? "Agenda do CRM no seu Google" : "Agenda do CRM"}</h2><p>{detail}</p></div>
        <div className="pl-actions">
          {data?.ready && (!on || data.problem) ? connect(on ? "Conectar de novo" : "Conectar agenda") : null}
          {on ? <button type="button" className="pc-manage" onClick={() => void disconnect()}>Desconectar</button> : null}
        </div>
      </header>
      {on && !data?.problem ? <p className="st-note">O que muda no CRM muda lá em até um minuto. Para remarcar, use a Agenda do CRM. Da sua agenda principal, o sistema só vê quais horas estão ocupadas, nunca o compromisso.</p> : null}
      {data && !data.ready ? <p className="st-note">Falta o cadastro do sistema no Google.</p> : null}
      {problem || data?.problem ? <p className="st-problem" role="alert">{problem || data?.problem}</p> : null}
      {ConfirmDialog}
    </section>
  );
}
