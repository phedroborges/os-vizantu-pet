"use client";
import { CalendarDays, CircleDashed, Folder, Radio, Shapes, Trash2, UserRound, X } from "lucide-react";
import type { Member, Project, Tag, TaskStatus } from "@/lib/types";
import { TagGlyph } from "./tag-icon";
import { SingleChoice, TaskDatePicker, memberOptions, projectOptions, statusOptions, type TaskOption } from "./task-options";

const tagOptions = (tags: Tag[], kind: Tag["kind"]): TaskOption[] =>
  tags.filter((tag) => tag.kind === kind).map((tag) => ({ id: tag.id, label: tag.label, icon: <TagGlyph kind={kind} label={tag.label} size={16} /> }));

/** Barra que aparece quando há tarefas marcadas na lista. */
export function BulkBar({
  count,
  total,
  progress,
  projects,
  members,
  formats,
  channels,
  colors,
  canDelete,
  onProject,
  onChange,
  onDelete,
  onSelectAll,
  onClear,
}: {
  count: number;
  /** Quantas a lista tem com os filtros de agora, somando todas as páginas. */
  total: number;
  progress: number | null;
  /** Vazio dentro de um projeto ou plano: ali o cliente já está definido. */
  projects: Project[];
  members: Member[];
  formats: Tag[];
  channels: Tag[];
  colors: Map<TaskStatus, string>;
  canDelete: boolean;
  onProject: (id: string) => void;
  onChange: (payload: Record<string, unknown>) => void;
  onDelete: () => void;
  onSelectAll: () => void;
  onClear: () => void;
}) {
  const busy = progress !== null;
  function choice(title: string, icon: React.ReactNode, options: () => TaskOption[], choose: (id: string) => void) {
    return (
      <SingleChoice title={title} value="-" choose={choose} options={options} buttonClass="bulk-action" disabled={busy}>
        {icon}
        {title}
      </SingleChoice>
    );
  }
  return (
    <section className="bulk-bar" aria-label="Ações para as tarefas selecionadas" aria-busy={busy}>
      <p role="status">
        <strong>{busy ? `${progress} de ${count}` : count}</strong>
        {busy ? "Salvando" : count === 1 ? "selecionada" : "selecionadas"}
      </p>
      <div className="bulk-actions">
        {!busy && count < total && (
          <button type="button" className="bulk-action bulk-all" onClick={onSelectAll}>
            Selecionar todas ({total})
          </button>
        )}
        {projects.length > 0 && choice("Projeto", <Folder size={15} />, () => projectOptions(projects), onProject)}
        {choice("Status", <CircleDashed size={15} />, () => statusOptions(colors), (status) => onChange({ status }))}
        {choice(
          "Responsável",
          <UserRound size={15} />,
          () => [{ id: "", label: "Sem responsável", icon: <i><UserRound size={16} /></i> }, ...memberOptions(members)],
          (id) => onChange({ assigneeId: id || null, assigneeSource: "manual" }),
        )}
        {busy ? null : (
          <TaskDatePicker title="Prazo" value="" clearable className="bulk-action" onChange={(dueDate) => onChange({ dueDate })}>
            <CalendarDays size={15} />
            Prazo
          </TaskDatePicker>
        )}
        {choice("Tipo de peça", <Shapes size={15} />, () => tagOptions(formats, "formato"), (id) => onChange({ formatTagIds: [id] }))}
        {choice("Canal", <Radio size={15} />, () => tagOptions(channels, "canal"), (id) => onChange({ channelTagIds: [id] }))}
        {canDelete && (
          <button type="button" className="bulk-action bulk-delete" disabled={busy} onClick={onDelete}>
            <Trash2 size={15} />
            Excluir
          </button>
        )}
      </div>
      <button type="button" className="bulk-close" aria-label="Limpar seleção" title="Limpar seleção" disabled={busy} onClick={onClear}>
        <X size={17} />
      </button>
    </section>
  );
}
