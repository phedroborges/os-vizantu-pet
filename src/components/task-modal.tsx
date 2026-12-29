"use client";

import Image from "next/image";

import {
  Activity,
  AlignLeft,
  CalendarDays,
  Check,
  Copy,
  ExternalLink,
  Folder,
  ImagePlus,
  Link2,
  Loader2,
  Maximize2,
  Package,
  PanelRight,
  Pencil,
  Plus,
  Share2,
  Trash2,
  TriangleAlert,
  User,
  X,
  Megaphone,
} from "lucide-react";
import { Hint } from "@/components/piece-hint";
import { AD_HINT } from "@/lib/piece-types";
import { useEffect, useMemo, useRef, useState } from "react";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTaskPanel } from "@/lib/use-task-panel";
import { ProjectSelect } from "./project-choice";
import { MetaRow } from "@/components/meta-row";
import { TagPicker } from "@/components/tag-picker";
import { CLIENT_ASSIGNEE } from "@/lib/assignee-inheritance";
import { ProjectChoice, MemberChoice } from "./task-options";
import { TaskPlayBand } from "@/components/task-play";
import { actionPayload, pauseCreation, transitionStatusHistory, type TimerAction } from "@/lib/task-timer";
import { TaskStatusControl } from "@/components/task-status-control";
import { ReferenceField } from "@/components/reference-links";
import { RichTextField } from "@/components/rich-text-field";
import { renderScriptView } from "@/components/script-table";
import { useConfirm } from "@/components/confirm-dialog";
import {
  descriptionLayout,
  hasContentSections,
  parseDescription,
  serializeDescription,
  taskKindIsEditable,
  type DescriptionSectionKey,
} from "@/lib/description-sections";
import { formatDueDate, overdueDays, todayIso } from "@/lib/dates";
import { networkError, responseError } from "@/lib/request-error";
import { resizeImageFile } from "@/lib/resize-image";
import { TASK_KINDS, TASK_STATUSES } from "@/lib/types";
import type {
  CommentAttachment,
  Member,
  PlanCaptacao,
  Project,
  StatusColor,
  Tag,
  TagKind,
  Task,
  TaskActivityEvent,
  TaskKind,
  TaskStatus,
} from "@/lib/types";
import { celebrateFrom } from "@/lib/celebrate";
import { commentDraftKey, MentionCommentForm, readCommentDraft } from "@/components/mention-comment-form";
import { clearDraft } from "@/lib/draft";
import { TaskDatePicker } from "./task-options";
import { createActivityComments, isUserComment, taskActivity } from "@/lib/task-activity";
import { TaskActivityPanel } from "@/components/task-activity-panel";
import { TaskHistoryDialog } from "@/components/task-history-dialog";
import { approvalBlock, findTaskGaps } from "@/lib/task-readiness";
import { Avatar } from "@/components/avatar";

type Draft = {
  projectId: string;
  name: string;
  kind: TaskKind;
  dueDate: string;
  assigneeId: string;
  assigneeSource: "manual" | "captacao" | "cliente";
  captacaoId: string;
  description: string;
  seasonal: boolean;
  isAd: boolean;
  images: string[];
  driveLink: string;
  formatTagIds: string[];
  channelTagIds: string[];
  categoryTagIds: string[];
  status: TaskStatus;
};

const NO_ASSIGNEE = "none";
const NO_CAPTACAO = "none";
const NO_PROJECT = "none";
const AUTOSAVE_DEBOUNCE_MS = 700;
/** O que dá para mudar pela lista, sem abrir a tarefa. */
const LIST_FIELDS = ["projectId", "name", "dueDate", "assigneeId", "assigneeSource", "driveLink", "formatTagIds", "isAd", "channelTagIds", "status"] as const;
const ACTIVITY_LABELS: Record<string, string> = {
  created: "Criação",
  name: "Título",
  projectId: "Projeto",
  assigneeId: "Responsável",
  status: "Status",
  dueDate: "Entrega",
  seasonal: "Data fixa",
  isAd: "Anúncio",
  kind: "Tipo",
  description: "Descrição",
  driveLink: "Link do Drive",
  formatTagIds: "Tipo de peça",
  channelTagIds: "Canal",
  categoryTagIds: "Categoria",
  planId: "Plano",
  captacaoId: "Pacote",
  sequenceOrder: "Ordem",
  images: "Imagens",
};


// A IA escreve as descrições em Markdown; sem tratar, os **negritos** apareciam
// crus, com asteriscos. O negrito é renderizado por renderMarkdownLite, que é o
// mesmo renderizador usado no painel do cliente.

// Numa tarefa nova, pré-preenche entrega (hoje) e responsável (quem está
// criando) — menos campo pra preencher no caso mais comum. Numa tarefa
// existente sem esses valores, mantém vazio (não força um valor que não foi
// escolhido por ninguém).
function draftFromTask(task: Task | null, defaultProjectId: string, currentUserId: string): Draft {
  return {
    projectId: task?.projectId || defaultProjectId,
    name: task?.name || "",
    kind: task?.kind || "tarefa",
    dueDate: task ? task.dueDate || "" : todayIso(),
    assigneeId: task ? task.assigneeId || NO_ASSIGNEE : currentUserId || NO_ASSIGNEE,
    assigneeSource: task?.assigneeSource || "manual",
    captacaoId: task?.captacaoId || NO_CAPTACAO,
    description: task?.description || "",
    seasonal: task?.seasonal || false,
    isAd: task?.isAd || false,
    images: task?.images || [],
    driveLink: task?.driveLink || "",
    formatTagIds: task?.formatTagIds || [],
    channelTagIds: task?.channelTagIds || [],
    categoryTagIds: task?.categoryTagIds || [],
    status: task?.status || "rascunho",
  };
}

function buildPayload(draft: Draft) {
  return {
    projectId: draft.projectId,
    name: draft.name,
    kind: draft.kind,
    dueDate: draft.dueDate || undefined,
    assigneeId: draft.assigneeId === NO_ASSIGNEE ? null : draft.assigneeId,
    assigneeSource: draft.assigneeSource,
    captacaoId: draft.captacaoId === NO_CAPTACAO ? null : draft.captacaoId,
    description: draft.description,
    seasonal: draft.seasonal,
    isAd: draft.isAd,
    images: draft.images,
    driveLink: draft.driveLink,
    formatTagIds: draft.formatTagIds,
    channelTagIds: draft.channelTagIds,
    categoryTagIds: draft.categoryTagIds,
    status: draft.status,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const changedKeys = (from: Draft, to: Draft) => (Object.keys(to) as (keyof Draft)[]).filter((key) => !same(from[key], to[key]));
/** Só o que mudou desde a última versão salva. Mandar a tarefa inteira desfaria o
 * que outra pessoa, ou o cliente, mudou enquanto ela estava aberta aqui. */
function buildPatch(saved: Draft, draft: Draft) {
  const keys = changedKeys(saved, draft);
  const all = { ...buildPayload(draft), dueDate: draft.dueDate };
  // O servidor lê quem faz e de onde veio a escolha como uma coisa só.
  if (keys.includes("assigneeSource") && !keys.includes("assigneeId")) keys.push("assigneeId");
  if (keys.includes("assigneeId") && !keys.includes("assigneeSource")) keys.push("assigneeSource");
  return Object.fromEntries(keys.map((key) => [key, all[key]]));
}

export function TaskModal({
  task,
  projects,
  members,
  formatTags,
  channelTags,
  categoryTags = [],
  statusColors,
  captacoes = [],
  fixedProject,
  defaultProjectId,
  canEdit = true,
  allowDeleteAndDuplicate = true,
  canDelete = true,
  preview = false,
  currentUserId,
  listed,
  onClose,
  onSaved: tellList,
  onDeleted,
  onDuplicated,
  onTagCreated,
}: {
  task: Task | null;
  projects: Project[];
  members: Member[];
  formatTags: Tag[];
  channelTags: Tag[];
  categoryTags?: Tag[];
  statusColors: StatusColor[];
  captacoes?: PlanCaptacao[];
  fixedProject?: Project;
  defaultProjectId: string;
  canEdit?: boolean;
  allowDeleteAndDuplicate?: boolean;
  canDelete?: boolean;
  preview?: boolean;
  currentUserId: string;
  /** A mesma tarefa, como está na lista agora. */
  listed?: Task;
  onClose: () => void;
  onSaved: (task: Task) => void;
  onDeleted: (id: string) => void;
  onDuplicated: (task: Task) => void;
  onTagCreated: (tag: Tag) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFromTask(task, defaultProjectId, currentUserId));
  // O que está na tela agora e o que o servidor já tem. São refs porque uma imagem
  // termina de subir, ou um salvamento volta, bem depois do clique que começou.
  const draftRef = useRef(draft);
  const savedRef = useRef(draft);
  const [sections, setSections] = useState(() => parseDescription(task?.description));
  // Blocos de conteúdo que uma tarefa de marca não mostra por padrão e alguém
  // pediu pra abrir. Vive só enquanto o modal está aberto: ao reabrir, o que
  // tiver texto continua aparecendo sozinho (ver descriptionLayout).
  const [revealed, setRevealed] = useState<DescriptionSectionKey[]>([]);
  const [liveTaskId, setLiveTaskId] = useState(task?.id);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const draftKey = task ? commentDraftKey(task.id, currentUserId) : undefined;
  const [commentText, setCommentText] = useState(() => (draftKey ? readCommentDraft(draftKey).text : ""));
  const [comments, setComments] = useState((task?.comments || []).filter(isUserComment));
  const [isSendingComment, setIsSendingComment] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [error, setError] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [activity, setActivity] = useState<TaskActivityEvent[]>([]);
  const [showActivity, setShowActivity] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  // O timer lê o histórico daqui: a faixa muda no clique, antes de o servidor responder.
  const [history, setHistory] = useState(task?.statusHistory ?? []);
  const { confirm, ConfirmDialog } = useConfirm();
  const { side, swap } = useTaskPanel(preview);

  // Com a tarefa na lateral dá para mexer nela também pela lista. O que mudou lá
  // entra aqui, menos no campo que a pessoa está editando.
  const [seen, setSeen] = useState(listed);
  const [own, setOwn] = useState<Task>();
  if (listed && listed !== seen) {
    setSeen(listed);
    if (seen && listed !== own) {
      const was = draftFromTask(seen, defaultProjectId, currentUserId), now = draftFromTask(listed, defaultProjectId, currentUserId);
      const changed = LIST_FIELDS.filter((key) => !same(was[key], now[key]) && same(draft[key], was[key]));
      if (changed.length) setDraft({ ...draft, ...Object.fromEntries(changed.map((key) => [key, now[key]])) });
      if (!same(seen.statusHistory, listed.statusHistory)) setHistory(listed.statusHistory);
    }
  }

  function onSaved(saved: Task) {
    setOwn(saved);
    tellList(saved);
  }

  // Refs (não state) pra evitar corrida entre o autosave debounced e uma
  // criação/atualização ainda em andamento — persist() sempre lê o valor
  // atual daqui, nunca um closure velho.
  const liveTaskIdRef = useRef(task?.id);
  const inFlightRef = useRef(false);
  const pendingRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sectionsRef = useRef(sections);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  useEffect(() => { sectionsRef.current = sections; }, [sections]);
  // O que a lista mudou já está salvo.
  const listedRef = useRef(listed);
  useEffect(() => {
    if (!listed || listed === listedRef.current) return;
    listedRef.current = listed;
    const now = draftFromTask(listed, defaultProjectId, currentUserId);
    savedRef.current = { ...savedRef.current, ...Object.fromEntries(LIST_FIELDS.map((key) => [key, now[key]])) };
  }, [listed, defaultProjectId, currentUserId]);

  function change(next: Draft) {
    draftRef.current = next;
    setDraft(next);
  }

  /** O servidor respondeu. O que a pessoa mexeu fica como ela deixou; o resto
   * passa a mostrar o que está valendo, inclusive o que outra pessoa mudou. */
  function takeFromServer(saved: Task, sent: Draft) {
    const now = draftFromTask(saved, defaultProjectId, currentUserId), before = savedRef.current, current = draftRef.current;
    const mine = changedKeys(before, sent), editing = changedKeys(before, current);
    const pick = (keys: (keyof Draft)[], from: Draft) => Object.fromEntries(keys.map((key) => [key, from[key]]));
    savedRef.current = { ...now, ...pick(mine, sent) };
    change({ ...now, ...pick(mine, current), ...pick(editing, current) });
    if (!mine.includes("description") && !editing.includes("description") && now.description !== before.description) setSections(parseDescription(now.description));
  }

  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft.name]);

  async function loadActivity(taskId: string) {
    try {
      const response = await fetch(`/api/tasks/${taskId}`);
      if (response.ok) setActivity((await response.json()).activity || []);
    } catch {
      // A tarefa continua utilizável se o histórico estiver temporariamente indisponível.
    }
  }

  useEffect(() => {
    if (preview || !task?.id) return;
    let active = true;
    fetch(`/api/tasks/${task.id}`)
      .then(async (response) => {
        if (response.ok && active) setActivity((await response.json()).activity || []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [task?.id, preview]);

  const isEditing = Boolean(liveTaskId);
  const lateDays = isEditing ? overdueDays(draft.dueDate, draft.status) : 0;
  const colorByStatus = useMemo(
    () => new Map(statusColors.map((entry) => [entry.status, entry.color])),
    [statusColors],
  );

  function approvalFields(current: Draft) {
    return { ...current, planId: task?.planId, planKind: task?.planKind };
  }

  // Salva de verdade — cria a tarefa no primeiro autosave com nome+projeto
  // preenchidos, atualiza dali em diante, mandando só o que mudou. Se uma
  // chamada já estiver em voo quando outra edição chega, roda de novo assim que
  // a primeira terminar (nunca perde uma edição, nunca dispara 2 ao mesmo
  // tempo).
  async function persist() {
    const current = draftRef.current;
    if (!current.name.trim() || !current.projectId || current.projectId === NO_PROJECT) return;
    if (!canEdit) return;
    // Quem já está com o cliente não perde o que estava preenchido.
    const blocked = approvalBlock(approvalFields(current), task ?? undefined);
    if (blocked) {
      setSaveState("error");
      setError(`${blocked} A alteração não foi salva.`);
      return;
    }
    if (inFlightRef.current) {
      pendingRef.current = true;
      return;
    }
    if (liveTaskIdRef.current && !changedKeys(savedRef.current, current).length) {
      setError("");
      setSaveState((state) => (state === "idle" ? state : "saved"));
      return;
    }
    inFlightRef.current = true;
    setSaveState("saving");
    try {
      if (preview && task) {
        savePreview(buildPayload(current));
        savedRef.current = current;
        setError("");
        setSaveState("saved");
        return;
      }
      const isCreate = !liveTaskIdRef.current;
      const response = await fetch(isCreate ? "/api/tasks" : `/api/tasks/${liveTaskIdRef.current}`, {
        method: isCreate ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isCreate ? buildPayload(current) : buildPatch(savedRef.current, current)),
      });
      // A resposta de erro nem sempre é JSON (uma exceção no servidor volta
      // como página de erro do Next). Ler o corpo antes de checar o `ok`
      // estourava aqui dentro e caía no catch de conexão lá embaixo, dizendo
      // "falha de conexão" pra um erro que o servidor tinha explicado.
      if (!response.ok) {
        setSaveState("error");
        setError(await responseError(response, isCreate ? "criar a tarefa" : "salvar a tarefa"));
        return;
      }
      const result = await response.json();
      setError("");
      if (isCreate) {
        liveTaskIdRef.current = result.task.id;
        setLiveTaskId(result.task.id);
      }
      setSaveState("saved");
      takeFromServer(result.task, current);
      setHistory(result.task.statusHistory);
      onSaved(result.task);
      void loadActivity(result.task.id);
    } catch {
      setSaveState("error");
      setError(networkError("salvar a tarefa"));
    } finally {
      inFlightRef.current = false;
      if (pendingRef.current) {
        pendingRef.current = false;
        void persist();
      }
    }
  }

  // Prévia local: grava e registra a edição como o servidor faria.
  function savePreview(payload: Record<string, unknown>) {
    if (!task) return;
    const before = task as unknown as Record<string, unknown>;
    const now = new Date().toISOString();
    const changes = Object.keys(payload)
      .filter((key) => key in ACTIVITY_LABELS && JSON.stringify(before[key] ?? "") !== JSON.stringify(payload[key] ?? ""))
      .map((key): [string, unknown, unknown] => [key, before[key], payload[key]]);
    const statusHistory = payload.status === task.status ? task.statusHistory : transitionStatusHistory(task.statusHistory, payload.status as TaskStatus, now, task.assigneeId ?? null);
    const next = { ...task, ...payload, statusHistory, comments: [...task.comments, ...createActivityComments(changes, currentUserId, now, () => crypto.randomUUID())], updatedAt: now } as Task;
    onSaved(next);
    return next;
  }

  // `immediate`: pra escolhas discretas (select, data, tags) — salva na hora.
  // Sem isso: debounce, pra não disparar um PATCH a cada tecla digitada.
  function updateField<K extends keyof Draft>(key: K, value: Draft[K], options?: { immediate?: boolean }) {
    change({ ...draftRef.current, [key]: value });
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (options?.immediate) {
      void persist();
    } else {
      debounceRef.current = setTimeout(() => void persist(), AUTOSAVE_DEBOUNCE_MS);
    }
  }

  function setManualAssignee(value: string) {
    change({ ...draftRef.current, assigneeId: value, assigneeSource: "manual" });
    if (debounceRef.current) clearTimeout(debounceRef.current);
    void persist();
  }

  function catalogFor(kind: TagKind): Tag[] {
    if (kind === "formato") return formatTags;
    if (kind === "categoria") return categoryTags;
    return channelTags;
  }

  const isPlanItem = Boolean(task?.planId);
  const clientProduces = draft.assigneeId === NO_ASSIGNEE && draft.assigneeSource === "cliente";

  // A estrutura da descrição é UMA só e vale pra toda tarefa — item de plano,
  // etapa de marca ou avulsa. O que varia é o par roteiro/legenda, e quem
  // decide é o plano quando existe um, senão o seletor no topo da descrição.
  // Entrega que não vira publicação não tem esses dois blocos: eles ficam
  // guardados atrás de um botão em vez de pedir um preenchimento que não
  // existe. Trocar o tipo nunca apaga texto — o que já foi escrito continua
  // aparecendo (ver descriptionLayout).
  const { visible: visibleSections, hidden: hiddenSections } = descriptionLayout(sections, {
    content: hasContentSections({ planKind: task?.planKind, kind: draft.kind }),
    revealed,
  });
  const canPickKind = taskKindIsEditable({ planKind: task?.planKind });

  // A descrição continua sendo UM campo de texto no banco (a IA lê/escreve
  // nele, e o cliente vê ele no vizantu-planos) — aqui só é editada por
  // seções. Reserializa a cada tecla e deixa o autosave debounced levar.
  function updateSection(key: keyof typeof sections, value: string) {
    updateSections({ [key]: value });
  }
  function updateSections(patch: Partial<typeof sections>) {
    const next = { ...sectionsRef.current, ...patch };
    sectionsRef.current = next;
    setSections(next);
    updateField("description", serializeDescription(next));
  }

  async function copyLink() {
    if (!liveTaskId) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/tarefas/${liveTaskId}`);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      setError("Não foi possível copiar o link. Copie da barra de endereço do navegador.");
    }
  }

  async function remove() {
    if (!liveTaskId) return;
    if (
      !(await confirm({
        title: "Excluir tarefa",
        message: `Excluir a tarefa "${draft.name}"? Essa ação não pode ser desfeita.`,
        confirmLabel: "Excluir",
        danger: true,
      }))
    )
      return;
    if (preview) return onDeleted(liveTaskId);
    const response = await fetch(`/api/tasks/${liveTaskId}`, { method: "DELETE" });
    if (!response.ok) return setError(await responseError(response, "excluir a tarefa"));
    onDeleted(liveTaskId);
  }

  function changeStatus(value: TaskStatus) {
    const blocked = approvalBlock(approvalFields({ ...draft, status: value }), approvalFields(draft));
    if (blocked) return setError(blocked);
    setError("");
    // Mesmo marco do lado de fora (ver patchTask em tarefas-view):
    // "Para aprovação" é quando a demanda sai da mão do time.
    if (value === "para_aprovacao" && draft.status !== "para_aprovacao") celebrateFrom(statusRef.current);
    setHistory(transitionStatusHistory(history, value, new Date().toISOString(), task?.assigneeId ?? null));
    updateField("status", value, { immediate: true });
  }

  async function runTimer(action: TimerAction) {
    if (action === "comecar") return changeStatus("em_criacao");
    const before = history;
    const next = pauseCreation(before, action === "pausar", new Date().toISOString());
    setHistory(next);
    if (preview && task) return onSaved({ ...task, statusHistory: next });
    const response = await fetch(`/api/tasks/${liveTaskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(actionPayload(action)),
    }).catch(() => null);
    if (!response?.ok) {
      setHistory(before);
      return setError(response ? await responseError(response, "salvar o tempo") : networkError("salvar o tempo"));
    }
    const saved = (await response.json()).task as Task;
    takeFromServer(saved, savedRef.current);
    setHistory(saved.statusHistory);
    onSaved(saved);
  }

  async function duplicate() {
    if (!liveTaskId || isDuplicating) return;
    if (preview && task) return onDuplicated({ ...task, id: crypto.randomUUID(), name: `${task.name} (cópia)`, comments: [] });
    setIsDuplicating(true);
    const response = await fetch(`/api/tasks/${liveTaskId}/duplicate`, { method: "POST" });
    setIsDuplicating(false);
    if (!response.ok) return setError(await responseError(response, "duplicar a tarefa"));
    onDuplicated((await response.json()).task);
  }

  async function addImageFiles(files: FileList | null) {
    if (!files || !files.length) return;
    setIsUploadingImage(true);
    setError("");
    try {
      for (const file of Array.from(files)) {
        const resized = await resizeImageFile(file);
        const formData = new FormData();
        formData.append("file", resized);
        let response: Response;
        try {
          response = await fetch("/api/uploads", { method: "POST", body: formData });
        } catch {
          throw new Error(networkError("enviar a imagem"));
        }
        if (!response.ok) throw new Error(await responseError(response, "enviar a imagem"));
        const { url } = (await response.json()) as { url: string };
        updateField("images", [...draftRef.current.images, url], { immediate: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar a imagem.");
    } finally {
      setIsUploadingImage(false);
    }
  }

  function removeImage(url: string) {
    updateField(
      "images",
      draftRef.current.images.filter((item) => item !== url),
      { immediate: true },
    );
  }

  // Restaurar pelo histórico troca o valor no servidor; o formulário aberto
  // precisa acompanhar, senão o próximo autosave regravaria o valor antigo.
  function applyRestored(restored: Task) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    pendingRef.current = false;
    change(draftFromTask(restored, defaultProjectId, currentUserId));
    savedRef.current = draftRef.current;
    setSections(parseDescription(restored.description));
    setSaveState("saved");
    setHistory(restored.statusHistory);
    onSaved(restored);
    if (!preview) void loadActivity(restored.id);
  }

  async function sendComment(mentionedMemberIds: string[], attachments: CommentAttachment[]): Promise<boolean> {
    if (!liveTaskId || (!commentText.trim() && !attachments.length)) return false;
    if (preview && task) {
      const comment = { id: crypto.randomUUID(), author: members.find((member) => member.id === currentUserId)?.name || "Você", authorMemberId: currentUserId, text: commentText.trim(), attachments, createdAt: new Date().toISOString() };
      setComments((current) => [...current, comment]);
      setCommentText("");
      onSaved({ ...task, comments: [...task.comments, comment] });
      return true;
    }
    setIsSendingComment(true);
    // O usuário está logado — assina o comentário com o nome dele, sem pedir.
    const response = await fetch(`/api/tasks/${liveTaskId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: commentText, mentionedMemberIds, attachments }),
    }).catch(() => null);
    setIsSendingComment(false);
    if (!response) {
      setError(networkError("enviar o comentário"));
      return false;
    }
    if (!response.ok) {
      setError(await responseError(response, "enviar o comentário"));
      return false;
    }
    // Aqui também: se a tarefa foi fechada durante o envio, o formulário já não está para limpar.
    if (draftKey) clearDraft(draftKey);
    setComments((await response.json()).task.comments.filter(isUserComment));
    setCommentText("");
    return true;
  }

  const assigneeOptions = members.filter((member) => member.active);
  const currentInactiveAssignee =
    task?.assigneeId && !assigneeOptions.some((member) => member.id === task.assigneeId)
      ? members.find((member) => member.id === task.assigneeId)
      : undefined;
  // Base UI's <Select.Value> só resolve o rótulo se o Root receber esse mapa —
  // sem isso ele exibe o value bruto (id) em vez do nome.
  const assigneeLabels: Record<string, string> = {
    [NO_ASSIGNEE]: "Sem responsável",
    ...Object.fromEntries(assigneeOptions.map((member) => [member.id, member.name])),
    ...(currentInactiveAssignee ? { [currentInactiveAssignee.id]: `${currentInactiveAssignee.name} (inativo)` } : {}),
  };
  const currentProject = projects.find((p) => p.id === draft.projectId);
  const projectLabels: Record<string, string> = Object.fromEntries(
    projects.map((project) => [project.id, project.name]),
  );
  const tagLabels = new Map([...formatTags, ...channelTags, ...categoryTags].map((tag) => [tag.id, tag.label]));
  function activityValue(field: string, value: unknown): string {
    const empty = value === null || value === undefined || value === "";
    if (field === "assigneeId") return empty ? "Sem responsável" : assigneeLabels[String(value)] || members.find((member) => member.id === value)?.name || "Pessoa removida";
    if (field === "dueDate") return empty ? "Sem prazo" : formatDueDate(String(value));
    if (field === "planId") return empty ? "Sem plano" : "Em um plano";
    if (field === "captacaoId") return empty ? "Sem pacote" : captacoes.find((pack) => pack.id === value)?.label || "Outro pacote";
    if (empty) return "Vazio";
    if (field === "projectId") return projectLabels[String(value)] || "Outro projeto";
    if (field === "status") return TASK_STATUSES.find((status) => status.value === value)?.label || String(value);
    if (field === "kind") return TASK_KINDS.find((kind) => kind.value === value)?.label || String(value);
    if (field === "seasonal") return value ? "Data fixa" : "Pode remanejar";
    if (field === "isAd") return value ? "É anúncio" : "Não é anúncio";
    if (field.endsWith("TagIds") && Array.isArray(value))
      return value.map((id) => tagLabels.get(String(id)) || (/^[0-9a-f-]{36}$/i.test(String(id)) ? "Etiqueta removida" : String(id))).join(", ") || "Vazio";
    if (field === "images" && typeof value === "number") return `${value} ${value === 1 ? "imagem" : "imagens"}`;
    return String(value);
  }

  // O mesmo critério do painel gerencial, mostrado para quem está com a tarefa
  // na mão: o gestor não deveria descobrir amanhã, no dashboard, uma falta que
  // dava pra resolver agora. Só numa tarefa que já existe — numa tarefa nova
  // tudo ainda está em branco por natureza e o aviso seria só barulho.
  const gaps = useMemo(
    () =>
      isEditing
        ? findTaskGaps(
            {
              status: draft.status,
              kind: draft.kind,
              driveLink: draft.driveLink,
              assigneeId: draft.assigneeId === NO_ASSIGNEE ? undefined : draft.assigneeId,
              dueDate: draft.dueDate,
              formatTagIds: draft.formatTagIds,
              channelTagIds: draft.channelTagIds,
            },
            [...formatTags, ...channelTags],
          )
        : [],
    [
      isEditing,
      draft.status,
      draft.kind,
      draft.driveLink,
      draft.assigneeId,
      draft.dueDate,
      draft.formatTagIds,
      draft.channelTagIds,
      formatTags,
      channelTags,
    ],
  );

  const previewEdits = useMemo(
    () => preview && task ? taskActivity(task.comments, task.id, new Map(members.map((member) => [member.id, member.name])), "full") : undefined,
    [preview, task, members],
  );

  return (
    <>
          <DialogHeader className="modal-head task-modal-head">
            {currentProject && (
              <Avatar
                name={currentProject.name}
                imageUrl={currentProject.avatarUrl}
                color={currentProject.avatarColor}
                size={34}
              />
            )}
            <DialogTitle className="sr-only">{draft.name || (isEditing ? "Editar tarefa" : "Nova tarefa")}</DialogTitle>
            <textarea
              ref={titleRef}
              className="meta-title-input"
              value={draft.name}
              onChange={(e) => updateField("name", e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              placeholder="Nome da tarefa"
              rows={1}
              required
              maxLength={140}
            />
            {canEdit ? (
              <span className="task-save-status" aria-live="polite">
                {saveState === "saving"
                  ? "Salvando..."
                  : saveState === "saved"
                    ? preview
                      ? "Salvo na prévia"
                      : "Salvo"
                    : saveState === "error"
                      ? "Erro ao salvar"
                      : ""}
              </span>
            ) : null}
            {isEditing && !preview ? (
              <button
                type="button"
                className="crm-icon"
                onClick={copyLink}
                title="Copiar link da tarefa"
                aria-label="Copiar link da tarefa"
              >
                {linkCopied ? <Check size={17} /> : <Share2 size={17} />}
              </button>
            ) : null}
            <button type="button" className="crm-icon task-panel-swap" onClick={swap} title={side ? "Abrir na tela grande" : "Abrir na lateral"} aria-label={side ? "Abrir na tela grande" : "Abrir na lateral"}>
              {side ? <Maximize2 size={17} key="tela" /> : <PanelRight size={17} key="lateral" />}
            </button>
            {isEditing && (
              <button
                className="activity-toggle"
                type="button"
                aria-expanded={showActivity}
                onClick={() => setShowActivity(!showActivity)}
              >
                <Activity size={16} />
                Atividade {comments.length > 0 && <b>{comments.length}</b>}
              </button>
            )}
          </DialogHeader>
          {isEditing && (
            <TaskPlayBand
              task={{ name: draft.name, status: draft.status, statusHistory: history }}
              canEdit={canEdit}
              onAction={(action) => void runTimer(action)}
            />
          )}
          <div className="modal-body task-modal-body">
            {error ? <div className="form-message">{error}</div> : null}
            {gaps.length ? (
              <div className="task-gaps" role="status">
                {gaps.map((gap) => (
                  <p className={`task-gap${gap.critical ? " is-critical" : ""}`} key={gap.type}>
                    <TriangleAlert size={13} strokeWidth={2.4} />
                    <span>
                      <strong>{gap.label}.</strong> {gap.message}
                    </span>
                  </p>
                ))}
              </div>
            ) : null}
            <div className="task-modal-split" data-activity={showActivity}>
              <div className="task-modal-pane-meta meta-rows">
                <h3>Detalhes</h3>
                <MetaRow icon={<Folder size={13} />} label="Projeto">
                  {fixedProject ? (
                    <span className="pc-fixed" title="Projeto fixo">
                      {fixedProject.name}
                    </span>
                  ) : (
                    <ProjectChoice
                      projects={projects}
                      value={draft.projectId}
                      choose={(value) => updateField("projectId", value, { immediate: true })}
                    />
                  )}
                </MetaRow>

                <MetaRow icon={<User size={13} />} label="Responsável">
                  <MemberChoice
                    members={members}
                    client={clientProduces ? projects.find((p) => p.id === draft.projectId) : undefined}
                    value={
                      clientProduces ? CLIENT_ASSIGNEE : draft.assigneeId === NO_ASSIGNEE ? null : draft.assigneeId
                    }
                    choose={(value) => setManualAssignee(value ?? NO_ASSIGNEE)}
                  />
                  {task?.assigneeSource === "captacao" && draft.assigneeSource === "captacao" ? (
                    <small className="meta-inheritance-hint">Herdado da edição da captação</small>
                  ) : null}
                </MetaRow>

                <div ref={statusRef}>
                  <TaskStatusControl
                    status={draft.status}
                    colors={colorByStatus}
                    onChange={changeStatus}
                  />
                </div>

                <MetaRow icon={<CalendarDays size={13} />} label="Entrega">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <TaskDatePicker
                      className="meta-date"
                      value={draft.dueDate}
                      onChange={(value) => updateField("dueDate", value, { immediate: true })}
                      placeholder="Sem prazo"
                    />
                    {/* O atraso é fato da data, não do status — por isso o aviso
                      mora ao lado do prazo e não na etapa. */}
                    {lateDays ? (
                      <span className="due-flag">
                        <TriangleAlert size={12} strokeWidth={2.4} />
                        atrasada há {lateDays} {lateDays === 1 ? "dia" : "dias"}
                      </span>
                    ) : null}
                  </div>
                </MetaRow>

                <TagPicker
                  readOnlyCatalog={preview}
                  kind="formato"
                  label="Tipo de peça"
                  catalog={catalogFor("formato")}
                  selectedIds={draft.formatTagIds}
                  onChange={(ids) => updateField("formatTagIds", ids, { immediate: true })}
                  onCatalogUpdate={onTagCreated}
                />
                <MetaRow icon={<Megaphone size={13} />} label="Anúncio" hint={<Hint about="a marcação de anúncio"><p>{AD_HINT}</p></Hint>}>
                  <label className="vz-switch piece-ad">
                    <input type="checkbox" role="switch" aria-label="É anúncio" checked={draft.isAd} disabled={!canEdit} onChange={(event) => updateField("isAd", event.target.checked, { immediate: true })} />
                    {draft.isAd ? "Sim" : "Não"}
                  </label>
                </MetaRow>
                <TagPicker
                  readOnlyCatalog={preview}
                  kind="canal"
                  label="Canal"
                  catalog={catalogFor("canal")}
                  selectedIds={draft.channelTagIds}
                  onChange={(ids) => updateField("channelTagIds", ids, { immediate: true })}
                  onCatalogUpdate={onTagCreated}
                />

                <MetaRow icon={<Link2 size={13} />} label="Link (Drive)">
                  <MaterialLink
                    key={draft.driveLink}
                    value={draft.driveLink}
                    canEdit={canEdit}
                    onSave={(url) => updateField("driveLink", url, { immediate: true })}
                  />
                </MetaRow>

                {isPlanItem && captacoes.length ? (
                  <MetaRow icon={<Package size={13} />} label="Pacote">
                    <ProjectSelect
                      label="Pacote"
                      disabled={!canEdit}
                      value={draft.captacaoId}
                      options={[{ value: NO_CAPTACAO, label: "Sem pacote" }, ...captacoes.map(c => ({ value: c.id, label: c.label }))]}
                      change={value => updateField("captacaoId", value, { immediate: true })}
                    />
                  </MetaRow>
                ) : null}

                {isPlanItem ? (
                  <TagPicker
                    readOnlyCatalog={preview}
                    kind="categoria"
                    label="Categoria"
                    catalog={catalogFor("categoria")}
                    selectedIds={draft.categoryTagIds}
                    onChange={(ids) => updateField("categoryTagIds", ids, { immediate: true })}
                    onCatalogUpdate={onTagCreated}
                  />
                ) : null}
              </div>

              <div className="task-modal-pane-desc">
                <div className="task-desc-head">
                  <span className="meta-row-label task-desc-label">
                    <AlignLeft size={13} /> Descrição
                  </span>
                  {canPickKind ? (
                    <div className="kind-toggle" role="group" aria-label="Tipo da tarefa">
                      {TASK_KINDS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={draft.kind === option.value ? "is-on" : ""}
                          aria-pressed={draft.kind === option.value}
                          disabled={!canEdit}
                          onClick={() => updateField("kind", option.value, { immediate: true })}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {canEdit && !preview ? (
                    <button
                      type="button"
                      className="task-desc-image-add"
                      onClick={() => imageInputRef.current?.click()}
                      disabled={isUploadingImage}
                      title="Adicionar imagem"
                    >
                      {isUploadingImage ? <Loader2 size={13} className="ai-spin" /> : <ImagePlus size={13} />} Imagem
                    </button>
                  ) : null}
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    hidden
                    onChange={(e) => {
                      addImageFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </div>
                {draft.images.length ? (
                  <div className="task-desc-images">
                    {draft.images.map((url) => (
                      <div className="task-desc-image" key={url}>
                        <a href={url} target="_blank" rel="noreferrer">
                          <Image unoptimized width={76} height={76} src={url} alt="Imagem da tarefa" />
                        </a>
                        {canEdit ? (
                          <button type="button" onClick={() => removeImage(url)} aria-label="Remover imagem">
                            <X size={11} />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                {/* TODA tarefa tem as mesmas seções, na mesma ordem — é o
                  padrão da casa, não markdown que alguém precisa lembrar de
                  digitar. Antes isso valia só pra item de plano, e a tarefa
                  avulsa caía num textarea solto; era a mesma descrição com
                  duas caras. Quem varia agora é o conjunto de blocos, pela
                  natureza da entrega (ver descriptionLayout). */}
                <div className="desc-doc">
                  {sections.livre.trim() ? (
                    <section className="desc-block">
                      <h4 className="desc-block-title">Anotações</h4>
                      <RichTextField
                        className="desc-block-text"
                        value={sections.livre}
                        disabled={!canEdit}
                        alwaysEditing
                        onChange={(value) => updateSection("livre", value)}
                        onError={setError}
                      />
                    </section>
                  ) : null}
                  {visibleSections.map((section) => (
                    <section className="desc-block" key={section.key}>
                      <h4 className="desc-block-title">{section.label}</h4>
                      {section.key === "referencia" ? (
                        <ReferenceField
                          value={sections.referencia}
                          disabled={!canEdit}
                          onChange={(value) => updateSection("referencia", value)}
                          onMoveText={(text, links) => updateSections({
                            direcionamento: [sectionsRef.current.direcionamento, `Fontes:\n${text}`].filter(Boolean).join("\n\n"),
                            referencia: links,
                          })}
                        />
                      ) : <RichTextField
                        className="desc-block-text"
                        value={sections[section.key]}
                        disabled={!canEdit}
                        // Texto de trabalho já abre pronto para digitar ou copiar.
                        alwaysEditing
                        onChange={(value) => updateSection(section.key, value)}
                        onError={setError}
                        placeholder={section.placeholder}
                        // Roteiro de vídeo aparece em cena, fala e lettering; o
                        // resto (carrossel, estático) segue como texto. Quem
                        // decide é o próprio roteiro escrito, não uma marcação
                        // extra que alguém teria que lembrar de ligar.
                        renderView={section.key === "roteiro" ? renderScriptView : undefined}
                      />}
                    </section>
                  ))}
                  {canEdit && hiddenSections.length ? (
                    <div className="desc-add-row">
                      {hiddenSections.map((section) => (
                        <button
                          key={section.key}
                          type="button"
                          className="desc-add-button"
                          onClick={() => setRevealed((current) => [...current, section.key])}
                        >
                          <Plus size={11} /> {section.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
              {isEditing ? (
                <aside hidden={!showActivity} className="task-activity-pane">
                  <TaskActivityPanel
                    activity={previewEdits ?? activity}
                    comments={comments}
                    members={members}
                    colors={colorByStatus}
                    label={activityValue}
                    onHistory={() => setShowHistory(true)}
                  >
                    {canEdit ? (
                      <MentionCommentForm
                        value={commentText}
                        onChange={setCommentText}
                        draftKey={draftKey}
                        members={members}
                        disabled={isSendingComment}
                        onSubmit={sendComment}
                      />
                    ) : null}
                  </TaskActivityPanel>
                </aside>
              ) : null}
            </div>
          </div>
          {isEditing && canEdit && allowDeleteAndDuplicate ? (
            <footer className="tk-foot">
              {allowDeleteAndDuplicate ? (
                <button type="button" className="pc-manage" onClick={duplicate} disabled={isDuplicating}>
                  <Copy size={16} /> {isDuplicating ? "Duplicando…" : "Duplicar"}
                </button>
              ) : null}
              {allowDeleteAndDuplicate && canDelete ? (
                <button type="button" className="pc-manage" data-danger onClick={remove}>
                  <Trash2 size={16} /> Excluir
                </button>
              ) : null}
              <button type="button" className="os-new" onClick={onClose}>
                Fechar
              </button>
            </footer>
          ) : null}
          {/* Dentro do conteúdo para ser um diálogo ANINHADO: fora dele, o Esc e o
            clique fora do histórico fechariam a tarefa junto. */}
          {showHistory && liveTaskId ? (
            <TaskHistoryDialog
              taskId={liveTaskId}
              labels={ACTIVITY_LABELS}
              formatValue={activityValue}
              canEdit={canEdit}
              previewEvents={previewEdits}
              onPreviewRestore={preview ? (payload) => { const next = savePreview(payload); if (next) applyRestored(next); } : undefined}
              onClose={() => setShowHistory(false)}
              onRestored={applyRestored}
            />
          ) : null}
      {ConfirmDialog}
    </>
  );
}

function materialAddress(value: string) {
  try {
    const href = value.includes("://") ? value : "https://" + value;
    const url = new URL(href);
    if (!["https:", "http:"].includes(url.protocol) || !url.hostname.includes(".")) return null;
    const label =
      url.hostname === "drive.google.com"
        ? url.pathname.includes("/folders/")
          ? "Pasta no Drive"
          : "Google Drive"
        : url.hostname.replace(/^www\./, "");
    return { href, label };
  } catch {
    return null;
  }
}

function MaterialLink({ value, canEdit, onSave }: { value: string; canEdit: boolean; onSave: (url: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(value);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const address = materialAddress(value);

  function commit() {
    const text = pending.trim();
    const next = materialAddress(text);
    if (text && !next) return setError("Confira o endereço do link.");
    setEditing(false);
    setError("");
    if (text !== value) onSave(next?.href ?? "");
  }

  if (editing || (!value && canEdit)) {
    return (
      <div className="material-link">
        <input
          type="url"
          aria-label="Link do material"
          placeholder="Cole o link aqui"
          autoFocus={editing}
          autoComplete="off"
          spellCheck={false}
          value={pending}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setError("");
            setPending(event.target.value);
          }}
          aria-invalid={!!error}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setPending(value);
              setEditing(false);
              setError("");
            }
          }}
        />
        {error && <small role="alert">{error}</small>}
      </div>
    );
  }

  return (
    <div className="material-link">
      {address ? (
        <>
          <a href={address.href} target="_blank" rel="noreferrer" title={value}>
            <span>{address.label}</span>
            <ExternalLink size={13} />
          </a>
          <button
            type="button"
            aria-label={copied ? "Link copiado" : "Copiar link"}
            title={copied ? "Link copiado" : "Copiar link"}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(address.href);
                setCopied(true);
                setError("");
                window.setTimeout(() => setCopied(false), 1600);
              } catch {
                setError("Não foi possível copiar o link.");
              }
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
        </>
      ) : (
        <span title={value}>{value || "Sem link"}</span>
      )}
      {canEdit && (
        <button
          type="button"
          aria-label="Editar link"
          title="Editar link"
          onClick={() => {
            setError("");
            setPending(value);
            setEditing(true);
          }}
        >
          <Pencil size={14} />
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
