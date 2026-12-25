"use client";
// Avisa quando a hora do próximo passo já está tomada na agenda de quem atende.
// Só avisa: quem decide se marca assim mesmo é a pessoa.
import { useEffect, useState } from "react";
import { useCrm, type CrmTools } from "@/components/crm-context";
import { clashText, takenOn, takenText, type Busy } from "@/lib/crm/busy";
import type { ActivityKind, CrmActivity, CrmDeal } from "@/lib/crm/types";
import type { SendRequest } from "@/lib/send-request";

/** `except` é o evento da própria reunião que está sendo mudada: ela não bate com ela mesma. */
async function askBusy(request: SendRequest, person: string, day: string, except?: string | null): Promise<Busy> {
  const response = await request(`/api/google/agenda/ocupado?${new URLSearchParams({ dia: day, pessoa: person, ...(except ? { exceto: except } : {}) })}`).catch(() => null);
  return (response?.ok && (await response.json().catch(() => null))) || { connected: false, busy: [] };
}
const nameOf = ({ members, me }: Pick<CrmTools, "members" | "me">, person: string) =>
  person === me ? "" : members.find((member) => member.id === person)?.name.split(" ")[0] ?? "O responsável";

/** O mesmo aviso para quando o passo muda de dia arrastado, sem abrir a janela. */
export async function clashAfterMove({ data, me, members, request }: Pick<CrmTools, "data" | "me" | "members" | "request">, deal: CrmDeal, step: CrmActivity, day: string): Promise<string> {
  if (!step.dueTime) return "";
  const person = deal.ownerId ?? me;
  const found = await askBusy(request, person, day, step.googleEventId);
  return found.connected ? clashText(day, step.dueTime, step.kind, takenOn(day, found.busy, data.deals, { id: person, me }, step.id), nameOf({ members, me }, person), step.minutes) : "";
}

export function TakenHours({ deal, day, time, kind, step, minutes, except = step?.googleEventId }: { /** Sem lead, vale a agenda de quem está usando. */ deal?: CrmDeal; day: string; time: string; kind: ActivityKind; /** O passo que está sendo mudado. */ step?: CrmActivity; minutes?: number; /** O evento do Google que está sendo mudado. */ except?: string | null }) {
  const { data, request, members, me } = useCrm();
  const person = deal?.ownerId ?? me;
  const key = `${person} ${day}`;
  const [answer, setAnswer] = useState<Busy & { key: string }>();
  useEffect(() => {
    let current = true;
    void askBusy(request, person, day, except).then((busy) => { if (current) setAnswer({ ...busy, key }); });
    return () => { current = false; };
  }, [request, person, day, except, key]);
  if (answer?.key !== key || !answer.connected) return null;
  const name = nameOf({ members, me }, person);
  const taken = takenOn(day, answer.busy, data.deals, { id: person, me }, step?.id);
  const clash = clashText(day, time, kind, taken, name, minutes);
  return (
    <>
      {taken.length ? <small className="vz-hint">Horários ocupados{name ? ` de ${name}` : ""}: {takenText(day, taken)}</small> : null}
      {answer.failed ? <small className="vz-hint">Não deu para conferir o Google Agenda agora.</small> : null}
      {answer.reconnect ? <small className="vz-hint">{name ? `Para ver as horas ocupadas, ${name} precisa conectar o Google Agenda de novo.` : <>Para ver suas horas ocupadas, <a href="/api/google/connect?para=agenda" target="_blank" rel="noreferrer">conecte o Google Agenda de novo</a>.</>}</small> : null}
      {/* Fora de small: nos diálogos ele é sempre cinza. */}
      {clash ? <span className="vz-hint vz-hint--error" role="alert">{clash}</span> : null}
    </>
  );
}
