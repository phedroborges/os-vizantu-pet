"use client";

import { useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ArrowRightLeft, Clock3, UserRound } from "lucide-react";
import { CLOSED_TASK_STATUSES, TASK_STATUSES, type Member, type Project, type Tag, type Task, type TaskStatus } from "@/lib/types";
import { formatTaskDate, type DateFormatKey } from "@/lib/date-format";
import { overdueDays } from "@/lib/dates";
import { producedByClient } from "@/lib/assignee-inheritance";
import { Avatar } from "./avatar";
import { StatusTag } from "./status-tag";
import { StatusChoice } from "./task-options";
import { TaskPlay } from "./task-play";
import { timerState, type TimerAction } from "@/lib/task-timer";

export function TaskBoard({
  tasks,
  projects,
  members,
  colors,
  formats,
  channels,
  canEdit,
  dateFormat,
  onMove,
  onOpen,
  onTimer,
  onShowClosed,
}: {
  tasks: Task[];
  projects: Map<string, Project>;
  members: Map<string, Member>;
  formats: Map<string, Tag>;
  channels: Map<string, Tag>;
  colors: Map<TaskStatus, string>;
  canEdit: boolean;
  dateFormat: DateFormatKey;
  onMove: (id: string, status: TaskStatus) => Promise<void>;
  onOpen: (task: Task) => void;
  onTimer: (id: string, action: TimerAction) => void;
  /** Só vem quando Problema e Finalizado estão escondidos nesta tela. */
  onShowClosed?: () => void;
}) {
  const names = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Task | null>(null);
  const [target, setTarget] = useState<TaskStatus>();
  const [moving, setMoving] = useState<string>();
  const lanes = TASK_STATUSES.map((status) => ({
    ...status,
    items: tasks.filter((t) => t.status === status.value),
  }));
  function scroll(direction: number) {
    const el = rail.current;
    el?.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: "smooth" });
  }
  async function move(task: Task, status: TaskStatus) {
    setTarget(undefined);
    setDrag(null);
    if (!canEdit || task.status === status || moving) return;
    setMoving(task.id);
    try {
      await onMove(task.id, status);
    } finally {
      setMoving(undefined);
    }
  }
  return (
    <section className="task-board" aria-label="Quadro por status">
      <div className="board-top">
        <header>
          <strong>Por status</strong>
          <button type="button" aria-label="Etapas anteriores" onClick={() => scroll(-1)}>
            <ChevronLeft size={17} />
          </button>
          <button type="button" aria-label="Próximas etapas" onClick={() => scroll(1)}>
            <ChevronRight size={17} />
          </button>
        </header>
        <div className="board-names" ref={names}>
          {lanes.map((lane) => (
            <div key={lane.value} data-empty={!lane.items.length}>
              <StatusTag status={lane.value} colorByStatus={colors} />
              <b>{lane.items.length}</b>
            </div>
          ))}
        </div>
      </div>
      {!tasks.length && <p>Nenhuma tarefa encontrada. Confira a busca e os filtros ativos.</p>}
      <div
        className="board-rail"
        ref={rail}
        tabIndex={0}
        // Os nomes das etapas ficam presos no topo da página e andam junto com as colunas.
        onScroll={(event) => {
          if (names.current) names.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
        onDragOver={(event) => {
          if (!drag) return;
          const el = event.currentTarget;
          const { left, right } = el.getBoundingClientRect();
          if (event.clientX > right - 55) el.scrollLeft += 18;
          if (event.clientX < left + 55) el.scrollLeft -= 18;
        }}
      >
        {lanes.map((lane) => (
          <section
            key={lane.value}
            className="task-lane"
            aria-label={lane.label}
            data-empty={!lane.items.length}
            data-drop={lane.value === target}
            onDragOver={(event) => {
              if (drag && canEdit && lane.value !== drag.status) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setTarget(lane.value);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTarget(undefined);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (drag) void move(drag, lane.value);
            }}
          >
            {!lane.items.length &&
              (onShowClosed && CLOSED_TASK_STATUSES.includes(lane.value) ? (
                <button type="button" className="board-closed" onClick={onShowClosed}>
                  Mostrar encerradas
                </button>
              ) : (
                <small>Sem tarefas</small>
              ))}
            {lane.items.map((task) => {
              const project = projects.get(task.projectId),
                owner = members.get(task.assigneeId ?? "") ?? (producedByClient(task) ? project : undefined);
              const late = overdueDays(task.dueDate, task.status);
              const tags = [
                ...task.formatTagIds.map((id) => formats.get(id)),
                ...task.channelTagIds.map((id) => channels.get(id)),
              ];
              return (
                <article
                  key={task.id}
                  className="board-item"
                  data-demanda
                  data-timer={timerState(task) ?? undefined}
                  draggable={canEdit && !moving}
                  data-moving={drag?.id === task.id || moving === task.id}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", task.id);
                    e.dataTransfer.effectAllowed = "move";
                    setDrag(task);
                  }}
                  onDragEnd={() => {
                    setDrag(null);
                    setTarget(undefined);
                  }}
                >
                  <button className="board-open" type="button" onClick={() => onOpen(task)}>
                    <span className="board-client">
                      <Avatar
                        name={project?.name ?? "?"}
                        imageUrl={project?.avatarUrl}
                        color={project?.avatarColor}
                        size={23}
                      />
                      {project?.name ?? "Sem projeto"}
                    </span>
                    <strong>{task.name}</strong>
                    {!!tags.length && (
                      <span className="board-tags">
                        {tags.map((tag) => tag && <span key={tag.id}>{tag.label}</span>)}
                      </span>
                    )}
                    <span className="board-info" data-late={!!late}>
                      {late ? (
                        <>
                          <Clock3 size={13} />
                          Atrasada há {late} {late === 1 ? "dia" : "dias"}
                        </>
                      ) : (
                        <>
                          <CalendarDays size={13} />
                          {formatTaskDate(task.dueDate, dateFormat)}
                        </>
                      )}
                      {owner ? (
                        <Avatar name={owner.name} imageUrl={owner.avatarUrl} size={24} />
                      ) : (
                        <UserRound size={16} />
                      )}
                    </span>
                  </button>
                  {canEdit && <TaskPlay task={task} onAction={(action) => onTimer(task.id, action)} />}
                  {canEdit && (
                    <StatusChoice
                      buttonClass="board-move"
                      value={task.status}
                      colors={colors}
                      choose={(status) => void move(task, status)}
                    >
                      <ArrowRightLeft size={14} />
                      <span className="sr-only">Mover {task.name}</span>
                    </StatusChoice>
                  )}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </section>
  );
}
