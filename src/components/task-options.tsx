"use client";
import { useState, type HTMLAttributes, type ReactNode, type Ref } from "react";
import { CompletionMark } from "@/components/project-controls";
import { DayPicker } from "react-day-picker";
import { ptBR } from "react-day-picker/locale";
import { parseISO, format, addDays } from "date-fns";
import { todayIso } from "@/lib/dates";
import { CalendarDays, Check, ChevronDown, Folder, Search, UserRound, X } from "lucide-react";
import { CLIENT_ASSIGNEE } from "@/lib/assignee-inheritance";
import { STATUS_GROUPS, TASK_STATUSES, USER_ROLES, type Member, type Project, type TaskStatus } from "@/lib/types";
import { Avatar, AvatarName } from "./avatar";
import { StatusTag } from "./status-tag";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";

export type DragProps = Pick<HTMLAttributes<HTMLElement>, "draggable" | "onDragStart" | "onDragEnd" | "title">;
export type TaskOption = { id: string; label: string; hint?: string; icon?: ReactNode; group?: string; /** Botão próprio ao lado da opção. */ action?: ReactNode; /** Dá para arrastar a opção para fora do menu. */ drag?: DragProps };
export function projectOptions(projects: Project[]): TaskOption[] {
  return projects.map((p) => ({
    id: p.id,
    label: p.name,
    icon: <Avatar name={p.name} color={p.avatarColor} imageUrl={p.avatarUrl} size={30} />,
  }));
}
export function memberOptions(members: Member[]): TaskOption[] {
  return members.map((m) => ({
    id: m.id,
    label: m.name,
    hint: m.active ? USER_ROLES.find((r) => r.value === m.role)?.label : "Inativo",
    icon: <Avatar name={m.name} imageUrl={m.avatarUrl} size={31} />,
  }));
}
export function statusOptions(colors: Map<TaskStatus, string>): TaskOption[] {
  return TASK_STATUSES.map((s) => ({
    id: s.value,
    label: s.label,
    group: STATUS_GROUPS.find((g) => g.value === s.group)?.label,
    icon: <StatusTag status={s.value} colorByStatus={colors} className="os-step-marker" />,
  }));
}
export function foldText(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function MenuTitle({ title, close }: { title: string; close: () => void }) {
  return (
    <header className="choice-head">
      <strong>{title}</strong>
      <button type="button" aria-label="Fechar menu" onClick={close}>
        <X size={17} />
      </button>
    </header>
  );
}

// O menu é montado em um portal antes do cálculo de posição. O foco
// nativo nessa fase levaria a página ao início, longe do item em edição.
function focusSearch(input: HTMLInputElement | null) {
  input?.focus({ preventScroll: true });
}

export function ChoiceList({
  title,
  options,
  selected,
  choose,
  search = true,
  many = false,
}: {
  title: string;
  options: TaskOption[];
  selected: string[];
  choose: (id: string) => void;
  search?: boolean;
  /** Dá para marcar mais de um: cada linha mostra o círculo do check. */
  many?: boolean;
}) {
  const [query, setQuery] = useState("");
  const matches = options.filter((o) => foldText(o.label + " " + (o.hint ?? "")).includes(foldText(query)));
  return (
    <div className="os-project-list choice-list">
      {search && (
        <label>
          <Search size={16} />
          <input
            type="search"
            ref={focusSearch}
            aria-label={"Buscar " + title.toLowerCase().replace(/^escolher ?/, "")}
            placeholder={"Buscar " + title.toLowerCase().replace(/^escolher ?/, "")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches.length === 1 && query.trim()) {
                e.preventDefault();
                e.stopPropagation();
                choose(matches[0].id);
              }
            }}
          />
        </label>
      )}
      <div role="group" aria-label={title}>
        {matches.map((o, i) => (
          <div key={o.id}>
            {o.group && o.group !== matches[i - 1]?.group && <small className="choice-group">{o.group}</small>}
            <button type="button" aria-pressed={selected.includes(o.id)} {...o.drag} onClick={() => choose(o.id)}>
              {o.icon}
              <span>
                {o.label}
                {o.hint && <small>{o.hint}</small>}
              </span>
              {many ? <CompletionMark done={selected.includes(o.id)} filled /> : selected.includes(o.id) && <Check size={17} />}
            </button>
            {o.action}
          </div>
        ))}
        {!matches.length && <p>Nenhum resultado para essa busca.</p>}
      </div>
    </div>
  );
}

export function SingleChoice({
  title,
  value,
  choose,
  options,
  children,
  buttonClass,
  buttonRef,
  open: externalOpen,
  onOpenChange,
  disabled,
  search,
  align = "start",
}: {
  title: string;
  value: string;
  choose: (id: string) => void;
  options: () => TaskOption[];
  children: ReactNode;
  buttonClass: string;
  buttonRef?: Ref<HTMLButtonElement>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  /** Lista curta não precisa de busca. */
  search?: boolean;
  align?: "start" | "center" | "end";
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = externalOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        ref={buttonRef}
        disabled={disabled}
        className={"task-choice " + buttonClass}
        title={title.startsWith("Escolher") ? title : "Alterar " + title.toLowerCase()}
      >
        {children}
        <ChevronDown size={13} />
      </PopoverTrigger>
      <PopoverContent align={align} sideOffset={7} className="choice-popup !p-0 !gap-0">
        <MenuTitle title={title} close={() => setOpen(false)} />
        {open && (
          <ChoiceList
            title={title}
            search={search}
            options={options()}
            selected={[value]}
            choose={(id) => {
              setOpen(false);
              if (id !== value) choose(id);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
export function ProjectChoice({
  projects,
  value,
  choose,
  buttonClass = "meta-trigger",
  open,
  onOpenChange,
}: {
  projects: Project[];
  value: string;
  choose: (id: string) => void;
  buttonClass?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const p = projects.find((p) => p.id === value);
  return (
    <SingleChoice
      title="Projeto"
      value={value}
      choose={choose}
      options={() => projectOptions(projects)}
      buttonClass={buttonClass}
      open={open}
      onOpenChange={onOpenChange}
    >
      {p ? (
        <>
          <Avatar name={p.name} imageUrl={p.avatarUrl} color={p.avatarColor} size={24} />
          <span>{p.name}</span>
        </>
      ) : (
        <>
          <Folder size={16} />
          Selecionar projeto
        </>
      )}
    </SingleChoice>
  );
}

export function MemberChoice({
  members,
  client,
  value,
  choose,
  buttonClass = "meta-trigger",
}: {
  members: Member[];
  /** Quando informado, o próprio cliente também pode ser o responsável. */
  client?: Pick<Project, "name" | "avatarUrl" | "avatarColor">;
  value?: string | null;
  choose: (id: string | null) => void;
  buttonClass?: string;
}) {
  const m = members.find((m) => m.id === value);
  const byClient = client && value === CLIENT_ASSIGNEE;
  return (
    <SingleChoice
      title="Responsável"
      value={value ?? ""}
      choose={(id) => choose(id || null)}
      options={() => [
        {
          id: "",
          label: "Sem responsável",
          icon: (
            <i>
              <UserRound size={16} />
            </i>
          ),
        },
        ...memberOptions(members.filter((m) => m.active || m.id === value)),
        ...(client
          ? [
              {
                id: CLIENT_ASSIGNEE,
                label: client.name,
                hint: "O próprio cliente",
                icon: <Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={31} />,
              },
            ]
          : []),
      ]}
      buttonClass={buttonClass}
    >
      {m ? (
        <AvatarName name={m.name} imageUrl={m.avatarUrl} />
      ) : byClient ? (
        <AvatarName name={client.name} imageUrl={client.avatarUrl} />
      ) : (
        <span className="task-missing">
          <UserRound size={14} />
          Atribuir
        </span>
      )}
    </SingleChoice>
  );
}

export function StatusChoice({
  value,
  colors,
  choose,
  buttonRef,
  buttonClass = "meta-trigger",
  children,
}: {
  value: TaskStatus;
  colors: Map<TaskStatus, string>;
  choose: (id: TaskStatus) => void;
  buttonRef?: Ref<HTMLButtonElement>;
  buttonClass?: string;
  children?: ReactNode;
}) {
  return (
    <SingleChoice
      title="Status"
      value={value}
      options={() => statusOptions(colors)}
      choose={(id) => choose(id as TaskStatus)}
      buttonRef={buttonRef}
      buttonClass={buttonClass}
    >
      {children ?? <StatusTag status={value} colorByStatus={colors} />}
    </SingleChoice>
  );
}

export function TaskDatePicker({
  title = "Prazo de entrega",
  value,
  onChange,
  className = "",
  placeholder = "Sem data",
  clearable = !!value,
  children,
}: {
  value: string;
  /** Mostra "Sem data" mesmo sem uma data escolhida. */
  clearable?: boolean;
  title?: string;
  onChange: (day: string) => void;
  className?: string;
  placeholder?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const today = parseISO(todayIso());
  const selected = value ? parseISO(value) : undefined;
  function apply(date?: Date) {
    setOpen(false);
    onChange(date ? format(date, "yyyy-MM-dd") : "");
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={`vz-date-picker ${value ? "has-value" : ""} ${className}`}>
        {children ?? (
          <>
            <CalendarDays size={15} />
            {selected ? format(selected, "dd/MM/yyyy") : placeholder}
          </>
        )}
      </PopoverTrigger>
      <PopoverContent className="choice-popup date-choice !p-0 !gap-0" align="start">
        <MenuTitle title={title} close={() => setOpen(false)} />
        <div className="os-pick">
          <DayPicker
            locale={ptBR}
            mode="single"
            required
            today={today}
            selected={selected}
            defaultMonth={selected ?? today}
            onSelect={apply}
          />
        </div>
        <div className="date-shortcuts">
          <button type="button" onClick={() => apply(today)}>
            Hoje
          </button>
          <button type="button" onClick={() => apply(addDays(today, 1))}>
            Amanhã
          </button>
          {clearable && (
            <button type="button" onClick={() => apply()}>
              Sem data
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
