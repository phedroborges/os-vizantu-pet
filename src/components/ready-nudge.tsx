"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { PlayButton } from "@/components/task-play";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { READY_NUDGE_SNOOZE_HOURS } from "@/lib/ready-nudge";

export type NudgeTask = { id: string; name: string; projectName: string; avatarUrl?: string | null; avatarColor?: string | null; waitingMs: number };

const SNOOZE_KEY = "vz:ready-nudge-snooze";
const REFRESH_MS = 30 * 60_000;
const DAY_MS = 86_400_000;
/** A onda do play termina antes de a tarefa sair da lista. */
const WAVE_MS = 620;

function waiting(ms: number) {
  const days = Math.max(1, Math.floor(ms / DAY_MS));
  return `parada há ${days} ${days === 1 ? "dia" : "dias"}`;
}

// O adiamento é conveniência de quem está vendo: mora no navegador e, se o
// armazenamento falhar, o aviso só volta a aparecer antes.
function readSnoozes(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SNOOZE_KEY) || "{}") as Record<string, number>; } catch { return {}; }
}

function snooze(ids: string[]) {
  try {
    const now = Date.now();
    const kept = Object.fromEntries(Object.entries(readSnoozes()).filter(([, until]) => until > now));
    for (const id of ids) kept[id] = now + READY_NUDGE_SNOOZE_HOURS * 3_600_000;
    localStorage.setItem(SNOOZE_KEY, JSON.stringify(kept));
  } catch { /* sem armazenamento, o aviso volta na próxima página */ }
}

// Renderizado uma vez em AdminShell. Pergunta ao responsável sobre as demandas
// que passaram do limite em "Pronto para criação" sem ninguém dar play: ou o
// trabalho começou e o status ficou para trás, ou a demanda está parada.
// `preview` traz tarefas de exemplo: nada é lido, gravado nem adiado.
export function ReadyNudge({ preview }: { preview?: NudgeTask[] }) {
  const [tasks, setTasks] = useState<NudgeTask[]>(preview ?? []);
  const [starting, setStarting] = useState<string[]>([]);
  const [failed, setFailed] = useState("");
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    const load = () => fetch("/api/tasks/ready-nudge")
      .then((response) => (response.ok ? response.json() : { tasks: [] }))
      .then((data) => {
        if (cancelled || !Array.isArray(data.tasks)) return;
        const snoozes = readSnoozes();
        const now = Date.now();
        setTasks((data.tasks as NudgeTask[]).filter((task) => !(snoozes[task.id] > now)));
      })
      .catch(() => {});
    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [preview]);

  if (!tasks.length) return null;

  const one = tasks.length === 1;
  const leave = (id: string) => setTasks((current) => current.filter((task) => task.id !== id));

  function later() {
    if (!preview) snooze(tasks.map((task) => task.id));
    setTasks([]);
  }

  function finished(id: string) {
    if (!preview) snooze([id]);
    leave(id);
  }

  async function start(id: string) {
    if (starting.includes(id)) return;
    setFailed("");
    setStarting((current) => [...current, id]);
    const save = preview
      ? Promise.resolve(true)
      : fetch(`/api/tasks/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "em_criacao" }) }).then((response) => response.ok, () => false);
    const [saved] = await Promise.all([save, new Promise((done) => setTimeout(done, WAVE_MS))]);
    setStarting((current) => current.filter((item) => item !== id));
    if (!saved) return setFailed("Não deu para começar a tarefa. Tente de novo.");
    leave(id);
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) later(); }}>
      <DialogContent className="os-create pl-dialog tk-nudge !max-w-[580px]" initialFocus={title}>
        <div>
          <DialogTitle ref={title} tabIndex={-1}>{one ? "Essa tarefa já começou?" : "Essas tarefas já começaram?"}</DialogTitle>
          <p>{one ? "Ela está pronta" : "Elas estão prontas"} para criação há mais de um dia. Se já começou, dê o play. Se já terminou, abra a tarefa e mande para aprovação.</p>
        </div>
        <ul>
          {tasks.map((task) => (
            <li key={task.id} data-demanda>
              <Avatar name={task.projectName || "?"} imageUrl={task.avatarUrl} color={task.avatarColor} size={38} />
              <div><strong>{task.name}</strong><small>{task.projectName ? `${task.projectName} · ` : ""}{waiting(task.waitingMs)}</small></div>
              <Link className="pc-manage" href={preview ? `/design-system/os/tarefas?tarefa=${task.id}` : `/tarefas/${task.id}`} aria-label={`Já terminei: ${task.name}`} onClick={() => finished(task.id)}><Check size={15} /> Já terminei</Link>
              <span className="task-play" data-timer="pronta"><PlayButton task={task} state="pronta" onAction={() => void start(task.id)} /></span>
            </li>
          ))}
        </ul>
        {failed ? <p role="alert">{failed}</p> : null}
        <footer>
          <small>Este aviso volta em {READY_NUDGE_SNOOZE_HOURS} horas.</small>
          <button type="button" className="pc-manage" onClick={later}>Lembrar depois</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
