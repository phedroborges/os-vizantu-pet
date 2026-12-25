"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { TaskModal } from "./task-modal";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { VzLoading } from "./vz/loading";
import { responseError } from "@/lib/request-error";
import type { Task } from "@/lib/types";
import { useTaskPanel } from "@/lib/use-task-panel";

type Props = ComponentProps<typeof TaskModal>;

/** A janela da tarefa: tela grande ou barra lateral, do jeito que a pessoa escolheu.
 * Na lateral a lista continua viva, e clicar em outra tarefa só troca o conteúdo. */
export function TaskDetailLoader(props: Props) {
  const { side } = useTaskPanel(!props.task?.id || props.preview);
  return (
    <Dialog open modal={!side} disablePointerDismissal={side} onOpenChange={(open) => { if (!open) props.onClose(); }}>
      <DialogContent className="os-task-detail flex flex-col gap-0 overflow-hidden p-0" overlay={!side} data-side={side || undefined}>
        <Detail key={props.task?.id} {...props} />
      </DialogContent>
    </Dialog>
  );
}

// Nunca deixa uma linha resumida entrar no formulário: salvar arrays/descrição
// vazios por acidente apagaria o conteúdo que a lista não precisou baixar.
function Detail(props: Props) {
  const id = props.task?.id;
  const preview = props.task?.preview;
  const fixedId = props.fixedProject?.id;
  const [loaded, setLoaded] = useState<Task | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id || !preview) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/tasks/${id}?detail=1`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]), cache: "no-store" });
        if (!response.ok) throw new Error(await responseError(response, "abrir a tarefa"));
        const data = await response.json();
        if (!data.task || data.task.id !== id || data.task.preview) throw new Error("O servidor não retornou a tarefa completa.");
        if (fixedId && data.task.projectId !== fixedId) throw new Error("A tarefa mudou de projeto. Atualize a lista.");
        if (!controller.signal.aborted) setLoaded(data.task);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error && error.name !== "TimeoutError" ? error.message : "A tarefa demorou para responder. Tente novamente.");
      }
    }
    void load();
    return () => controller.abort();
  }, [id, preview, attempt, fixedId]);
  if (!preview) return <TaskModal {...props} />;
  if (loaded?.id === id) return <TaskModal {...props} task={loaded} />;
  return <div className="os-create task-opening">
    <DialogTitle>{props.task?.name || "Tarefa"}</DialogTitle>
    {error ? <>
      <p role="alert">{error}</p>
      <footer>
        <button type="button" className="pc-manage" onClick={props.onClose}>Fechar</button>
        <button type="button" className="os-new" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Tentar novamente</button>
      </footer>
    </> : <VzLoading label="Abrindo a tarefa…" />}
  </div>;
}
