"use client";

import { Tally } from "@/components/tally";
import dynamic from "next/dynamic";
import {
  ArrowUpRight,
  CheckSquare,
  Plus,
  CalendarDays,
  List,
  Columns3,
  Clock3,
  CalendarOff,
  Send,
  CalendarCheck2,
  Megaphone,
} from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { isOverdue, overdueDays, todayIso } from "@/lib/dates";
import { responseError } from "@/lib/request-error";
import { approvalBlock, findTaskGaps } from "@/lib/task-readiness";
import { OVERDUE_STATUSES, CLOSED_TASK_STATUSES, TASK_COLUMNS, TASK_LIST_KINDS } from "@/lib/types";
import type { Member, Project, StatusColor, Tag, Task, TaskColumnKey, TaskListKind, TaskStatus } from "@/lib/types";
import { useVisibleTags } from "@/lib/tag-catalog";
import { TagGlyph } from "@/components/tag-icon";
import { TagPickerPopover } from "@/components/tag-picker";
import { CLIENT_ASSIGNEE, producedByClient } from "@/lib/assignee-inheritance";
import { MemberChoice, StatusChoice, foldText } from "./task-options";
import { TaskBoard } from "./task-board";
import { BulkBar } from "./bulk-bar";
import { useConfirm } from "./confirm-dialog";
import { batchMessage, countTasks, runBatch } from "@/lib/run-batch";
import { usePreferences } from "@/lib/use-preferences";
import { useTaskPanel } from "@/lib/use-task-panel";
import { useScreenRefresh } from "@/lib/use-live-refresh";
import { mergeFreshTasks } from "@/lib/merge-fresh-tasks";
import { migrateLocalPreferences } from "@/lib/migrate-local-preferences";
import { AD_FILTER, NO_FORMAT_FILTER, toggleColumn as toggleColumnKey, type MemberPreferences } from "@/lib/preferences";
import type { DateFormatKey } from "@/lib/date-format";
import { StatusTag } from "@/components/status-tag";
import { TaskPlay } from "@/components/task-play";
import { actionPayload, afterAction, timerState, transitionStatusHistory, type TimerAction } from "@/lib/task-timer";
import { DueDateValue } from "@/components/due-date-value";
import { Avatar, AvatarName } from "@/components/avatar";
import { celebrateFrom } from "@/lib/celebrate";
import { TaskToolbar } from "@/components/task-toolbar";
import { useArrastoDeColuna } from "@/components/vz/use-resize";
import { Button, Card, EmptyState } from "@/components/vz";
import { TaskDatePicker } from "./task-options";
import { PlanCalendar } from "@/components/plan-calendar";

const TaskModal = dynamic(() => import("@/components/task-detail-loader").then((module) => module.TaskDetailLoader));
const QuickTaskModal = dynamic(() => import("@/components/quick-task-modal").then((module) => module.QuickTaskModal));

const LIST_LABELS: Record<TaskListKind, string> = Object.fromEntries(
  TASK_LIST_KINDS.map((kind) => [kind.value, kind.label]),
) as Record<TaskListKind, string>;
function InlineStatusCell({
  task,
  colorByStatus,
  onChange,
  onTimer,
}: {
  task: Task;
  colorByStatus: Map<TaskStatus, string>;
  onChange: (status: TaskStatus, origin?: HTMLElement | null) => void;
  onTimer: (action: TimerAction) => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <span className="status-cell">
      <StatusChoice
        buttonClass="cell-trigger status-trigger"
        value={task.status}
        colors={colorByStatus}
        buttonRef={triggerRef}
        choose={(value) => onChange(value, triggerRef.current)}
      />
      <TaskPlay task={task} onAction={onTimer} />
    </span>
  );
}

function InlineDueDateCell({
  task,
  locked,
  dateFormat,
  onChange,
  onLockedClick,
}: {
  task: Task;
  locked: boolean;
  dateFormat: DateFormatKey;
  onChange: (value: string) => void;
  onLockedClick: () => void;
}) {
  const label = <DueDateValue dueDate={task.dueDate} status={task.status} dateFormat={dateFormat} />;
  return locked ? (
    <button
      type="button"
      title="Abrir a tarefa para revisar o prazo vencido"
      className="cell-trigger locked"
      onClick={onLockedClick}
    >
      {label}
    </button>
  ) : (
    <TaskDatePicker className="cell-trigger" value={task.dueDate || ""} onChange={onChange}>
      {label}
    </TaskDatePicker>
  );
}

const queues = [
  { key: "all", label: "Todas as tarefas", Icon: List },
  { key: "late", label: "Em atraso", Icon: Clock3 },
  { key: "today", label: "Vencem hoje", Icon: CalendarCheck2 },
  { key: "approval", label: "Em aprovação", Icon: Send },
  { key: "undated", label: "Sem data", Icon: CalendarOff },
] as const;
type Queue = (typeof queues)[number]["key"];
function inQueue(task: Task, queue: Queue, today: string) {
  switch (queue) {
    case "undated":
      return !task.dueDate;
    case "late":
      return overdueDays(task.dueDate, task.status, today) > 0;
    case "today":
      return task.dueDate === today && OVERDUE_STATUSES.includes(task.status);
    case "approval":
      return task.status === "para_aprovacao" || task.status === "aprovacao_copy";
    case "all":
      return true;
  }
}
const order = ["dueDate", "status", "assignee", "formatTags", "channelTags", "lists", "driveLink"];
const columns = [...TASK_COLUMNS].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));

// Largura de partida de cada coluna. Só entra em jogo enquanto a pessoa não
// arrastou nada — a partir daí vale o que ela escolheu.
const LARGURA_PADRAO: Record<string, number> = {
  name: 285,
  formatTags: 116,
  channelTags: 105,
  categoryTags: 140,
  assignee: 165,
  dueDate: 124,
  status: 220,
  lists: 150,
  driveLink: 150,
};

// Duplo clique na divisória devolve a largura padrão daquela coluna — o mesmo
// gesto de planilha, que é onde as pessoas aprenderam isto.
function semColuna(larguras: Record<string, number>, chave: string): Record<string, number> {
  const copia = { ...larguras };
  delete copia[chave];
  return copia;
}

export function TarefasView({
  initialTasks,
  initialProjects,
  guestProjects,
  initialMembers,
  initialFormatTags,
  initialChannelTags,
  categoryTags: initialCategoryTags = [],
  initialStatusColors,
  initialPreferences,
  hasSavedPreferences = false,
  canEdit = true,
  canDelete = true,
  canEditStatusColors = false,
  currentUserId,
  initialTaskId,
  preview = false,
  fixedProject,
  planScope,
  onPreviewTasks,
}: {
  initialTasks: Task[];
  initialProjects: Project[];
  /** Clientes de outra equipe em que a pessoa tem tarefa: aparecem na fila, mas ela não cria nem move nada para lá. */
  guestProjects?: Project[];
  initialMembers: Member[];
  initialFormatTags: Tag[];
  initialChannelTags: Tag[];
  categoryTags?: Tag[];
  initialStatusColors: StatusColor[];
  initialPreferences: MemberPreferences;
  hasSavedPreferences?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canEditStatusColors?: boolean;
  currentUserId: string;
  initialTaskId?: string;
  preview?: boolean;
  fixedProject?: Project;
  planScope?: {
    plan: import("@/lib/types").Plan;
    packages: import("@/lib/types").PlanCaptacao[];
    canCreate: boolean;
    setTasks: React.Dispatch<React.SetStateAction<Task[]>>;
  };
  onPreviewTasks?: (tasks: Task[]) => void;
}) {
  const Container = fixedProject ? "section" : "main";
  const projectQuery = fixedProject ? "&projectId=" + encodeURIComponent(fixedProject.id) : "";
  const [localTasks, setLocalTasks] = useState(() =>
    fixedProject ? initialTasks.filter((t) => t.projectId === fixedProject.id) : initialTasks,
  );
  const tasks = planScope ? initialTasks : localTasks;
  const setTasks = planScope?.setTasks ?? setLocalTasks;
  const inPlan = !!planScope;
  useEffect(() => {
    if (preview && tasks !== initialTasks) onPreviewTasks?.(tasks);
  }, [tasks, initialTasks, preview, onPreviewTasks]);
  const [formatCatalog, setFormatTags] = useState(initialFormatTags);
  const formatTags = useVisibleTags(formatCatalog);
  const [channelCatalog, setChannelTags] = useState(initialChannelTags);
  const channelTags = useVisibleTags(channelCatalog);
  const [categoryTags, setCategoryTags] = useState(initialCategoryTags);
  const [statusColors, setStatusColors] = useState(initialStatusColors);

  const [selectedTask, setSelectedTask] = useState<Task | "new" | null>(
    () => tasks.find((task) => task.id === initialTaskId) ?? null,
  );
  // Atualização em segundo plano: busca a lista e encaixa no que está na tela,
  // sem recarregar nada. A tarefa aberta fica como está, porque o modal é quem
  // manda nela enquanto a pessoa edita.
  const liveRef = useRef({ tasks, selectedTask });
  useEffect(() => {
    liveRef.current = { tasks, selectedTask };
  }, [tasks, selectedTask]);
  const refreshTasks = useCallback(async () => {
    if (preview || inPlan) return;
    const before = liveRef.current.tasks;
    const response = await fetch("/api/tasks?view=list" + projectQuery, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return;
    const fresh: Task[] = (await response.json()).tasks;
    // Algo foi salvo aqui enquanto a resposta vinha: ela pode ser mais velha
    // que a tela. Descarta e deixa pra próxima rodada.
    if (liveRef.current.tasks !== before) return;
    const open = liveRef.current.selectedTask;
    setTasks(mergeFreshTasks(before, fresh, open && open !== "new" ? open.id : undefined));
  }, [preview, projectQuery, inPlan, setTasks]);
  useScreenRefresh(inPlan ? null : refreshTasks);
  const [toast, setToast] = useState("");
  const { side } = useTaskPanel(preview);
  const [createdId, setCreatedId] = useState<string>();
  const dismissTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(dismissTimer.current), []);
  const [newDate, setNewDate] = useState<string>();
  function startNew(date?: string) {
    setNewDate(date);
    setSelectedTask("new");
  }
  const [queue, setQueue] = useState<Queue>("all");
  // Jeito de ver: da pessoa, guardado na conta (ver lib/preferences.ts). As
  // cores dos status NÃO entram aqui — são padrão do time.
  const {
    preferences,
    update: updatePreferences,
    replace: replacePreferences,
  } = usePreferences(initialPreferences, preview || !!fixedProject);

  // Virada de uma vez só: recolhe o que sobrou do localStorage das versões
  // antigas, salva na conta e limpa o navegador. Ver migrate-local-preferences.
  useEffect(() => {
    if (preview || fixedProject) return;
    let active = true;
    void migrateLocalPreferences(hasSavedPreferences).then((migrated) => {
      if (active && migrated) replacePreferences(migrated);
    });
    return () => {
      active = false;
    };
  }, [hasSavedPreferences, replacePreferences, preview, fixedProject]);
  const {
    taskView: view,
    taskColumns: visibleColumns,
    taskColumnWidths,
    dateFormat,
    showFinalized,
    taskFilters,
    calendarCardFields,
  } = preferences;
  const {
    query,
    projectIds: projectFilters,
    assigneeIds: assigneeFilters,
    statuses: statusFilters,
    lists: listFilters,
    formatIds: savedFormats,
  } = taskFilters;
  // Um filtro guardado com um tipo que saiu da lista esconderia tudo sem explicar.
  const formatFilters = useMemo(
    () => savedFormats.filter((id) => id === NO_FORMAT_FILTER || id === AD_FILTER || formatTags.some((tag) => tag.id === id)),
    [savedFormats, formatTags],
  );
  const needsCounts =
    !preview &&
    !inPlan &&
    view === "calendario" &&
    calendarCardFields.includes("comentarios") &&
    tasks.some((task) => task.preview && task.commentCount === undefined);
  useEffect(() => {
    if (!needsCounts) return;
    const controller = new AbortController();
    fetch("/api/tasks?view=counts" + projectQuery, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseError(response, "carregar contagens do calendário"));
        const data = await response.json();
        if (controller.signal.aborted) return;
        const counts = new Map<string, { commentCount: number; imageCount: number }>(
          data.counts.map((item: { id: string; commentCount: number; imageCount: number }) => [item.id, item]),
        );
        setTasks((current) =>
          current.map((task) => (counts.has(task.id) ? { ...task, ...counts.get(task.id) } : task)),
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setToast("Não foi possível carregar as contagens do calendário.");
      });
    return () => controller.abort();
  }, [needsCounts, projectQuery, setTasks]);

  // Largura de coluna: o título da tarefa NUNCA quebra em duas linhas — ele
  // trunca — e quem precisa de mais espaço arrasta a divisória do cabeçalho.
  // A largura fica salva nas preferências da pessoa, não no navegador.
  const [larguraEmCurso, setLarguraEmCurso] = useState<Record<string, number> | null>(null);
  const larguras = larguraEmCurso ?? (taskColumnWidths as Record<string, number>);
  const { arrastando, iniciar: iniciarArrasto } = useArrastoDeColuna({
    larguras,
    onLargura: (chave, largura) =>
      setLarguraEmCurso((atual) => ({ ...(atual ?? (taskColumnWidths as Record<string, number>)), [chave]: largura })),
    onFim: (finais) => {
      setLarguraEmCurso(null);
      updatePreferences({ taskColumnWidths: finais });
    },
  });
  function larguraDe(chave: string) {
    // Ajuste ao painel antes do primeiro arrasto. Respeita larguras salvas.
    const base = LARGURA_PADRAO[chave] ?? 140;
    return larguras[chave] ?? `min(${base}px, ${base / 10}cqw)`;
  }
  const setView = (next: MemberPreferences["taskView"]) => updatePreferences({ taskView: next });
  const setShowFinalized = (next: boolean) => updatePreferences({ showFinalized: next });
  const setDateFormat = (next: MemberPreferences["dateFormat"]) => updatePreferences({ dateFormat: next });
  const setTaskFilters = (patch: Partial<MemberPreferences["taskFilters"]>) =>
    updatePreferences({ taskFilters: { ...taskFilters, ...patch } });
  const toggleColumn = (key: MemberPreferences["taskColumns"][number]) =>
    updatePreferences({ taskColumns: toggleColumnKey(visibleColumns, key) });

  const shownProjects = useMemo(() => (guestProjects?.length ? [...initialProjects, ...guestProjects] : initialProjects), [initialProjects, guestProjects]);
  const projectById = useMemo(
    () => new Map(shownProjects.map((project) => [project.id, project])),
    [shownProjects],
  );
  const memberById = useMemo(() => new Map(initialMembers.map((member) => [member.id, member])), [initialMembers]);
  const formatTagById = useMemo(() => new Map(formatTags.map((tag) => [tag.id, tag])), [formatTags]);
  const channelTagById = useMemo(() => new Map(channelTags.map((tag) => [tag.id, tag])), [channelTags]);
  const activeMembers = useMemo(() => initialMembers.filter((member) => member.active), [initialMembers]);
  const colorByStatus = useMemo(
    () => new Map(statusColors.map((entry) => [entry.status, entry.color])),
    [statusColors],
  );

  const deferredQuery = useDeferredValue(query);
  const filteredTasks = useMemo(() => {
    const normalized = foldText(deferredQuery.trim());
    return tasks.filter((task) => {
      // Finalizadas e descartadas saem da fila, mas continuam acessíveis
      // pelo filtro de status, pelo histórico ou pelo link direto.
      if (CLOSED_TASK_STATUSES.includes(task.status) && !showFinalized && !statusFilters.includes(task.status))
        return false;
      if (projectFilters.length && !projectFilters.includes(task.projectId)) return false;
      if (assigneeFilters.length && (!task.assigneeId || !assigneeFilters.includes(task.assigneeId))) return false;
      if (
        statusFilters.length &&
        !statusFilters.some((status) =>
          status === "atrasada" ? isOverdue(task.dueDate, task.status) : task.status === status,
        )
      )
        return false;
      if (listFilters.length && !task.lists.some((list) => listFilters.includes(list))) return false;
      if (formatFilters.includes(AD_FILTER) && !task.isAd) return false;
      const wanted = formatFilters.filter((id) => id !== AD_FILTER);
      if (
        wanted.length &&
        !wanted.some((id) =>
          id === NO_FORMAT_FILTER ? !task.formatTagIds.length : task.formatTagIds.includes(id),
        )
      )
        return false;
      if (normalized) {
        const assigneeName = task.assigneeId ? memberById.get(task.assigneeId)?.name || "" : "";
        const channelNames = task.channelTagIds.map((id) => channelTagById.get(id)?.label || "").join(" ");
        const formats = task.formatTagIds.map((id) => formatTagById.get(id)?.label).join(" ");
        if (
          !foldText(
            `${task.name} ${channelNames} ${assigneeName} ${projectById.get(task.projectId)?.name ?? ""} ${formats}`,
          ).includes(normalized)
        )
          return false;
      }
      return true;
    });
  }, [
    tasks,
    deferredQuery,
    projectFilters,
    assigneeFilters,
    statusFilters,
    listFilters,
    formatFilters,
    showFinalized,
    memberById,
    channelTagById,
    projectById,
    formatTagById,
  ]);

  const today = todayIso();
  const totals = useMemo(
    () => queues.map(({ key }) => filteredTasks.filter((task) => inQueue(task, key, today)).length),
    [filteredTasks, today],
  );
  const sortedTasks = useMemo(() => {
    // Atrasos primeiro. Depois, prazos operacionais em ordem de entrega.
    function priority(task: Task) {
      if (task.dueDate && OVERDUE_STATUSES.includes(task.status)) return "0" + task.dueDate;
      return CLOSED_TASK_STATUSES.includes(task.status) ? "2" : "1";
    }
    return filteredTasks
      .filter((task) => inQueue(task, queue, today))
      .sort((a, b) => priority(a).localeCompare(priority(b)));
  }, [filteredTasks, queue, today]);

  // Mantém a tarefa aberta na lista mesmo depois de mudar um campo filtrado.
  const visibleTasks = useMemo(() => {
    if (!selectedTask || selectedTask === "new") return sortedTasks;
    if (sortedTasks.some((task) => task.id === selectedTask.id)) return sortedTasks;
    const pinned = tasks.find((task) => task.id === selectedTask.id);
    return pinned ? [pinned, ...sortedTasks] : sortedTasks;
  }, [sortedTasks, selectedTask, tasks]);

  // Todos os resultados continuam filtráveis e no calendário. A tabela monta
  // apenas 50 linhas por página, não milhares de seletores de uma vez.
  const [tablePage, setTablePage] = useState({ key: "", page: 0 });
  const pageKey = JSON.stringify([
    queue,
    deferredQuery,
    projectFilters,
    assigneeFilters,
    statusFilters,
    listFilters,
    formatFilters,
    showFinalized,
  ]);
  const pageCount = Math.max(1, Math.ceil(visibleTasks.length / 50));
  const currentPage = tablePage.key === pageKey ? Math.min(tablePage.page, pageCount - 1) : 0;
  const tableTasks = visibleTasks.slice(currentPage * 50, (currentPage + 1) * 50);

  function showToast(message: string, taskId?: string) {
    setToast(message);
    setCreatedId(taskId);
    window.clearTimeout(dismissTimer.current);
    dismissTimer.current = window.setTimeout(() => setToast(""), taskId || message.length > 60 ? 6500 : 3000);
  }

  // Link direto pra uma tarefa (/tarefas/[id]) que não existe ou que o usuário
  // não tem acesso — avisa e volta pra lista, sem quebrar a página.
  useEffect(() => {
    if (!initialTaskId || initialTasks.some((task) => task.id === initialTaskId)) return;
    const timer = window.setTimeout(() => showToast("Tarefa não encontrada ou sem acesso a ela."), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mantém a URL da tarefa aberta em sincronia (sem navegação do Next — só a
  // barra de endereço) pra dar um link direto e copiável pra cada tarefa.
  useEffect(() => {
    if (fixedProject) return;
    if (preview) {
      const url = new URL(window.location.href);
      if (!selectedTask && url.searchParams.has("tarefa")) {
        url.searchParams.delete("tarefa");
        window.history.replaceState(null, "", url);
      }
      return;
    }
    const path =
      selectedTask && selectedTask !== "new"
        ? `/tarefas/${selectedTask.id}`
        : selectedTask === "new"
          ? null
          : "/tarefas";
    if (path && window.location.pathname !== path) window.history.replaceState(null, "", path);
  }, [selectedTask, preview, fixedProject]);

  // O TaskModal salva sozinho (autosave com debounce), então isto roda a cada
  // pausa na digitação — NÃO pode fechar o modal nem soltar toast, senão a
  // tarefa some da tela no meio da edição. O próprio modal já mostra
  // "salvando/salvo". Só a criação pelo modal rápido fecha (ver handleCreated).
  function handleSaved(task: Task) {
    setTasks((current) => {
      const exists = current.some((item) => item.id === task.id);
      return exists ? current.map((item) => (item.id === task.id ? task : item)) : [task, ...current];
    });
    // Mantém o modal apontando pra versão recém-salva (status, prazo e listas
    // podem ter mudado do lado do servidor).
    setSelectedTask((current) => (current && current !== "new" && current.id === task.id ? task : current));
  }

  function handleCreated(task: Task) {
    setTasks((current) => (current.some((item) => item.id === task.id) ? current : [task, ...current]));
    setSelectedTask(null);
    showToast(preview ? "Tarefa criada na prévia local." : "Tarefa criada.", task.id);
  }

  function handleDeleted(id: string) {
    setTasks((current) => current.filter((item) => item.id !== id));
    setSelectedTask(null);
    showToast("Tarefa excluída.");
  }

  function handleDuplicated(task: Task) {
    setTasks((current) => [task, ...current]);
    setSelectedTask(null);
    showToast("Tarefa duplicada.");
  }

  /** Salva uma tarefa. Devolve o motivo quando não deu, ou vazio. */
  async function saveTask(taskId: string, payload: Record<string, unknown>): Promise<string> {
    if (preview) {
      const before = tasks.find((t) => t.id === taskId);
      const blocked = before && approvalBlock({ ...before, ...payload }, before);
      if (blocked) return blocked;
      setTasks((current) =>
        current.map((t) => {
          if (t.id !== taskId) return t;
          const now = new Date().toISOString();
          const status = payload.status as TaskStatus | undefined;
          const history = status && status !== t.status ? { statusHistory: transitionStatusHistory(t.statusHistory, status, now, t.assigneeId ?? null) } : {};
          return { ...t, ...payload, ...history, updatedAt: now };
        }),
      );
      return "";
    }
    const response = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (!response) return "Sem conexão. A alteração não foi salva.";
    if (!response.ok) return responseError(response, "salvar a alteração");
    const { task } = (await response.json()) as { task: Task };
    setTasks((current) => current.map((item) => (item.id === taskId ? task : item)));
    return "";
  }

  async function patchTask(taskId: string, payload: Record<string, unknown>, origin?: HTMLElement | null) {
    const anterior = tasks.find((item) => item.id === taskId)?.status;
    const problem = await saveTask(taskId, payload);
    if (problem) return showToast(problem);
    // Entrou em "Para aprovação" agora (e não já estava lá): a demanda saiu da
    // mão do time. Mesmo confete que o cliente vê ao aprovar.
    if (!preview && payload.status === "para_aprovacao" && anterior !== "para_aprovacao") {
      celebrateFrom(origin);
      showToast("Enviada para aprovação!");
    }
  }

  // Seleção: vale só para o que está na lista com os filtros de agora. Tarefa
  // que o filtro escondeu nunca é alterada nem apagada sem a pessoa ver.
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [bulkDone, setBulkDone] = useState<number | null>(null);
  const lastMarked = useRef<string | undefined>(undefined);
  const { confirm, ConfirmDialog } = useConfirm();
  const selected = visibleTasks.filter((task) => marked.has(task.id));
  const pageMarked = tableTasks.filter((task) => marked.has(task.id)).length;

  function mark(ids: string[], on: boolean) {
    setMarked((current) => {
      const next = new Set(current);
      for (const id of ids) if (on) next.add(id); else next.delete(id);
      return next;
    });
  }
  /** Com Shift, marca tudo entre a última clicada e esta. */
  function markTask(id: string, on: boolean, range: boolean) {
    const from = range ? tableTasks.findIndex((task) => task.id === lastMarked.current) : -1;
    const to = tableTasks.findIndex((task) => task.id === id);
    lastMarked.current = id;
    mark(from < 0 ? [id] : tableTasks.slice(Math.min(from, to), Math.max(from, to) + 1).map((task) => task.id), on);
  }

  async function bulk(verb: "alterada" | "excluída", limit: number, work: (id: string) => Promise<string>) {
    setBulkDone(0);
    const result = await runBatch(selected.map((task) => task.id), limit, work, setBulkDone);
    setBulkDone(null);
    // Sobra marcado só o que não deu, para a pessoa resolver.
    setMarked(new Set(result.failed.keys()));
    showToast(batchMessage(result, verb));
  }
  async function bulkProject(projectId: string) {
    const name = projectById.get(projectId)?.name ?? "outro projeto";
    const accepted = await confirm({
      title: "Mudar de projeto",
      message: `Mudar ${countTasks(selected.length)} para ${name}? Elas entram no plano deste mês e recebem um código novo.`,
      confirmLabel: "Mudar",
    });
    if (!accepted) return;
    // Uma por vez: o código (V1, V2…) segue a ordem da lista. Quem já é do
    // projeto fica como está.
    const already = new Set(selected.filter((task) => task.projectId === projectId).map((task) => task.id));
    await bulk("alterada", 1, async (id) => (already.has(id) ? "" : saveTask(id, { projectId })));
  }
  async function bulkDelete() {
    const names = selected.slice(0, 4).map((task) => `“${task.name}”`).join(", ");
    const rest = selected.length > 4 ? ` e mais ${selected.length - 4}` : "";
    const accepted = await confirm({
      title: `Excluir ${countTasks(selected.length)}`,
      message: `${names}${rest}. Essa ação não pode ser desfeita.`,
      confirmLabel: `Excluir ${selected.length}`,
      danger: true,
    });
    if (!accepted) return;
    await bulk("excluída", 4, async (id) => {
      if (!preview) {
        const response = await fetch(`/api/tasks/${id}`, { method: "DELETE" }).catch(() => null);
        if (!response) return "Sem conexão.";
        // 404: outra pessoa já tinha apagado.
        if (!response.ok && response.status !== 404) return responseError(response, "excluir a tarefa");
      }
      setTasks((current) => current.filter((task) => task.id !== id));
      return "";
    });
  }

  // Play, pausa e volta: a tela muda no clique e o servidor confirma depois. Se
  // ele recusar, a tarefa volta para como estava.
  async function runTimer(taskId: string, action: TimerAction) {
    const before = tasks.find((task) => task.id === taskId);
    if (!before) return;
    const put = (next: Task) => setTasks((current) => current.map((task) => (task.id === taskId ? next : task)));
    put(afterAction(before, action, new Date().toISOString()));
    if (preview) return;
    const response = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(actionPayload(action)),
    }).catch(() => null);
    if (response?.ok) return put((await response.json()).task);
    put(before);
    showToast(response ? await responseError(response, "salvar a alteração") : "Sem conexão. A alteração não foi salva.");
  }

  function handleTagCreated(tag: Tag) {
    if (tag.kind === "formato") setFormatTags((current) => [...current, tag]);
    else if (tag.kind === "categoria") setCategoryTags((current) => [...current, tag]);
    else setChannelTags((current) => [...current, tag]);
  }

  // Uma etiqueta por linha, com ícone e nome na mesma coluna: uma ou várias, o
  // começo é sempre o mesmo.
  function renderTags(kind: "formato" | "canal", ids: string[], ad = false) {
    const labels = kind === "formato" ? formatTagById : channelTagById;
    return (
      <span className="task-tags">
        {ids.map((id) => {
          const label = labels.get(id)?.label;
          return (
            <span className={`badge ${kind === "formato" ? "format" : "channel"}`} key={id} title={label}>
              <TagGlyph kind={kind} label={label} size={13} />
              <span>{label}</span>
            </span>
          );
        })}
        {ad ? <Megaphone className="piece-ad-mark" size={14} role="img" aria-label="É anúncio" /> : null}
      </span>
    );
  }

  function renderColumn(key: TaskColumnKey, task: Task) {
    switch (key) {
      case "formatTags":
        return task.formatTagIds.length || task.isAd ? renderTags("formato", task.formatTagIds, task.isAd) : "Não definido";
      case "channelTags":
        return task.channelTagIds.length
          ? renderTags("canal", task.channelTagIds)
          : "Não definido";
      case "assignee": {
        const member = task.assigneeId ? memberById.get(task.assigneeId) : undefined;
        const client = producedByClient(task) ? projectById.get(task.projectId) : undefined;
        const owner = member ?? client;
        return owner ? <AvatarName name={owner.name} imageUrl={owner.avatarUrl} /> : "Não definido";
      }
      case "dueDate":
        return <DueDateValue dueDate={task.dueDate} status={task.status} dateFormat={dateFormat} />;
      case "status":
        return <StatusTag status={task.status} colorByStatus={colorByStatus} />;
      case "lists":
        return task.lists.length
          ? task.lists.map((kind) => (
              <span className="badge list" key={kind}>
                {LIST_LABELS[kind]}
              </span>
            ))
          : "Não definido";
      case "driveLink": {
        if (task.driveLink)
          return (
            <a href={task.driveLink} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>
              Abrir
            </a>
          );
        // Um traço não cobra nada de ninguém. Quando a etapa já depende do
        // material, a célula vazia vira aviso — é o mesmo critério que o
        // dashboard usa para contar bloqueio.
        const linkGap = findTaskGaps(task).find((gap) => gap.type === "link");
        return linkGap ? (
          <span className={`link-flag${linkGap.critical ? " is-critical" : ""}`} title={linkGap.message}>
            Falta link
          </span>
        ) : (
          "Não definido"
        );
      }
      default:
        return null;
    }
  }

  // Colunas editáveis direto na lista, sem abrir o modal — só quando o usuário
  // tem permissão de edição; visualizadores continuam vendo o valor puro.
  function renderEditableColumn(key: TaskColumnKey, task: Task) {
    if (!canEdit) return renderColumn(key, task);
    switch (key) {
      case "formatTags":
        return (
          <TagPickerPopover
            readOnlyCatalog={preview}
            kind="formato"
            catalog={formatTags}
            selectedIds={task.formatTagIds}
            onChange={(ids) => patchTask(task.id, { formatTagIds: ids })}
            onCatalogUpdate={handleTagCreated}
            triggerClassName="cell-trigger"
            trigger={
              task.formatTagIds.length || task.isAd ? (
                renderTags("formato", task.formatTagIds, task.isAd)
              ) : (
                <span className="task-missing">
                  <Plus size={13} />
                  Adicionar
                </span>
              )
            }
          />
        );
      case "channelTags":
        return (
          <TagPickerPopover
            readOnlyCatalog={preview}
            kind="canal"
            catalog={channelTags}
            selectedIds={task.channelTagIds}
            onChange={(ids) => patchTask(task.id, { channelTagIds: ids })}
            onCatalogUpdate={handleTagCreated}
            triggerClassName="cell-trigger"
            trigger={
              task.channelTagIds.length ? (
                renderTags("canal", task.channelTagIds)
              ) : (
                <span className="task-missing">
                  <Plus size={13} />
                  Adicionar
                </span>
              )
            }
          />
        );
      case "assignee":
        return (
          <MemberChoice
            buttonClass="cell-trigger"
            value={producedByClient(task) ? CLIENT_ASSIGNEE : task.assigneeId}
            client={producedByClient(task) ? projectById.get(task.projectId) : undefined}
            members={initialMembers}
            choose={(assigneeId) => patchTask(task.id, { assigneeId, assigneeSource: "manual" })}
          />
        );
      case "dueDate":
        return (
          <InlineDueDateCell
            task={task}
            locked={isOverdue(task.dueDate, task.status)}
            dateFormat={dateFormat}
            onChange={(dueDate) => patchTask(task.id, { dueDate })}
            onLockedClick={() => setSelectedTask(task)}
          />
        );
      case "status":
        return (
          <InlineStatusCell
            task={task}
            colorByStatus={colorByStatus}
            onChange={(status, origin) => patchTask(task.id, { status }, origin)}
            onTimer={(action) => void runTimer(task.id, action)}
          />
        );
      default:
        return renderColumn(key, task);
    }
  }

  return (
    <>
      <Container className={fixedProject ? "os-tasks pc-tasks" : "admin-page dashboard os-dashboard os-tasks"}>
        <header className="os-title">
          {!fixedProject && <h1>Tarefas</h1>}
          <div className="task-mode">
            {(planScope?.canCreate ?? canEdit) && (
              <button className="os-new" type="button" onClick={() => startNew()}>
                <Plus size={17} />
                {planScope?.plan.kind === "content" ? "Novo conteúdo" : "Nova tarefa"}
              </button>
            )}
          </div>
        </header>
        <nav className="os-tabs task-views" aria-label="Visualização das tarefas">
          {(
            [
              { key: "lista", label: "Lista", Icon: List },
              { key: "calendario", label: "Calendário", Icon: CalendarDays },
              { key: "quadro", label: "Quadro", Icon: Columns3 },
            ] as const
          ).map(({ key, label, Icon }) => (
            <button
              type="button"
              key={key}
              aria-current={view === key ? "page" : undefined}
              onClick={() => setView(key)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>
        <section className={planScope ? "pl-queues" : "task-queues"} aria-label="Filtrar tarefas por situação">
          {queues.map(({ key, label, Icon }, i) => (
            <button
              key={key}
              type="button"
              aria-pressed={queue === key}
              onClick={() => setQueue(queue === key ? "all" : key)}
            >
              <span>
                {key !== "all" && <Icon size={15} />}
                {planScope && key === "all" ? "Todos" : label}
              </span>
              <strong><Tally>{totals[i]}</Tally></strong>
              {key === "all" && <i aria-hidden="true" />}
            </button>
          ))}
        </section>
        <Card className="task-workspace">
          <TaskToolbar
            currentUserId={currentUserId}
            filters={{
              query,
              projectIds: projectFilters,
              assigneeIds: assigneeFilters,
              statuses: statusFilters,
              lists: listFilters,
              formatIds: formatFilters,
              showFinalized,
            }}
            onFiltersChange={(next) => {
              const filterPatch: Partial<MemberPreferences["taskFilters"]> = {};
              if (next.query !== undefined) filterPatch.query = next.query;
              if (next.projectIds !== undefined) filterPatch.projectIds = next.projectIds;
              if (next.assigneeIds !== undefined) filterPatch.assigneeIds = next.assigneeIds;
              if (next.statuses !== undefined) filterPatch.statuses = next.statuses;
              if (next.lists !== undefined) filterPatch.lists = next.lists;
              if (next.formatIds !== undefined) filterPatch.formatIds = next.formatIds;
              if (Object.keys(filterPatch).length) setTaskFilters(filterPatch);
              if (next.showFinalized !== undefined) setShowFinalized(next.showFinalized);
            }}
            projects={fixedProject ? [] : shownProjects}
            members={activeMembers}
            formatTags={formatTags}
            view={view}
            visibleColumns={visibleColumns}
            onToggleColumn={toggleColumn}
            dateFormat={dateFormat}
            onDateFormatChange={setDateFormat}
            statusColors={statusColors}
            onStatusColorsSaved={(colors) => {
              setStatusColors(colors);
              showToast("Cores dos status atualizadas.");
            }}
            canEditStatusColors={canEditStatusColors}
          />

          {view === "lista" ? (
            <>
              {visibleTasks.length ? (
                <div className="vz-table-wrap">
                  <table className="vz-table task-table vz-table--fixed">
                    <thead>
                      <tr>
                        <th style={{ width: larguraDe("name") }} className={canEdit ? "has-pick" : undefined}>
                          {canEdit && (
                            <label className="vz-check task-pick">
                              <input
                                type="checkbox"
                                aria-label="Selecionar as tarefas desta página"
                                checked={pageMarked > 0 && pageMarked === tableTasks.length}
                                ref={(input) => {
                                  if (input) input.indeterminate = pageMarked > 0 && pageMarked < tableTasks.length;
                                }}
                                disabled={bulkDone !== null}
                                onChange={(event) => mark(tableTasks.map((task) => task.id), event.target.checked)}
                              />
                            </label>
                          )}
                          Tarefa
                          <button
                            type="button"
                            className="vz-table__resizer"
                            data-dragging={arrastando === "name"}
                            aria-label="Redimensionar a coluna Tarefa"
                            onPointerDown={(evento) =>
                              iniciarArrasto(evento, "name", evento.currentTarget.parentElement!.offsetWidth, 200)
                            }
                            onDoubleClick={() =>
                              updatePreferences({ taskColumnWidths: semColuna(taskColumnWidths, "name") })
                            }
                          />
                        </th>
                        {columns
                          .filter((column) => visibleColumns.includes(column.key))
                          .map((column) => (
                            <th key={column.key} style={{ width: larguraDe(column.key) }}>
                              {column.label}
                              <button
                                type="button"
                                className="vz-table__resizer"
                                data-dragging={arrastando === column.key}
                                aria-label={`Redimensionar a coluna ${column.label}`}
                                onPointerDown={(evento) =>
                                  iniciarArrasto(evento, column.key, evento.currentTarget.parentElement!.offsetWidth)
                                }
                                onDoubleClick={() =>
                                  updatePreferences({ taskColumnWidths: semColuna(taskColumnWidths, column.key) })
                                }
                              />
                            </th>
                          ))}
                      </tr>
                    </thead>
                    <tbody>
                      {tableTasks.map((task) => (
                        <tr
                          key={task.id}
                          className={isOverdue(task.dueDate, task.status) ? "is-overdue" : ""}
                          data-demanda
                          data-timer={timerState(task) ?? undefined}
                          data-marked={marked.has(task.id) || undefined}
                        >
                          <td className={canEdit ? "task-name-cell has-pick" : "task-name-cell"}>
                            {canEdit && (
                              <label className="vz-check task-pick">
                                <input
                                  type="checkbox"
                                  aria-label={`Selecionar: ${task.name}`}
                                  checked={marked.has(task.id)}
                                  disabled={bulkDone !== null}
                                  onChange={(event) =>
                                    markTask(task.id, event.target.checked, (event.nativeEvent as MouseEvent).shiftKey)
                                  }
                                />
                              </label>
                            )}
                            <button
                              type="button"
                              className="task-open"
                              title={task.name}
                              onClick={() => setSelectedTask(task)}
                            >
                              <Avatar
                                name={projectById.get(task.projectId)?.name ?? "?"}
                                imageUrl={projectById.get(task.projectId)?.avatarUrl}
                                color={projectById.get(task.projectId)?.avatarColor}
                                size={33}
                              />
                              <span>
                                <span className="task-name">{task.name}</span>
                                <span className="task-project">
                                  {projectById.get(task.projectId)?.name ?? "Sem projeto"}
                                  {!visibleColumns.includes("dueDate") && isOverdue(task.dueDate, task.status) && (
                                    <b className="task-cal-late"> · Em atraso</b>
                                  )}
                                </span>
                              </span>
                            </button>
                          </td>
                          {columns
                            .filter((column) => visibleColumns.includes(column.key))
                            .map((column) => (
                              <td
                                key={column.key}
                                data-key={column.key}
                                data-today={column.key === "dueDate" && inQueue(task, "today", today)}
                              >
                                {renderEditableColumn(column.key, task)}
                              </td>
                            ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  icon={<CheckSquare size={24} />}
                  title="Nenhuma tarefa encontrada"
                  description={
                    queue === "all"
                      ? "Ajuste a busca ou os filtros para ver outras tarefas."
                      : "Selecione Todas as tarefas para voltar à fila completa."
                  }
                />
              )}
            </>
          ) : view === "quadro" ? (
            <TaskBoard
              tasks={visibleTasks}
              projects={projectById}
              members={memberById}
              formats={formatTagById}
              channels={channelTagById}
              colors={colorByStatus}
              canEdit={canEdit}
              dateFormat={dateFormat}
              onOpen={setSelectedTask}
              onMove={(id, status) => patchTask(id, { status })}
              onTimer={(id, action) => void runTimer(id, action)}
            />
          ) : (
            <>
              <PlanCalendar
                showUndated={queue === "undated"}
                key={queue}
                preferredMonth={planScope?.plan.periodMonth}
                onNew={(planScope?.canCreate ?? canEdit) ? startNew : undefined}
                projects={shownProjects}
                tasks={queue === "undated" ? filteredTasks : visibleTasks}
                formatTags={formatTags}
                channelTags={channelTags}
                members={initialMembers}
                canEdit={canEdit}
                cardFields={calendarCardFields}
                onCardFieldsChange={(fields) => updatePreferences({ calendarCardFields: fields })}
                onMove={(taskId, dueDate) => void patchTask(taskId, { dueDate })}
                onOpen={setSelectedTask}
                onTimer={canEdit ? (id, action) => void runTimer(id, action) : undefined}
              />
            </>
          )}
        </Card>
        {view === "lista" && pageCount > 1 ? (
          <nav className="toolbar-actions" aria-label="Páginas de tarefas">
            <Button
              variant="secondary"
              disabled={currentPage === 0}
              onClick={() => setTablePage({ key: pageKey, page: currentPage - 1 })}
            >
              Anterior
            </Button>
            <span>
              Página {currentPage + 1} de {pageCount} · {visibleTasks.length} tarefas
            </span>
            <Button
              variant="secondary"
              disabled={currentPage + 1 === pageCount}
              onClick={() => setTablePage({ key: pageKey, page: currentPage + 1 })}
            >
              Próxima
            </Button>
          </nav>
        ) : null}
        {view === "lista" && canEdit && selected.length > 0 && (
          <BulkBar
            count={selected.length}
            total={visibleTasks.length}
            progress={bulkDone}
            projects={fixedProject || planScope ? [] : initialProjects}
            members={activeMembers}
            formats={formatTags}
            channels={channelTags}
            colors={colorByStatus}
            canDelete={canDelete && (planScope?.canCreate ?? true)}
            onProject={(id) => void bulkProject(id)}
            onChange={(payload) => void bulk("alterada", 4, (id) => saveTask(id, payload))}
            onDelete={() => void bulkDelete()}
            onSelectAll={() => mark(visibleTasks.map((task) => task.id), true)}
            onClear={() => setMarked(new Set())}
          />
        )}
      </Container>
      {ConfirmDialog}
      {/* Criar = modal enxuto (nome/descrição + pílulas). Abrir uma tarefa
          existente = modal completo, com comentários e tempo por status. */}

      {selectedTask === "new" ? (
        <QuickTaskModal
          plan={planScope?.plan}
          fixedProject={fixedProject}
          projects={initialProjects}
          members={initialMembers}
          formatTags={formatTags}
          channelTags={channelTags}
          statusColors={statusColors}
          preview={preview}
          initialDueDate={newDate}
          defaultProjectId={fixedProject ? fixedProject.id : projectFilters.length === 1 ? projectFilters[0] : ""}
          currentUserId={currentUserId}
          onClose={() => setSelectedTask(null)}
          onCreated={handleCreated}
          onTagCreated={handleTagCreated}
        />
      ) : null}
      {selectedTask && selectedTask !== "new" ? (
        <TaskModal
          captacoes={planScope?.packages}
          categoryTags={categoryTags}
          allowDeleteAndDuplicate={planScope?.canCreate ?? true}
          fixedProject={fixedProject}
          task={selectedTask}
          listed={tasks.find((task) => task.id === selectedTask.id)}
          projects={guestProjects?.some((project) => project.id === selectedTask.projectId) ? shownProjects : initialProjects}
          members={initialMembers}
          formatTags={formatTags}
          channelTags={channelTags}
          statusColors={statusColors}
          preview={preview}
          defaultProjectId={selectedTask.projectId}
          canEdit={canEdit}
          canDelete={canDelete}
          currentUserId={currentUserId}
          onClose={() => setSelectedTask(null)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
          onDuplicated={handleDuplicated}
          onTagCreated={handleTagCreated}
        />
      ) : null}
      {toast && (!selectedTask || side) ? (
        <div className="toast task-toast" role="status">
          {toast}
          {createdId && (
            <button
              type="button"
              onClick={() => {
                setToast("");
                setSelectedTask(tasks.find((t) => t.id === createdId) ?? null);
              }}
            >
              Abrir tarefa <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      ) : null}
    </>
  );
}
