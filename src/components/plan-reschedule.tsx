"use client";

import { ArrowRight, Loader2, Wand2 } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatDueDate } from "@/lib/dates";
import { networkError, responseError } from "@/lib/request-error";
import type { ScheduleMove, WeekDiagnosis } from "@/lib/plan-schedule";
import {addDays,reschedulePlan,weeklyDiagnosis,type ScheduleItem} from "@/lib/plan-schedule";
import {todayIso} from "@/lib/dates";
import type { Task } from "@/lib/types";

// Reorganizar o calendário pelo que o cliente já aprovou.
//
// Sempre em dois passos: primeiro a simulação, depois a aplicação. Reescrever
// as datas do mês inteiro de um cliente é a última coisa que deveria acontecer
// com um clique só e sem ninguém ver o que vai mudar.

const NOMES: Record<string, string> = { video: "vídeo", carrossel: "carrossel", estatico: "estático" };

export function PlanRescheduleButton({ planId, onApplied, onClose, preview }: { onClose: () => void; preview?:{items:ScheduleItem[],tasks:Task[]};planId: string; onApplied: (tasks: Task[]) => void }) {
  const [previa, setPrevia] = useState<{ moves: ScheduleMove[]; weeks: WeekDiagnosis[] } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState("");

  // O menu que tem este botão some enquanto a janela está aberta e fecha com ela.
  function fechar() {
    setPrevia(null);
    onClose();
  }

  async function simular() {
    setIsLoading(true);
    setError("");
    try {
if(preview){setPrevia({...reschedulePlan(preview.items,{minDate:addDays(todayIso(),1)}),weeks:weeklyDiagnosis(preview.items)});return}
      const response = await fetch(`/api/plans/${planId}/reschedule`);
      if (!response.ok) return setError(await responseError(response, "simular a reorganização"));
      setPrevia(await response.json());
    } catch {
      setError(networkError("simular a reorganização"));
    } finally {
      setIsLoading(false);
    }
  }

  async function aplicar() {
    setIsApplying(true);
    try {
if(preview&&previa){onApplied(preview.tasks.map(t=>({...t,dueDate:previa.moves.find(m=>m.id===t.id)?.to??t.dueDate})));fechar();return}
      const response = await fetch(`/api/plans/${planId}/reschedule`, { method: "POST" });
      if (!response.ok) return setError(await responseError(response, "reorganizar o plano"));
      const { tasks } = await response.json();
      onApplied(tasks);
      fechar();
    } catch {
      setError(networkError("reorganizar o plano"));
    } finally {
      setIsApplying(false);
    }
  }

  return (
    <>
      <button type="button" className="pc-manage" aria-expanded={Boolean(previa)} onClick={simular} disabled={isLoading}>
        {isLoading ? <Loader2 size={13} className="ai-spin" /> : <Wand2 size={13} />} Reorganizar pelo aprovado
      </button>
      {error && !previa ? <span className="pl-wait" role="alert">{error}</span> : null}

      {previa ? (
        <Dialog open onOpenChange={(open) => !open && fechar()}>
          <DialogContent className="os-create pl-dialog !max-w-[600px]">
            <div>
              <DialogTitle>Reorganizar o calendário</DialogTitle>
              <p>O que está aprovado ou finalizado não muda de dia. No resto, quem já tem o texto aprovado vai para as datas mais próximas, e o que ainda está em aprovação fica para depois.</p>
            </div>
            {previa.moves.length ? (
              <ul className="tk-list">
                {previa.moves.map((move) => (
                  <li key={move.id}>
                    <strong>{move.name}</strong>
                    <span>{formatDueDate(move.from)} <ArrowRight size={14} aria-label="para" /> <b>{formatDueDate(move.to)}</b></span>
                  </li>
                ))}
              </ul>
            ) : <p>O calendário já está na ordem certa. Nada a mudar.</p>}
            {previa.weeks.some((semana) => semana.missing.length) ? (
              <div className="tk-weeks">
                <strong>Semanas abaixo do combinado</strong>
                <ul>
                  {previa.weeks.filter((semana) => semana.missing.length).map((semana) => (
                    <li key={semana.weekStart}>
                      Semana de {formatDueDate(semana.weekStart)}: falta{" "}
                      {semana.missing.map((falta) => `${falta.quantidade} ${NOMES[falta.family]}`).join(", ")}
                    </li>
                  ))}
                </ul>
                <small>Reorganizar não cria conteúdo novo, só troca as datas.</small>
              </div>
            ) : null}
            {error ? <p role="alert">{error}</p> : null}
            <footer>
              <button type="button" className="pc-manage" onClick={() => fechar()}>Cancelar</button>
              <button type="button" className="os-new" onClick={aplicar} disabled={isApplying || !previa.moves.length}>
                {isApplying ? "Aplicando…" : `Aplicar ${previa.moves.length} ${previa.moves.length === 1 ? "mudança" : "mudanças"}`}
              </button>
            </footer>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
