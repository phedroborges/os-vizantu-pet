"use client";

import {
  CalendarDays,
  Plus,
  ChevronLeft,
  ChevronRight,
  Link2,
  Lock,
  MessageSquare,
  Paperclip,
  PackageCheck,
  Settings2,
  Video,
} from "lucide-react";
import { useMemo, useRef, useLayoutEffect, useState } from "react";
import { ChoiceList, MenuTitle } from "./task-options";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";
import { Avatar } from "@/components/avatar";
import { formatMeta } from "@/components/tag-icon";
import { TaskPlay } from "@/components/task-play";
import { timerState, type TimerAction } from "@/lib/task-timer";
import { Button, Check, Count, IconButton } from "@/components/vz";
import { isOverdue, currentMonthKey, monthKeyFromDate, monthLabel, moveMonth, todayIso } from "@/lib/dates";
import { moves } from "@/lib/motion";
import type { CalendarCardField } from "@/lib/preferences";
import type { ApprovalStep, StepTone } from "@/lib/client-steps";
import { isUserComment } from "@/lib/task-activity";
import { TASK_STATUSES } from "@/lib/types";
import type { Member, Project, Tag, Task } from "@/lib/types";

const CARD_FIELDS: { key: CalendarCardField; label: string }[] = [
  { key: "formato", label: "Tipo de peça" },
  { key: "etapa", label: "Etapa" },
  { key: "responsavel", label: "Responsável" },
  { key: "canal", label: "Canal" },
  { key: "link", label: "Link do material" },
  { key: "comentarios", label: "Comentários e anexos" },
];
/** Datas do pacote que não são publicação: aparecem no dia, mas não abrem nada. */
export type CalendarMark = { date: string; label: string; kind: "Captação" | "Entrega" | "Marco do plano" };
const MARK_ICONS = { Captação: Video, Entrega: PackageCheck, "Marco do plano": CalendarDays };
/** O que o calendário precisa saber de cada item. */
export type CalendarTask = Pick<
  Task,
  "id" | "name" | "projectId" | "status" | "dueDate" | "formatTagIds" | "channelTagIds" | "comments" | "images"
> &
  Partial<Pick<Task, "statusHistory" | "assigneeId" | "seasonal" | "driveLink" | "commentCount" | "imageCount">>;
const STAGE_TONES: Record<StepTone, string> = {
  done: "green",
  client: "client",
  adjust: "amber",
  ready: "violet",
  missing: "red",
  locked: "outline",
  working: "outline",
};
const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** O botão Hoje leva a página até o dia. O calendário não tem rolagem própria. */
export function showToday(panel: HTMLElement | null) {
  if (!panel) return;
  const today = panel.querySelector<HTMLElement>(".vz-cal__day--today:not(.vz-cal__day--out)");
  const busy = [...panel.querySelectorAll<HTMLElement>(".vz-cal__day--has-tasks")];
  // No celular o dia vazio não aparece: vale o próximo que tem algo.
  const hidden = today && getComputedStyle(today).display === "none";
  const next = hidden ? busy.find((day) => today.compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING) : undefined;
  const focus = hidden ? next ?? busy.at(-1) : today ?? busy[0];
  focus?.scrollIntoView?.({ block: "center", behavior: moves() ? "smooth" : "auto" });
}

export function calendarDates(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(year, monthNumber - 1, 1, 12);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const last = new Date(year, monthNumber, 0, 12);
  const end = new Date(last);
  end.setDate(last.getDate() + ((7 - last.getDay()) % 7));
  const result: { iso: string; day: number; outside: boolean }[] = [];
  for (const date = new Date(start); date <= end || result.length < 35; date.setDate(date.getDate() + 1)) {
    result.push({
      iso: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
      day: date.getDate(),
      outside: date.getMonth() !== monthNumber - 1,
    });
  }
  return result;
}

export function PlanCalendar<T extends CalendarTask>({
  preferredMonth,
  projects,
  showUndated = false,
  onNew,
  tasks,
  formatTags,
  channelTags = [],
  members = [],
  canEdit,
  cardFields,
  onCardFieldsChange,
  noun = ["tarefa", "tarefas"],
  marks = [],
  stage,
  onMove,
  onOpen,
  onTimer,
}: {
  preferredMonth?: string;
  onNew?: (date: string) => void;
  projects?: Project[];
  showUndated?: boolean;
  tasks: T[];
  formatTags: Tag[];
  channelTags?: Tag[];
  members?: Member[];
  canEdit: boolean;
  cardFields?: CalendarCardField[];
  onCardFieldsChange?: (fields: CalendarCardField[]) => void;
  onMove: (taskId: string, dueDate: string) => void;
  onOpen: (task: T) => void;
  /** Play, pausa e volta direto no cartão. Sem isto (portal do cliente), não há play. */
  onTimer?: (taskId: string, action: TimerAction) => void;
  noun?: [string, string];
  marks?: CalendarMark[];
  /** No portal, a etapa vem com as palavras do cliente, no lugar do status da equipe. */
  stage?: (task: T) => ApprovalStep;
}) {
  const initialMonth = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks)
      if (task.dueDate) {
        const key = monthKeyFromDate(task.dueDate);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || currentMonthKey();
  }, [tasks]);
  const [dayOpen, setDayOpen] = useState("");
  const [configure, setConfigure] = useState(false);
  const projectMap = useMemo(() => new Map(projects?.map((p) => [p.id, p])), [projects]);
  const [month, setMonth] = useState(
    preferredMonth ||
      (projects && tasks.some((t) => t.dueDate?.startsWith(currentMonthKey())) ? currentMonthKey() : initialMonth),
  );
  const calendarRef = useRef<HTMLDivElement>(null);
  const [todayClick, goToday] = useState(0);
  // Tarefas, Planos e o portal do cliente: mesma grade, mesmos cartões.
  const isTaskView = !!projects || !!stage;
  // Quem é arrastado do menu do dia some com ele: o menu só fecha quando solta.
  function endDrag() {
    setDragId(null);
    setDropDate(null);
    setDayOpen("");
  }
  useLayoutEffect(() => {
    if (todayClick) showToday(calendarRef.current);
  }, [todayClick]);
  const [localFields, setLocalFields] = useState<CalendarCardField[]>(["formato", "etapa", "responsavel", "link"]);
  const fields = cardFields ?? localFields;
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropDate, setDropDate] = useState<string | null>(null);
  const formatById = useMemo(() => new Map(formatTags.map((tag) => [tag.id, tag.label])), [formatTags]);
  const channelById = useMemo(() => new Map(channelTags.map((tag) => [tag.id, tag.label])), [channelTags]);
  const memberById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const byDay = useMemo(() => {
    const map = new Map<string, T[]>();
    for (const task of tasks) if (task.dueDate) map.set(task.dueDate, [...(map.get(task.dueDate) || []), task]);
    return map;
  }, [tasks]);
  const marksByDay = useMemo(() => {
    const map = new Map<string, { kinds: CalendarMark["kind"][]; labels: string[] }>();
    for (const mark of marks) {
      const entry = map.get(mark.date) || { kinds: [], labels: [] };
      if (!entry.kinds.includes(mark.kind)) entry.kinds.push(mark.kind);
      if (!entry.labels.includes(mark.label)) entry.labels.push(mark.label);
      map.set(mark.date, entry);
    }
    return map;
  }, [marks]);
  const monthTasks = tasks.filter((task) => task.dueDate?.startsWith(month));
  const undatedTasks = tasks.filter((task) => !task.dueDate);
  const show = (field: CalendarCardField) => fields.includes(field);
  const toggle = (field: CalendarCardField) => {
    const next = fields.includes(field) ? fields.filter((item) => item !== field) : [...fields, field];
    if (onCardFieldsChange) onCardFieldsChange(next);
    else setLocalFields(next);
  };

  function playOf(task: T) {
    if (!onTimer || !task.statusHistory) return null;
    const timed = { name: task.name, status: task.status, statusHistory: task.statusHistory };
    return { state: timerState(timed) ?? undefined, button: <TaskPlay task={timed} onAction={(action) => onTimer(task.id, action)} /> };
  }

  const unscheduled =
    undatedTasks.length && (!projects || showUndated) ? (
      <div className="vz-cal__unscheduled">
        <div>
          <strong>{stage ? "Sem data de publicação" : "Sem data de entrega"}</strong>
          <span>
            {canEdit
              ? "Arraste para um dia ou abra a tarefa para definir o prazo."
              : `Abra ${noun[0] === "tarefa" ? "uma tarefa" : "um conteúdo"} para ver os detalhes.`}
          </span>
        </div>
        <div>
          {undatedTasks.map((task) => (
            <button
              type="button"
              key={task.id}
              draggable={canEdit && !task.seasonal}
              onDragStart={() => setDragId(task.id)}
              onDragEnd={() => {
                setDragId(null);
                setDropDate(null);
              }}
              onClick={() => onOpen(task)}
            >
              {projects && (
                <Avatar
                  name={projectMap.get(task.projectId)?.name ?? "?"}
                  imageUrl={projectMap.get(task.projectId)?.avatarUrl}
                  size={22}
                />
              )}
              <span>{task.name}</span>
              {task.seasonal ? <Lock size={11} /> : null}
            </button>
          ))}
        </div>
      </div>
    ) : null;
  return (
    <section className="vz-cal task-calendar" aria-label={`Calendário de ${monthLabel(month)}`}>
      <div className="vz-cal__head">
        <div className="calendar-month-title">
          <strong className="vz-cal__month">{monthLabel(month)}</strong>
          <Count>
            {monthTasks.length}{" "}
            {monthTasks.length === 1 ? noun[0] : noun[1]}
          </Count>
        </div>
        <div className="vz-cal__nav">
          {projects && (
            <Popover open={configure} onOpenChange={setConfigure}>
              <PopoverTrigger render={<Button size="sm" variant="secondary" title="Mostrar no cartão" />}>
                <Settings2 size={14} />
                Cartões
              </PopoverTrigger>
              <PopoverContent className="choice-popup !p-0 !gap-0" align="end">
                <MenuTitle title="Mostrar no cartão" close={() => setConfigure(false)} />
                <ChoiceList
                  title="Campos"
                  search={false}
                  options={CARD_FIELDS.map((f) => ({ id: f.key, label: f.label }))}
                  selected={fields}
                  choose={(id) => toggle(id as CalendarCardField)}
                />
              </PopoverContent>
            </Popover>
          )}
          <IconButton size="sm" aria-label="Mês anterior" onClick={() => setMonth((value) => moveMonth(value, -1))}>
            <ChevronLeft size={14} />
          </IconButton>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setMonth(currentMonthKey());
              goToday((n) => n + 1);
            }}
          >
            Hoje
          </Button>
          <IconButton size="sm" aria-label="Próximo mês" onClick={() => setMonth((value) => moveMonth(value, 1))}>
            <ChevronRight size={14} />
          </IconButton>
        </div>
      </div>
      {!isTaskView && (
        <div className="vz-toolbar calendar-card-config">
          <span className="ds-label">
            <Settings2 size={13} /> Mostrar no cartão
          </span>
          <div className="vz-cal__config">
            {CARD_FIELDS.map((field) => (
              <Check key={field.key} label={field.label} checked={show(field.key)} onChange={() => toggle(field.key)} />
            ))}
          </div>
        </div>
      )}
      {projects && unscheduled}
      {projects && showUndated && !undatedTasks.length && (
        <p className="no-dates">Nenhuma tarefa sem data neste recorte.</p>
      )}
      <div className="calendar-scroll" ref={calendarRef}>
        <div className="vz-cal__weekdays">
          {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        {!monthTasks.length ? (
          <div className="calendar-mobile-empty">
            {stage ? "Nenhuma publicação neste mês." : "Nenhuma tarefa com prazo neste mês."}
          </div>
        ) : null}
        <div className="vz-cal__grid">
          {calendarDates(month).map((cell) => {
            const dayTasks = cell.outside ? [] : byDay.get(cell.iso) || [];
            const mark = cell.outside ? undefined : marksByDay.get(cell.iso);
            // Cabem dois cartões por dia; a data do pacote ocupa um deles.
            const room = isTaskView ? (mark ? 1 : 2) : dayTasks.length;
            const date = new Date(`${cell.iso}T12:00:00`);
            return (
              <div
                className={`vz-cal__day${cell.outside ? " vz-cal__day--out" : ""}${dayTasks.length || mark ? " vz-cal__day--has-tasks" : ""}${cell.iso === todayIso() ? " vz-cal__day--today" : ""}${dropDate === cell.iso ? " vz-cal__day--drop" : ""}`}
                key={cell.iso}
                onDragOver={(event) => {
                  if (canEdit && dragId && !cell.outside) {
                    event.preventDefault();
                    setDropDate(cell.iso);
                  }
                }}
                onDragLeave={() => setDropDate((current) => (current === cell.iso ? null : current))}
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragId && !cell.outside && !dayTasks.some((task) => task.id === dragId)) onMove(dragId, cell.iso);
                  endDrag();
                }}
              >
                <span className="vz-cal__daynum">
                  {cell.day}
                  <small>{WEEKDAY_LABELS[date.getDay()]}</small>
                </span>
                {onNew && !cell.outside && canEdit && (
                  <button
                    type="button"
                    className="task-cal-add"
                    title={`Nova tarefa em ${date.toLocaleDateString("pt-BR")}`}
                    aria-label={`Nova tarefa em ${date.toLocaleDateString("pt-BR")}`}
                    onClick={() => onNew(cell.iso)}
                  >
                    <Plus size={14} />
                  </button>
                )}
                {mark && (
                  <div className="vz-cal-card vz-cal-mark">
                    <span className="vz-cal-card__title">{mark.labels.join(", ")}</span>
                    <div className="calendar-badges">
                      {mark.kinds.map((kind) => {
                        const MarkIcon = MARK_ICONS[kind];
                        return (
                          <span className="vz-minitag vz-minitag--outline" key={kind}>
                            <MarkIcon size={10} />
                            {kind}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
                {dayTasks.slice(0, room).map((task) => {
                  const project = projectMap.get(task.projectId);
                  const late = projects && isOverdue(task.dueDate, task.status);
                  const format = formatMeta(task.formatTagIds.map((id) => formatById.get(id)).find(Boolean));
                  const FormatIcon = format.Icon;
                  const assignee = task.assigneeId ? memberById.get(task.assigneeId) : undefined;
                  const status = TASK_STATUSES.find((item) => item.value === task.status);
                  const step = stage?.(task);
                  const statusTone =
                    task.status === "problema"
                      ? "red"
                      : status?.group === "feita"
                        ? "green"
                        : status?.group === "em_andamento"
                          ? "amber"
                          : "blue";
                  const channel = task.channelTagIds.map((id) => channelById.get(id)).find(Boolean);
                  const play = playOf(task);
                  const card = (
                    <button
                      className={`vz-cal-card vz-cal-card--${format.tone}`}
                      type="button"
                      data-late={late}
                      title={task.name}
                      draggable={canEdit && !task.seasonal}
                      onDragStart={() => setDragId(task.id)}
                      onDragEnd={endDrag}
                      onClick={() => onOpen(task)}
                      key={task.id}
                    >
                      {projects && (
                        <span className="task-cal-project">
                          {project && (
                            <>
                              <Avatar size={18} imageUrl={project.avatarUrl} name={project.name} />
                              <b>{project.name}</b>
                            </>
                          )}
                          {show("responsavel") && assignee && (
                            <span className="calendar-card-avatar">
                              <Avatar name={assignee.name} imageUrl={assignee.avatarUrl} size={19} />
                            </span>
                          )}
                        </span>
                      )}
                      {late && (
                        <span className="calendar-late-mark" title="Em atraso">
                          Em atraso
                        </span>
                      )}
                      {isTaskView && <span className="vz-cal-card__title">{task.name}</span>}
                      <div className={isTaskView ? "calendar-badges" : "plan-badges"}>
                        {show("formato") ? (
                          <div className="vz-cal-card__top">
                            <span className={`vz-minitag vz-minitag--${format.tone}`} title={format.label}>
                              <FormatIcon size={10} />
                              <span className="vz-cal-word">{format.label}</span>
                            </span>
                            {task.seasonal ? <Lock size={10} /> : null}
                          </div>
                        ) : null}
                        {!isTaskView && <span className="vz-cal-card__title">{task.name}</span>}
                        {show("etapa") && (!play || play.state !== "rodando" && play.state !== "pausada") ? (
                          <span className={`vz-minitag vz-minitag--${step ? STAGE_TONES[step.tone] : statusTone}`}>
                            {step?.label || status?.label || task.status}
                          </span>
                        ) : null}
                        <div className="vz-cal-card__foot">
                          {show("canal") && channel ? (
                            <span className="vz-minitag vz-minitag--outline">{channel}</span>
                          ) : null}
                          {show("link") && task.driveLink ? (
                            <span className="vz-minitag vz-minitag--outline" title="Tem link do material">
                              <Link2 size={9} />
                              <span className="vz-cal-word">Link</span>
                            </span>
                          ) : null}
                          {show("comentarios") &&
                          (task.commentCount ?? task.comments.filter(isUserComment).length) > 0 ? (
                            <span className="vz-minitag vz-minitag--outline">
                              <MessageSquare size={9} />
                              {task.commentCount ?? task.comments.filter(isUserComment).length}
                            </span>
                          ) : null}
                          {show("comentarios") && (task.imageCount ?? task.images.length) ? (
                            <span className="vz-minitag vz-minitag--outline">
                              <Paperclip size={9} />
                              {task.imageCount ?? task.images.length}
                            </span>
                          ) : null}
                          {!projects && show("responsavel") && assignee ? (
                            <span className="calendar-card-avatar">
                              <Avatar name={assignee.name} imageUrl={assignee.avatarUrl} size={20} />
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                  return play ? (
                    <div className="vz-cal-item" data-demanda data-timer={play.state} key={task.id}>
                      {card}
                      {play.button}
                    </div>
                  ) : (
                    card
                  );
                })}
                {isTaskView && dayTasks.length > room && (
                  <Popover open={dayOpen === cell.iso} onOpenChange={(open) => setDayOpen(open ? cell.iso : "")}>
                    <PopoverTrigger className="task-cal-more">
                      + {dayTasks.length - room} {dayTasks.length - room === 1 ? noun[0] : noun[1]}
                    </PopoverTrigger>
                    <PopoverContent align="center" data-away={!!dragId} className="choice-popup day-options !p-0 !gap-0">
                      <MenuTitle
                        title={date.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}
                        close={() => setDayOpen("")}
                      />
                      <ChoiceList
                        title={stage ? "Publicação" : "Tarefa"}
                        search={dayTasks.length > 6}
                        options={dayTasks.map((task) => {
                          const project = projectMap.get(task.projectId);
                          return {
                            id: task.id,
                            label: task.name,
                            hint: [project?.name, stage?.(task).label || TASK_STATUSES.find((s) => s.value === task.status)?.label]
                              .filter(Boolean)
                              .join(" · "),
                            icon: project ? <Avatar name={project.name} imageUrl={project.avatarUrl} size={27} /> : undefined,
                            action: playOf(task)?.button,
                            drag: canEdit && !task.seasonal ? {
                              draggable: true,
                              title: "Arraste para mudar o dia",
                              onDragStart: (event) => {
                                event.dataTransfer.effectAllowed = "move";
                                event.dataTransfer.setData("text/plain", task.id);
                                // O navegador fotografa a linha antes de o menu sair da frente.
                                setTimeout(() => setDragId(task.id));
                              },
                              onDragEnd: endDrag,
                            } : undefined,
                          };
                        })}
                        selected={[]}
                        choose={(id) => {
                          const task = dayTasks.find((t) => t.id === id);
                          setDayOpen("");
                          if (task) onOpen(task);
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {!projects && unscheduled}
      <div className="vz-cal__legend">
        <span>
          <i className="vz-dot vz-dot--violet" />
          Reels
        </span>
        <span>
          <i className="vz-dot vz-dot--blue" />
          Carrossel
        </span>
        <span>
          <i className="vz-dot vz-dot--green" />
          Estático
        </span>
        <span>
          <i className="vz-dot vz-dot--pink" />
          Stories
        </span>
        <span>
          <i className="vz-dot vz-dot--amber" />
          Vídeo longo
        </span>
      </div>
    </section>
  );
}
