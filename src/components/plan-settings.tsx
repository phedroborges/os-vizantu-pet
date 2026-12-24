"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { monthLabel, monthlyPlanFor, monthlyPlanTitle, trackLabel } from "@/lib/plan-month";
import type { Plan, PlanTrack, Project } from "@/lib/types";
import { useConfirm } from "./confirm-dialog";
import { InlineNotes } from "./project-controls";
import { ProjectSelect } from "./project-choice";
import { Period, TRACKS } from "./planos-view";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

/** Dados do próprio plano: mês e tipo no mensal, nome na campanha. */
export function PlanSettings({
  plan,
  project,
  plans,
  current,
  empty,
  preview,
  close,
}: {
  plan: Plan;
  project: Project;
  plans: Plan[];
  current: string;
  /** Sem conteúdos nem pacotes: só assim o plano pode ser excluído. */
  empty: boolean;
  preview: boolean;
  close: () => void;
}) {
  const monthly = !!plan.periodMonth;
  const [period, setPeriod] = useState(plan.periodMonth || current);
  const [track, setTrack] = useState<PlanTrack>(plan.track || "organic");
  const [title, setTitle] = useState(plan.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { confirm, ConfirmDialog } = useConfirm();
  const base = preview ? "/design-system/os/planos" : "/planos";
  const taken =
    monthly && monthlyPlanFor(plans, { projectId: plan.projectId, periodMonth: period, track, exceptId: plan.id });
  const changed = monthly
    ? period !== plan.periodMonth || track !== (plan.track || "organic")
    : title.trim() !== plan.title;
  // O orgânico do mês nasce sozinho: excluir só faria ele voltar.
  const removable = empty && (!monthly || plan.track === "paid");

  async function send(method: "PATCH" | "DELETE", body?: Partial<Plan>) {
    setBusy(true);
    setError("");
    try {
      if (preview) {
        window.dispatchEvent(
          new CustomEvent("os-demo-plan-change", { detail: { id: plan.id, plan: body && { ...plan, ...body } } }),
        );
      } else {
        const response = await fetch("/api/plans/" + plan.id + (method === "DELETE" ? "?vazio=1" : ""), {
          method,
          headers: { "Content-Type": "application/json" },
          body: body && JSON.stringify(body),
        });
        if (!response.ok) throw Error((await response.json()).error || "Não foi possível salvar o plano.");
      }
      location.assign(method === "DELETE" ? base : base + "/" + plan.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar. Tente novamente.");
      setBusy(false);
    }
  }
  async function remove() {
    if (
      await confirm({
        title: "Excluir plano",
        message: "O plano está vazio. Nenhum conteúdo será perdido.",
        danger: true,
        confirmLabel: "Excluir",
      })
    )
      await send("DELETE");
  }
  return (
    <>
      <Dialog open onOpenChange={(v) => !v && !busy && close()}>
        <DialogContent className="os-create pl-dialog !max-w-[500px]">
          <DialogTitle>Editar plano</DialogTitle>
          {monthly ? (
            <>
              <div className="pl-fields">
                <div>
                  Tipo
                  <ProjectSelect
                    label="Tipo de plano"
                    value={track}
                    change={(v) => setTrack(v as PlanTrack)}
                    options={TRACKS}
                  />
                </div>
              </div>
              <Period value={period} change={setPeriod} plans={plans} current={current} creating />
              <p>
                {taken
                  ? `${project.name} já tem o plano ${trackLabel(track).toLowerCase()} de ${monthLabel(period)}.`
                  : "Os conteúdos e as datas continuam como estão."}
              </p>
            </>
          ) : (
            <InlineNotes
              aria-label="Nome da campanha"
              placeholder="Nome da campanha"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
          {error && <p role="alert">{error}</p>}
          <footer>
            {removable ? (
              <button className="pl-text pl-danger" disabled={busy} onClick={remove}>
                <Trash2 size={14} />
                Excluir plano
              </button>
            ) : (
              <button className="pc-manage" disabled={busy} onClick={close}>
                Cancelar
              </button>
            )}
            <button
              className="os-new"
              disabled={busy || !changed || !!taken || (!monthly && !title.trim())}
              onClick={() =>
                send(
                  "PATCH",
                  monthly
                    ? { periodMonth: period, track, title: monthlyPlanTitle(project.name, period, track) }
                    : { title: title.trim() },
                )
              }
            >
              {busy ? "Salvando…" : "Salvar"}
            </button>
          </footer>
        </DialogContent>
      </Dialog>
      {ConfirmDialog}
    </>
  );
}
