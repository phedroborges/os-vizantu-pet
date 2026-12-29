"use client";

import { ProjectChoice, MemberChoice, StatusChoice } from "./task-options";
import { Megaphone, Radio, Shapes } from "lucide-react";
import { AD_HINT } from "@/lib/piece-types";
import { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

import { TaskDatePicker } from "./task-options";
import { TagPickerPopover } from "@/components/tag-picker";
import { responseError } from "@/lib/request-error";
import { emptySections, serializeDescription } from "@/lib/description-sections";
import { todayIso } from "@/lib/dates";
import { approvalBlock } from "@/lib/task-readiness";
import { TASK_KINDS } from "@/lib/types";
import type { Member, Project, StatusColor, Tag, Task, TaskKind, TaskStatus } from "@/lib/types";

// Criação rápida: nome e descrição no centro, todo o resto como pílulas
// compactas embaixo — nada de linha rotulada por campo. Cada pílula mostra o
// rótulo quando vazia e o valor quando preenchida, então dá pra criar só com
// o nome e o projeto (Enter) ou detalhar sem sair do mesmo lugar.
export function QuickTaskModal({
  projects,
  members,
  formatTags,
  channelTags,
  statusColors,
  fixedProject,
  plan,
  defaultProjectId,
  initialDueDate,
  preview = false,
  currentUserId,
  onClose,
  onCreated,
  onTagCreated,
}: {
  projects: Project[];
  members: Member[];
  formatTags: Tag[];
  channelTags: Tag[];
  statusColors: StatusColor[];
  fixedProject?: Project;
  plan?: import("@/lib/types").Plan;
  defaultProjectId: string;
  initialDueDate?: string;
  preview?: boolean;
  currentUserId: string;
  onClose: () => void;
  onCreated: (task: Task) => void;
  onTagCreated: (tag: Tag) => void;
}) {
  const [name, setName] = useState("");
  // O que se escreve aqui é o Direcionamento da tarefa, não um texto solto: a
  // descrição tem uma estrutura só em todo lugar do app, e a criação rápida
  // preenche o primeiro bloco dela. Assim a tarefa já nasce no formato em que
  // o modal completo vai abrir, em vez de virar um bloco "Anotações" avulso.
  const [direcionamento, setDirecionamento] = useState("");
  // Toda tarefa nasce em "tarefa": direcionamento e referência. Quem está
  // criando um conteúdo diz aqui, e aí a descrição ganha roteiro e legenda no
  // modal completo. É a única pergunta que o app não tem como responder
  // sozinho — dentro de um plano, o plano já responde.
  const [kind, setKind] = useState<TaskKind>(plan?.kind === "content" ? "conteudo" : "tarefa");
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [projectOpen, setProjectOpen] = useState(false);
  const [assigneeId, setAssigneeId] = useState(currentUserId || "");
  const [status, setStatus] = useState<TaskStatus>("rascunho");
  const [dueDate, setDueDate] = useState(initialDueDate ?? (plan ? "" : todayIso()));
  const [formatTagIds, setFormatTagIds] = useState<string[]>([]);
  const [channelTagIds, setChannelTagIds] = useState<string[]>([]);
  const [isAd, setIsAd] = useState(plan?.track === "paid");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const nameRef = useRef<HTMLTextAreaElement>(null);

  const colorByStatus = useMemo(() => new Map(statusColors.map((s) => [s.status, s.color])), [statusColors]);
  const project = projects.find((p) => p.id === projectId);
  async function create() {
    if (!name.trim()) return setError("Informe o nome da tarefa.");
    if (isSaving) return;
    if (plan?.kind === "content" && !formatTagIds.length) return setError("Escolha o tipo de peça.");
    if (!project) {
      setProjectOpen(true);
      return setError("Selecione um projeto.");
    }
    setError("");
    setIsSaving(true);
    const payload = {
      projectId,
      planId: plan?.id,
      name,
      kind,
      description: direcionamento.trim()
        ? serializeDescription({ ...emptySections(), direcionamento: direcionamento.trim() })
        : "",
      assigneeId: assigneeId || undefined,
      status,
      dueDate: dueDate || undefined,
      formatTagIds,
      isAd,
      channelTagIds,
    };
    const blocked = approvalBlock({ ...payload, planKind: plan?.kind });
    if (blocked) {
      setIsSaving(false);
      return setError(`${blocked} Crie como rascunho e complete na tarefa.`);
    }
    try {
      if (preview) {
        const now = new Date().toISOString();
        onCreated({
          ...payload,
          planKind: plan?.kind,
          id: crypto.randomUUID(),
          images: [],
          lists: [],
          statusHistory: [],
          comments: [],
          categoryTagIds: [],
          createdAt: now,
          updatedAt: now,
          createdBy: currentUserId,
        });
        return;
      }
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) return setError(await responseError(response, "criar a tarefa"));
      onCreated((await response.json()).task);
    } catch {
      setError("Não foi possível criar a tarefa. Confira a conexão e tente de novo.");
    } finally {
      setIsSaving(false);
    }
  }

  // Enter cria (é o caminho de 90% dos casos); Shift+Enter quebra linha na
  // descrição; Cmd/Ctrl+Enter cria de qualquer campo.
  function onKeyDown(event: React.KeyboardEvent) {
    if (!event.defaultPrevented && event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      create();
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="os-create !max-w-[600px] w-[calc(100%-2rem)] p-0 gap-0 overflow-hidden"
        showCloseButton
        onKeyDown={onKeyDown}
      >
        <DialogTitle className="os-create-title">
          {plan?.kind === "content" ? "Novo conteúdo" : "Nova tarefa"}
          <span>.</span>
        </DialogTitle>

        <div className="qt-head">
          {fixedProject ? (
            <span className="pc-fixed" title="Projeto fixo">
              {fixedProject.name}
            </span>
          ) : (
            <ProjectChoice
              projects={projects}
              buttonClass="qt-chip qt-chip-project"
              value={projectId}
              choose={(id) => {
                setProjectId(id);
                setError("");
              }}
              open={projectOpen}
              onOpenChange={setProjectOpen}
            />
          )}
          {plan?.kind !== "content" && (
            <div className="kind-toggle" role="group" aria-label="Tipo da tarefa">
              {TASK_KINDS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={kind === option.value ? "is-on" : ""}
                  aria-pressed={kind === option.value}
                  onClick={() => setKind(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="qt-body">
          <textarea
            ref={nameRef}
            autoFocus
            className="qt-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                create();
              }
            }}
            aria-label="Nome da tarefa"
            placeholder="Nome da tarefa"
            rows={1}
            maxLength={140}
          />
          <textarea
            className="qt-desc"
            value={direcionamento}
            onChange={(e) => setDirecionamento(e.target.value)}
            aria-label="Direcionamento"
            placeholder="O que precisa ser feito? (opcional)"
            rows={3}
            maxLength={4000}
          />
          {error ? (
            <div className="form-message" style={{ marginTop: 10 }}>
              {error}
            </div>
          ) : null}
        </div>

        <div className="qt-chips">
          <StatusChoice buttonClass="qt-chip qt-chip-status" value={status} colors={colorByStatus} choose={setStatus} />
          <MemberChoice
            members={members}
            value={assigneeId}
            choose={(id) => setAssigneeId(id ?? "")}
            buttonClass="qt-chip"
          />
          {/* Prazo */}
          <TaskDatePicker className="qt-chip qt-chip-date" value={dueDate} onChange={setDueDate} placeholder="Prazo" />

          {/* Tipo de peça */}
          <TagPickerPopover
            readOnlyCatalog={preview}
            kind="formato"
            catalog={formatTags}
            selectedIds={formatTagIds}
            onChange={setFormatTagIds}
            onCatalogUpdate={onTagCreated}
            triggerClassName={`qt-chip ${formatTagIds.length ? "filled" : ""}`}
            trigger={
              <>
                <Shapes size={12} />
                {formatTagIds.length
                  ? formatTags
                      .filter((t) => formatTagIds.includes(t.id))
                      .map((t) => t.label)
                      .join(", ")
                  : "Tipo de peça"}
              </>
            }
          />

          <button type="button" className={`qt-chip ${isAd ? "filled" : ""}`} aria-pressed={isAd} title={AD_HINT} onClick={() => setIsAd(!isAd)}>
            <Megaphone size={12} />
            {isAd ? "É anúncio" : "Anúncio"}
          </button>

          {/* Canal */}
          <TagPickerPopover
            readOnlyCatalog={preview}
            kind="canal"
            catalog={channelTags}
            selectedIds={channelTagIds}
            onChange={setChannelTagIds}
            onCatalogUpdate={onTagCreated}
            triggerClassName={`qt-chip ${channelTagIds.length ? "filled" : ""}`}
            trigger={
              <>
                <Radio size={12} />
                {channelTagIds.length
                  ? channelTags
                      .filter((t) => channelTagIds.includes(t.id))
                      .map((t) => t.label)
                      .join(", ")
                  : "Canal"}
              </>
            }
          />
        </div>

        <footer className="qt-footer">
          <span className="qt-hint">
            {preview ? "Prévia local · Dados temporários" : "Enter para criar · Esc para fechar"}
          </span>
          <button type="button" className="primary-button" onClick={create} disabled={isSaving || !name.trim()}>
            {isSaving ? "Criando..." : plan?.kind === "content" ? "Criar conteúdo" : "Criar tarefa"}
          </button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
