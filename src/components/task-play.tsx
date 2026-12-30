"use client";

import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { playEffect, setSoundOn, soundOn } from "@/lib/play-effect";
import { clock, creationTime, shortClock, timerState, type TimerAction, type TimerState } from "@/lib/task-timer";
import type { Task } from "@/lib/types";
import { useNow } from "@/lib/use-now";

type TimedTask = Pick<Task, "name" | "status" | "statusHistory">;

const NEXT: Record<TimerState, { action: TimerAction; label: string }> = {
  pronta: { action: "comecar", label: "Dar o play" },
  rodando: { action: "pausar", label: "Pausar" },
  pausada: { action: "retomar", label: "Continuar" },
};

export function PlayButton({ task, state, onAction }: { task: Pick<Task, "name">; state: TimerState; onAction: (action: TimerAction) => void }) {
  const { action, label } = NEXT[state];
  return (
    <button
      type="button"
      className="play-button"
      title={label}
      aria-label={`${label}: ${task.name}`}
      onClick={(event) => {
        // Na lista e no calendário, a demanda em volta também abre com clique.
        event.stopPropagation();
        playEffect(action, event.currentTarget);
        onAction(action);
      }}
    >
      <Play fill="currentColor" strokeWidth={0} />
      <Pause fill="currentColor" strokeWidth={0} />
    </button>
  );
}

/** O play da lista, do calendário e do quadro. Depois de começar, vira o timer. */
export function TaskPlay({ task, onAction }: { task: TimedTask; onAction: (action: TimerAction) => void }) {
  const state = timerState(task);
  if (!state) return null;
  return (
    <>
      <span className="task-play" data-timer={state}>
        <PlayButton task={task} state={state} onAction={onAction} />
        {state !== "pronta" && <Worked task={task} />}
      </span>
      {state === "rodando" && <RunningBorder />}
    </>
  );
}

/** A luz que corre em volta da demanda enquanto o tempo conta. Ocupa a demanda
 *  inteira ([data-demanda]); cada traço é um pedaço do rastro, com a mesma ponta. */
function RunningBorder() {
  return (
    <svg className="play-border" aria-hidden="true">
      <rect />
      {[30, 25, 20, 15, 10, 6, 3].map((trail) => (
        <rect key={trail} pathLength={100} style={{ "--part": trail } as React.CSSProperties} />
      ))}
    </svg>
  );
}

function Worked({ task }: { task: TimedTask }) {
  const now = useNow();
  const { worked, total } = creationTime(task.statusHistory, now);
  return (
    <time title={now ? `${clock(worked)} de criação · ${clock(total)} contando as pausas` : undefined}>
      {now ? shortClock(worked) : "--:--"}
    </time>
  );
}

/** A faixa no topo da demanda aberta: o play grande e os dois tempos. */
export function TaskPlayBand({ task, canEdit, onAction }: { task: TimedTask; canEdit: boolean; onAction: (action: TimerAction) => void }) {
  const state = timerState(task);
  if (!state || (state === "pronta" && !canEdit)) return null;
  return (
    <section className="play-band" data-demanda data-timer={state} aria-label="Tempo de criação">
      {canEdit && <PlayButton task={task} state={state} onAction={onAction} />}
      <div className="play-band__text" key={state}>
        <strong>{state === "pronta" ? "Dar o play" : state === "rodando" ? "Em criação" : "Pausada"}</strong>
        <span>
          {state === "pronta"
            ? "O tempo começa a contar na hora."
            : state === "rodando"
              ? "O tempo está contando."
              : "Dê o play para continuar de onde parou."}
        </span>
      </div>
      {state !== "pronta" && <BandTimes task={task} />}
      <SoundToggle />
    </section>
  );
}

function BandTimes({ task }: { task: TimedTask }) {
  const now = useNow();
  const { worked, total } = creationTime(task.statusHistory, now);
  return (
    <dl>
      <div>
        <dt>Criando</dt>
        <dd>{now ? clock(worked) : "--:--"}</dd>
      </div>
      <div>
        <dt>Total com pausas</dt>
        <dd>{now ? clock(total) : "--:--"}</dd>
      </div>
    </dl>
  );
}

const noStore = () => () => undefined;
function SoundToggle() {
  const saved = useSyncExternalStore(noStore, soundOn, () => true);
  const [chosen, setChosen] = useState<boolean>();
  const on = chosen ?? saved;
  const label = on ? "Desligar o som do play" : "Ligar o som do play";
  return (
    <button type="button" className="play-sound" title={label} aria-label={label} onClick={() => { setSoundOn(!on); setChosen(!on); }}>
      {on ? <Volume2 size={17} /> : <VolumeX size={17} />}
    </button>
  );
}
