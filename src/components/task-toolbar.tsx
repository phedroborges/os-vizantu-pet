"use client";

import {
  UserRound,
  Settings2,
  SlidersHorizontal,
  X,
  Folders,
  List,
  Shapes,
  CircleDot,
  CircleDashed,
  Clock3,
  Megaphone,
} from "lucide-react";
import { CompletionMark } from "@/components/project-controls";
import { useState } from "react";
import { TagGlyph } from "@/components/tag-icon";
import { ChoiceList, MenuTitle, projectOptions, memberOptions, statusOptions, type TaskOption } from "./task-options";
import { statusColorMap } from "./status-tag";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button, Check, IconButton, SearchInput, Toolbar } from "@/components/vz";
import { StatusColorPicker } from "@/components/status-color-picker";
import { DATE_FORMATS, type DateFormatKey } from "@/lib/date-format";
import { TASK_COLUMNS, TASK_LIST_KINDS, TASK_STATUSES, type StatusColor, type TaskColumnKey } from "@/lib/types";
import { AD_FILTER, NO_FORMAT_FILTER, type SavedTaskFilters, type TaskView } from "@/lib/preferences";
import type { Member, Project, Tag } from "@/lib/types";

export type TaskFilters = SavedTaskFilters & { showFinalized: boolean };

function FilterBrowser({
  filters,
  onFiltersChange,
  projects,
  members,
  formatTags,
  statusColors,
  reset,
  close,
}: Pick<
  Parameters<typeof TaskToolbar>[0],
  "filters" | "onFiltersChange" | "projects" | "members" | "formatTags" | "statusColors"
> & { reset: () => void; close: () => void }) {
  const [field, setField] = useState<
    keyof SavedTaskFilters & ("projectIds" | "assigneeIds" | "statuses" | "formatIds" | "lists")
  >(projects.length ? "projectIds" : "assigneeIds");
  const groups = (
    [
      { key: "projectIds", title: "Projeto", Icon: Folders, options: () => projectOptions(projects) },
      { key: "assigneeIds", title: "Responsável", Icon: UserRound, options: () => memberOptions(members) },
      {
        key: "statuses",
        title: "Status",
        Icon: CircleDot,
        options: () => [
          { id: "atrasada", label: "Atrasada", group: "Prazo", icon: <Clock3 size={15} /> },
          ...statusOptions(statusColorMap(statusColors)),
        ],
      },
      {
        key: "formatIds",
        title: "Tipo de peça",
        Icon: Shapes,
        options: () => [
          ...formatTags.map((tag) => ({ id: tag.id, label: tag.label, icon: <TagGlyph kind="formato" label={tag.label} size={16} /> })),
          { id: NO_FORMAT_FILTER, label: "Sem tipo", icon: <CircleDashed size={16} /> },
          { id: AD_FILTER, label: "É anúncio", icon: <Megaphone size={16} /> },
        ],
      },
      {
        key: "lists",
        title: "Lista",
        Icon: List,
        options: () => TASK_LIST_KINDS.map((l) => ({ id: l.value, label: l.label })),
      },
    ] as const
  ).filter((g) => projects.length || g.key !== "projectIds");
  const group = groups.find((g) => g.key === field)!;
  const selected: string[] = filters[field];
  const options: TaskOption[] = group.options();
  return (
    <>
      <MenuTitle title="Filtros" close={close} />
      <div className="choice-browser">
        <nav aria-label="Filtrar por">
          {groups.map(({ key, title, Icon }) => (
            <button type="button" key={key} aria-pressed={field === key} onClick={() => setField(key)}>
              <Icon size={15} />
              {title}
              {filters[key].length > 0 && <b>{filters[key].length}</b>}
            </button>
          ))}
        </nav>
        <ChoiceList
          many
          key={field}
          title={group.title}
          selected={selected}
          options={options}
          choose={(id) =>
            onFiltersChange({ [field]: selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id] })
          }
        />
      </div>
      <footer className="choice-foot">
        <button
          type="button"
          aria-pressed={filters.showFinalized}
          onClick={() => onFiltersChange({ showFinalized: !filters.showFinalized })}
        >
          <CompletionMark done={filters.showFinalized} filled />Incluir finalizadas e descartadas
        </button>
        <button type="button" onClick={reset} disabled={!countActiveFilters(filters)}>
          Limpar filtros
        </button>
      </footer>
    </>
  );
}
export function countActiveFilters(filters: TaskFilters): number {
  // A busca não conta: ela já está visível na barra, com o texto à mostra.
  // "Mostrar finalizadas e descartadas" conta, porque muda o que aparece e fica escondido.
  return (
    filters.projectIds.length +
    filters.assigneeIds.length +
    filters.statuses.length +
    filters.lists.length +
    filters.formatIds.length +
    (filters.showFinalized ? 1 : 0)
  );
}

export function TaskToolbar({
  filters,
  onFiltersChange,
  projects,
  members,
  formatTags,
  view,
  currentUserId,
  visibleColumns,
  onToggleColumn,
  dateFormat,
  onDateFormatChange,
  statusColors,
  onStatusColorsSaved,
  canEditStatusColors = false,
}: {
  filters: TaskFilters;
  onFiltersChange: (next: Partial<TaskFilters>) => void;
  projects: Project[];
  members: Member[];
  formatTags: Tag[];
  view: TaskView;
  currentUserId?: string;
  visibleColumns: TaskColumnKey[];
  onToggleColumn: (key: TaskColumnKey) => void;
  dateFormat: DateFormatKey;
  onDateFormatChange: (format: DateFormatKey) => void;
  statusColors: StatusColor[];
  onStatusColorsSaved: (colors: StatusColor[]) => void;
  // Cor de status é padrão do time, não gosto de quem olha: só o dono muda.
  // O resto deste menu (formato de data, colunas) é preferência de cada um.
  canEditStatusColors?: boolean;
}) {
  const [menu, setMenu] = useState("");
  const activeCount = countActiveFilters(filters);

  const mine = !!currentUserId && filters.assigneeIds.length === 1 && filters.assigneeIds[0] === currentUserId;
  const chips = [
    ...filters.projectIds.map((id) => ({
      label: projects.find((p) => p.id === id)?.name ?? "Projeto",
      clear: () => onFiltersChange({ projectIds: filters.projectIds.filter((i) => i !== id) }),
    })),
    ...filters.assigneeIds.map((id) => ({
      label: members.find((m) => m.id === id)?.name ?? "Responsável",
      clear: () => onFiltersChange({ assigneeIds: filters.assigneeIds.filter((i) => i !== id) }),
    })),
    ...filters.statuses.map((id) => ({
      label: TASK_STATUSES.find((s) => s.value === id)?.label ?? "Atrasada",
      clear: () => onFiltersChange({ statuses: filters.statuses.filter((i) => i !== id) }),
    })),
    ...filters.formatIds.map((id) => ({
      label: id === AD_FILTER ? "É anúncio" : formatTags.find((t) => t.id === id)?.label ?? "Sem tipo",
      clear: () => onFiltersChange({ formatIds: filters.formatIds.filter((i) => i !== id) }),
    })),
    ...filters.lists.map((id) => ({
      label: TASK_LIST_KINDS.find((l) => l.value === id)?.label ?? "Lista",
      clear: () => onFiltersChange({ lists: filters.lists.filter((i) => i !== id) }),
    })),
    ...(filters.showFinalized
      ? [{ label: "Inclui finalizadas e descartadas", clear: () => onFiltersChange({ showFinalized: false }) }]
      : []),
  ];
  const reset = () =>
    onFiltersChange({ projectIds: [], assigneeIds: [], statuses: [], lists: [], formatIds: [], showFinalized: false });
  return (
    <>
      <Toolbar className="task-toolbar">
        <div className="vz-toolbar__search">
          <SearchInput
            value={filters.query}
            onChange={(e) => onFiltersChange({ query: e.target.value })}
            placeholder={projects.length ? "Buscar tarefa, projeto ou pessoa" : "Buscar tarefa ou pessoa"}
            aria-label="Buscar tarefas"
            shortcut={null}
          />
        </div>

        <div className="toolbar-actions">
          {currentUserId && (
            <Button
              type="button"
              variant={mine ? "soft" : "secondary"}
              aria-pressed={mine}
              onClick={() => onFiltersChange({ assigneeIds: mine ? [] : [currentUserId] })}
            >
              <UserRound size={15} />
              Minhas tarefas
            </Button>
          )}
          <Popover open={menu === "filters"} onOpenChange={(v) => setMenu(v ? "filters" : "")}>
            <PopoverTrigger
              render={<Button type="button" variant={activeCount ? "soft" : "secondary"} aria-label="Filtros" />}
            >
              <SlidersHorizontal size={15} />
              Filtros{activeCount > 0 && <span className="toolbar-count">{activeCount}</span>}
            </PopoverTrigger>
            <PopoverContent className="choice-popup filter-browser !p-0 !gap-0" align="end">
              <FilterBrowser
                {...{ filters, onFiltersChange, projects, members, formatTags, statusColors, reset }}
                close={() => setMenu("")}
              />
            </PopoverContent>
          </Popover>
          {(view !== "calendario" || canEditStatusColors) && (
            <Popover open={menu === "display"} onOpenChange={(v) => setMenu(v ? "display" : "")}>
              <PopoverTrigger render={<IconButton type="button" aria-label="Exibição" />}>
                <Settings2 size={15} />
              </PopoverTrigger>
              <PopoverContent className="choice-popup display-options !p-0 !gap-0" align="end">
                <MenuTitle title="Exibição" close={() => setMenu("")} />
                <div className="toolbar-menu">
                  {view !== "calendario" && (
                    <div className="toolbar-section">
                      <span className="toolbar-section-label">Formato da data</span>
                      {DATE_FORMATS.map((format) => (
                        <Check
                          type="radio"
                          label={`${format.label} · ${format.hint}`}
                          key={format.key}
                          name="date-format"
                          checked={dateFormat === format.key}
                          onChange={() => onDateFormatChange(format.key)}
                        />
                      ))}
                    </div>
                  )}
                  {view === "lista" ? (
                    <div className="toolbar-section">
                      <span className="toolbar-section-label">Colunas visíveis</span>
                      {TASK_COLUMNS.map((column) => (
                        <Check
                          key={column.key}
                          label={column.label}
                          checked={visibleColumns.includes(column.key)}
                          onChange={() => onToggleColumn(column.key)}
                        />
                      ))}
                    </div>
                  ) : null}
                  {canEditStatusColors ? (
                    <div className="toolbar-section">
                      <span className="toolbar-section-label">Cores dos status</span>
                      <StatusColorPicker colors={statusColors} onSaved={onStatusColorsSaved} />
                      <small className="toolbar-section-hint">Vale pro time inteiro.</small>
                    </div>
                  ) : null}
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </Toolbar>
      {activeCount > 0 && (
        <div className="task-chips">
          {chips.map((chip, i) => (
            <button key={i} type="button" aria-label={`Remover filtro ${chip.label}`} onClick={chip.clear}>
              {chip.label}
              <X size={12} />
            </button>
          ))}
          {chips.length > 1 && (
            <button type="button" onClick={reset}>
              Limpar filtros
            </button>
          )}
        </div>
      )}
    </>
  );
}
