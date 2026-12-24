"use client";

import Image from "next/image";

import {
  Activity,
  AlignLeft,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Folder,
  History,
  ImagePlus,
  Link2,
  Loader2,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  Share2,
  Trash2,
  TriangleAlert,
  User,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProjectSelect } from "./project-choice";
import { MetaRow } from "@/components/meta-row";
import { TagPicker } from "@/components/tag-picker";
import { CLIENT_ASSIGNEE } from "@/lib/assignee-inheritance";
import { ProjectChoice, MemberChoice } from "./task-options";
import { TaskStatusControl } from "@/components/task-status-control";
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
import { formatDateTime, overdueDays, todayIso } from "@/lib/dates";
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
import { MentionCommentForm } from "@/components/mention-comment-form";
import { TaskDatePicker } from "./task-options";
import { commentAuthor, isUserComment } from "@/lib/task-activity";
import { buildTimeline } from "@/lib/task-timeline";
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
const ACTIVITY_LABELS: Record<string, string> = {
  created: "Criação",
  name: "Título",
  projectId: "Projeto",
  assigneeId: "Responsável",
  status: "Status",
  dueDate: "Entrega",
  seasonal: "Data fixa",
  kind: "Tipo",
  description: "Descrição",
  driveLink: "Link do Drive",
  formatTagIds: "Formato",
  channelTagIds: "Canal",
  categoryTagIds: "Categoria",
  planId: "Plano",
  captacaoId: "Pacote",
  sequenceOrder: "Ordem",
  images: "Imagens",
};

function renderCommentText(text: string, members: Member[]) {
  const names = members.map((member) => member.name).toSorted((a, b) => b.length - a.length);
  if (!names.length) return text;
  const pattern = new RegExp(
    `(@(?:${names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`,
    "g",
  );
  return text.split(pattern).map((part, index) =>
    part.startsWith("@") && names.includes(part.slice(1)) ? (
      <mark className="comment-mention" key={index}>
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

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
    images: draft.images,
    driveLink: draft.driveLink,
    formatTagIds: draft.formatTagIds,
    channelTagIds: draft.channelTagIds,
    categoryTagIds: draft.categoryTagIds,
    status: draft.status,
  };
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
  osTask = false,
  currentUserId,
  onClose,
  onSaved,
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
  osTask?: boolean;
  currentUserId: string;
  onClose: () => void;
  onSaved: (task: Task) => void;
  onDeleted: (id: string) => void;
  onDuplicated: (task: Task) => void;
  onTagCreated: (tag: Tag) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFromTask(task, defaultProjectId, currentUserId));
  const [sections, setSections] = useState(() => parseDescription(task?.description));
  // Blocos de conteúdo que uma tarefa de marca não mostra por padrão e alguém
  // pediu pra abrir. Vive só enquanto o modal está aberto: ao reabrir, o que
  // tiver texto continua aparecendo sozinho (ver descriptionLayout).
  const [revealed, setRevealed] = useState<DescriptionSectionKey[]>([]);
  const [liveTaskId, setLiveTaskId] = useState(task?.id);
  const [statusHistory, setStatusHistory] = useState(task?.statusHistory ?? []);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [commentText, setCommentText] = useState("");
  const [comments, setComments] = useState((task?.comments || []).filter(isUserComment));
  const [isSendingComment, setIsSendingComment] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [error, setError] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [activity, setActivity] = useState<TaskActivityEvent[]>([]);
  const [showActivity, setShowActivity] = useState(!osTask);
  const [showHistory, setShowHistory] = useState(false);
  // Grupos de edições menores que a pessoa abriu na linha do tempo.
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const { confirm, ConfirmDialog } = useConfirm();

  // Refs (não state) pra evitar corrida entre o autosave debounced e uma
  // criação/atualização ainda em andamento — persist() sempre lê o valor
  // atual daqui, nunca um closure velho.
  const liveTaskIdRef = useRef(task?.id);
  const inFlightRef = useRef(false);
  const pendingRef = useRef<Draft | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
  // preenchidos, atualiza dali em diante. Se uma chamada já estiver em voo
  // quando outra edição chega, guarda só a mais recente pra rodar assim que
  // a primeira terminar (nunca perde uma edição, nunca dispara 2 ao mesmo
  // tempo).
  async function persist(current: Draft) {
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
      pendingRef.current = current;
      return;
    }
    inFlightRef.current = true;
    setSaveState("saving");
    try {
      if (preview && task) {
        onSaved({ ...task, ...buildPayload(current), updatedAt: new Date().toISOString() } as Task);
        setError("");
        setSaveState("saved");
        return;
      }
      const isCreate = !liveTaskIdRef.current;
      const response = await fetch(isCreate ? "/api/tasks" : `/api/tasks/${liveTaskIdRef.current}`, {
        method: isCreate ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(current)),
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
      setStatusHistory(result.task.statusHistory);
      setSaveState("saved");
      onSaved(result.task);
      void loadActivity(result.task.id);
    } catch {
      setSaveState("error");
      setError(networkError("salvar a tarefa"));
    } finally {
      inFlightRef.current = false;
      if (pendingRef.current) {
        const next = pendingRef.current;
        pendingRef.current = null;
        persist(next);
      }
    }
  }

  // `immediate`: pra escolhas discretas (select, data, tags) — salva na hora.
  // Sem isso: debounce, pra não disparar um PATCH a cada tecla digitada.
  function updateField<K extends keyof Draft>(key: K, value: Draft[K], options?: { immediate?: boolean }) {
    const next = { ...draft, [key]: value };
    setDraft(next);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (options?.immediate) {
      persist(next);
    } else {
      debounceRef.current = setTimeout(() => persist(next), AUTOSAVE_DEBOUNCE_MS);
    }
  }

  function setManualAssignee(value: string) {
    const next = { ...draft, assigneeId: value, assigneeSource: "manual" as const };
    setDraft(next);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    persist(next);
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
    const next = { ...sections, [key]: value };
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
    const response = await fetch(`/api/tasks/${liveTaskId}`, { method: "DELETE" });
    if (!response.ok) return setError(await responseError(response, "excluir a tarefa"));
    onDeleted(liveTaskId);
  }

  async function duplicate() {
    if (!liveTaskId || isDuplicating) return;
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
        updateField("images", [...draft.images, (await response.json()).url], { immediate: true });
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
      draft.images.filter((item) => item !== url),
      { immediate: true },
    );
  }

  // Restaurar pelo histórico troca o valor no servidor; o formulário aberto
  // precisa acompanhar, senão o próximo autosave regravaria o valor antigo.
  function applyRestored(restored: Task) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    pendingRef.current = null;
    setDraft(draftFromTask(restored, defaultProjectId, currentUserId));
    setSections(parseDescription(restored.description));
    setStatusHistory(restored.statusHistory);
    setSaveState("saved");
    onSaved(restored);
    void loadActivity(restored.id);
  }

  async function sendComment(mentionedMemberIds: string[], attachments: CommentAttachment[]): Promise<boolean> {
    if (!liveTaskId || (!commentText.trim() && !attachments.length)) return false;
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
    if (value === null || value === undefined || value === "") return "vazio";
    if (field === "projectId") return projectLabels[String(value)] || "Projeto";
    if (field === "assigneeId") return assigneeLabels[String(value)] || "Sem responsável";
    if (field === "status") return TASK_STATUSES.find((status) => status.value === value)?.label || String(value);
    if (field === "seasonal") return value ? "Data fixa" : "Pode remanejar";
    if (field.endsWith("TagIds") && Array.isArray(value))
      return value.map((id) => tagLabels.get(String(id)) || String(id)).join(", ") || "vazio";
    if (field === "images" && typeof value === "number") return `${value} ${value === 1 ? "imagem" : "imagens"}`;
    const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : JSON.stringify(value);
    return text.length > 70 ? `${text.slice(0, 67)}…` : text;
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

  const timeline = useMemo(() => buildTimeline(activity, comments), [activity, comments]);

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          className={`${osTask ? "os-task-detail" : "!max-w-[1220px] w-[calc(100%-2rem)] max-h-[min(900px,calc(100vh-3rem))]"} flex flex-col gap-0 overflow-hidden p-0`}
          showCloseButton
        >
          <DialogHeader className="modal-head task-modal-head">
            {osTask && currentProject && (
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
                className="icon-button"
                onClick={() => setShowHistory(true)}
                title="Histórico de edições (ver e restaurar)"
                aria-label="Histórico de edições"
              >
                <History size={14} />
              </button>
            ) : null}
            {isEditing && !preview ? (
              <button
                type="button"
                className="icon-button"
                onClick={copyLink}
                title="Copiar link da tarefa"
                aria-label="Copiar link da tarefa"
              >
                {linkCopied ? <Check size={14} /> : <Share2 size={14} />}
              </button>
            ) : null}
            {osTask && isEditing && (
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
                {osTask && <h3>Detalhes</h3>}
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
                    statusHistory={statusHistory}
                    colors={colorByStatus}
                    canStart={canEdit}
                    onChange={(value) => {
                      const blocked = approvalBlock(approvalFields({ ...draft, status: value }), approvalFields(draft));
                      if (blocked) return setError(blocked);
                      setError("");
                      // Mesmo marco do lado de fora (ver patchTask em tarefas-view):
                      // "Para aprovação" é quando a demanda sai da mão do time.
                      if (value === "para_aprovacao" && draft.status !== "para_aprovacao")
                        celebrateFrom(statusRef.current);
                      updateField("status", value, { immediate: true });
                    }}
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
                  label="Formato"
                  catalog={catalogFor("formato")}
                  selectedIds={draft.formatTagIds}
                  onChange={(ids) => updateField("formatTagIds", ids, { immediate: true })}
                  onCatalogUpdate={onTagCreated}
                />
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
                      <RichTextField
                        className="desc-block-text"
                        value={sections[section.key]}
                        disabled={!canEdit}
                        // Texto de trabalho já abre pronto para digitar ou copiar.
                        // A referência conserva a prévia clicável do endereço.
                        alwaysEditing={section.key !== "referencia"}
                        onChange={(value) => updateSection(section.key, value)}
                        onError={setError}
                        placeholder={section.placeholder}
                        // Roteiro de vídeo aparece em cena, fala e lettering; o
                        // resto (carrossel, estático) segue como texto. Quem
                        // decide é o próprio roteiro escrito, não uma marcação
                        // extra que alguém teria que lembrar de ligar.
                        renderView={section.key === "roteiro" ? renderScriptView : undefined}
                      />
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
                  <div className="task-activity-head">
                    <Activity size={15} />
                    <div>
                      <strong>Atividade</strong>
                      <span>Etapas, responsáveis, prazos e comentários</span>
                    </div>
                    {!preview && (
                      <button type="button" className="task-activity-all" onClick={() => setShowHistory(true)}>
                        <History size={11} /> Histórico completo
                      </button>
                    )}
                  </div>
                  <div className="task-activity-list" aria-live="polite">
                    {timeline.length ? (
                      timeline.map((item) =>
                        item.kind === "event" ? (
                          <article key={item.id} className="task-activity-item">
                            <i />
                            {item.event.fieldKey === "created" ? (
                              <div>
                                <strong>{item.event.actorName}</strong>
                                <p>criou a tarefa</p>
                                <small>{formatDateTime(item.event.createdAt)}</small>
                              </div>
                            ) : (
                              <div>
                                <strong>{item.event.actorName}</strong>
                                <p>
                                  alterou <b>{ACTIVITY_LABELS[item.event.fieldKey] || item.event.fieldKey}</b>
                                </p>
                                <span className="task-activity-change">
                                  <del>{activityValue(item.event.fieldKey, item.event.oldValue)}</del>
                                  <em>→</em>
                                  <ins>{activityValue(item.event.fieldKey, item.event.newValue)}</ins>
                                </span>
                                <small>{formatDateTime(item.event.createdAt)}</small>
                              </div>
                            )}
                          </article>
                        ) : item.kind === "minor" ? (
                          // Texto, tags, link: fica tudo registrado, mas recolhido. O
                          // valor de cada edição mora no histórico completo.
                          <article
                            key={item.id}
                            className={`task-activity-item task-activity-minor${openGroups.includes(item.id) ? " is-open" : ""}`}
                          >
                            <i />
                            <div>
                              <button
                                type="button"
                                className="task-activity-minor__toggle"
                                aria-expanded={openGroups.includes(item.id)}
                                onClick={() =>
                                  setOpenGroups((current) =>
                                    current.includes(item.id)
                                      ? current.filter((id) => id !== item.id)
                                      : [...current, item.id],
                                  )
                                }
                              >
                                <b>
                                  +{item.events.length} {item.events.length === 1 ? "mudança" : "mudanças"}
                                </b>
                                <span>
                                  {[
                                    ...new Set(
                                      item.events.map((event) => ACTIVITY_LABELS[event.fieldKey] || event.fieldKey),
                                    ),
                                  ].join(", ")}
                                </span>
                                <ChevronDown size={11} />
                              </button>
                              <small>
                                {[...new Set(item.events.map((event) => event.actorName))].join(", ")} ·{" "}
                                {formatDateTime(item.createdAt)}
                              </small>
                              {openGroups.includes(item.id) ? (
                                <ul className="task-activity-minor__list">
                                  {item.events.slice(0, 40).map((event) => (
                                    <li key={event.id}>
                                      <b>{ACTIVITY_LABELS[event.fieldKey] || event.fieldKey}</b>
                                      <span>
                                        {event.actorName} · {formatDateTime(event.createdAt)}
                                      </span>
                                    </li>
                                  ))}
                                  <li>
                                    <button type="button" onClick={() => setShowHistory(true)}>
                                      {item.events.length > 40
                                        ? `Ver as ${item.events.length} no histórico completo`
                                        : "Ver o antes e o depois no histórico completo"}
                                    </button>
                                  </li>
                                </ul>
                              ) : null}
                            </div>
                          </article>
                        ) : (
                          <article key={item.id} className="task-comment-event">
                            <Avatar
                              name={commentAuthor(item.comment)}
                              imageUrl={members.find((member) => member.id === item.comment.authorMemberId)?.avatarUrl}
                              size={27}
                            />
                            <div>
                              <span>
                                <strong>{commentAuthor(item.comment)}</strong>
                                <small>{formatDateTime(item.comment.createdAt)}</small>
                              </span>
                              {item.comment.text ? <p>{renderCommentText(item.comment.text, members)}</p> : null}
                              {item.comment.attachments?.length ? (
                                <div className="comment-attachments">
                                  {item.comment.attachments.map((attachment) =>
                                    attachment.type === "image" ? (
                                      <a
                                        key={attachment.url}
                                        className="comment-attachment is-image"
                                        href={attachment.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        title="Abrir imagem"
                                      >
                                        <Image
                                          unoptimized
                                          width={92}
                                          height={92}
                                          src={attachment.url}
                                          alt="Imagem do comentário"
                                        />
                                      </a>
                                    ) : (
                                      <audio
                                        key={attachment.url}
                                        className="comment-attachment is-audio"
                                        controls
                                        preload="metadata"
                                        src={attachment.url}
                                      />
                                    ),
                                  )}
                                </div>
                              ) : null}
                            </div>
                          </article>
                        ),
                      )
                    ) : (
                      <p className="task-activity-empty">A atividade desta tarefa aparecerá aqui.</p>
                    )}
                  </div>
                  {!preview && canEdit ? (
                    <div className="task-activity-composer">
                      <div>
                        <MessageCircle size={13} />
                        <strong>Novo comentário</strong>
                      </div>
                      <MentionCommentForm
                        value={commentText}
                        onChange={setCommentText}
                        members={members}
                        disabled={isSendingComment}
                        onSubmit={sendComment}
                      />
                    </div>
                  ) : null}
                </aside>
              ) : null}
            </div>
          </div>
          {(!osTask || (!preview && isEditing && canEdit && allowDeleteAndDuplicate)) && (
            <footer className="modal-actions">
              {!preview && isEditing && canEdit && allowDeleteAndDuplicate ? (
                <div style={{ display: "flex", gap: 8 }}>
                  {canDelete ? (
                    <button type="button" className="danger-button" onClick={remove}>
                      <Trash2 size={13} /> Excluir
                    </button>
                  ) : null}
                  <button type="button" className="secondary-button" onClick={duplicate} disabled={isDuplicating}>
                    <Copy size={13} /> {isDuplicating ? "Duplicando..." : "Duplicar"}
                  </button>
                </div>
              ) : (
                <span />
              )}
              <button type="button" className="secondary-button" onClick={onClose}>
                Fechar
              </button>
            </footer>
          )}
          {/* Dentro do conteúdo para ser um diálogo ANINHADO: fora dele, o Esc e o
            clique fora do histórico fechariam a tarefa junto. */}
          {showHistory && liveTaskId ? (
            <TaskHistoryDialog
              taskId={liveTaskId}
              labels={ACTIVITY_LABELS}
              formatValue={activityValue}
              canEdit={canEdit}
              onClose={() => setShowHistory(false)}
              onRestored={applyRestored}
            />
          ) : null}
        </DialogContent>
      </Dialog>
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
