"use client";

import { CalendarDays, Check, ChevronDown, Folders, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { DayPicker, type DateRange } from "react-day-picker";
import { ptBR } from "react-day-picker/locale";
import { format, parseISO, subMonths, isSameMonth, differenceInCalendarDays } from "date-fns";
import { DASHBOARD_PERIOD_PRESETS, type DashboardPeriod } from "@/lib/dashboard-period";
import { todayIso } from "@/lib/dates";
import type { Project } from "@/lib/types";
import { Avatar } from "./avatar";

export type ClientOption = Pick<Project, "id" | "name" | "avatarUrl" | "avatarColor">;
type Filters = Record<string, string>;
type Menu = "projects" | "dates";
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
function ProjectList({
  projects,
  projectId,
  apply,
}: {
  projects: ClientOption[];
  projectId?: string;
  apply: (params: Filters) => void;
}) {
  const [q, setQ] = useState("");
  const list = projects.filter((p) => normalize(p.name).includes(normalize(q.trim())));
  return (
    <div className="os-project-list">
      <label>
        <Search size={16} />
        <input
          type="search"
          placeholder="Buscar projeto"
          aria-label="Buscar projeto"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <div>
        <button aria-pressed={!projectId} onClick={() => apply({ projeto: "" })}>
          <i>
            <Folders size={17} />
          </i>
          Todos os projetos{!projectId && <Check size={17} />}
        </button>
        {list.map((p) => (
          <button key={p.id} aria-pressed={p.id === projectId} onClick={() => apply({ projeto: p.id })}>
            <Avatar name={p.name} imageUrl={p.avatarUrl} color={p.avatarColor} size={29} />
            {p.name}
            {p.id === projectId && <Check size={17} />}
          </button>
        ))}
        {!list.length && <p>Nenhum projeto encontrado.</p>}
      </div>
    </div>
  );
}
function RangePicker({
  period,
  apply,
  children,
}: {
  period: DashboardPeriod;
  apply: (params: Filters) => void;
  children?: React.ReactNode;
}) {
  const today = parseISO(todayIso());
  const [range, setRange] = useState<DateRange | undefined>(() =>
    period.range ? { from: parseISO(period.range.from), to: parseISO(period.range.to) } : undefined,
  );
  const [wide, setWide] = useState(() => window.innerWidth >= 1100);
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    const sync = () => setWide(window.innerWidth >= 1100);
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  const from = range?.from,
    to = range?.to;
  const end = period.range ? parseISO(period.range.to) : today;
  const first = period.range ? parseISO(period.range.from) : today;
  const month = !wide ? end : isSameMonth(first, today) ? subMonths(end, 1) : first;
  const submit = (key: string) => apply({ periodo: key, de: "", ate: "" });
  return (
    <div className="os-date-box">
      <div className="os-presets">
        {DASHBOARD_PERIOD_PRESETS.map((p) => (
          <button key={p.value} aria-pressed={!edited && period.preset === p.value} onClick={() => submit(p.value)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="os-pick">
        <div className="os-dates" aria-live="polite">
          <span>
            Início<b>{from ? format(from, "dd/MM/yyyy") : "Escolher data"}</b>
          </span>
          <span>
            Fim<b>{to ? format(to, "dd/MM/yyyy") : "Escolher data"}</b>
          </span>
        </div>
        <DayPicker
          mode="range"
          locale={ptBR}
          today={today}
          disabled={{ after: today }}
          endMonth={today}
          numberOfMonths={wide ? 2 : 1}
          defaultMonth={month}
          selected={range}
          onSelect={(_, day) => {
            setEdited(true);
            setRange(!from || to ? { from: day } : day < from ? { from: day, to: from } : { from, to: day });
          }}
        />
        <footer>
          <span aria-live="polite">
            {from && to
              ? differenceInCalendarDays(to, from) === 0
                ? "1 dia"
                : differenceInCalendarDays(to, from) + 1 + " dias"
              : from
                ? "Escolha a data final"
                : "Escolha a data inicial"}
            {children}
          </span>
          <button
            disabled={!from || !to}
            onClick={() => {
              if (from && to) apply({ periodo: "", de: format(from, "yyyy-MM-dd"), ate: format(to, "yyyy-MM-dd") });
            }}
          >
            Aplicar
          </button>
        </footer>
      </div>
    </div>
  );
}
export function DashboardControls({
  projects,
  projectId,
  period,
  children,
}: {
  projects: ClientOption[];
  projectId?: string;
  period?: DashboardPeriod;
  children?: React.ReactNode;
}) {
  const query = useSearchParams(),
    router = useRouter(),
    path = usePathname();
  const [pending, start] = useTransition();
  const [menu, setMenu] = useState<Menu>();
  const root = useRef<HTMLDivElement>(null);
  const current = projects.find((p) => p.id === projectId);
  useEffect(() => {
    if (!menu) return;
    function outside(event: Event) {
      if (root.current && !root.current.contains(event.target as Node)) setMenu(undefined);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [menu]);
  function close() {
    root.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
    setMenu(undefined);
  }
  function apply(values: Filters) {
    const params = new URLSearchParams(query);
    for (const [key, value] of Object.entries(values)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    close();
    start(() => router.push(path + "?" + params, { scroll: false }));
  }
  const toggle = (key: Menu) => setMenu(menu === key ? undefined : key);
  const custom = period?.preset === "personalizado" && period.range;
  return (
    <div
      ref={root}
      className="os-controls"
      aria-busy={pending}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      {projects.length > 0 && (
        <button
          className="os-trigger"
          aria-expanded={menu === "projects"}
          aria-haspopup="dialog"
          onClick={() => toggle("projects")}
        >
          {current ? (
            <Avatar name={current.name} imageUrl={current.avatarUrl} color={current.avatarColor} size={22} />
          ) : (
            <Folders size={17} />
          )}
          <span>{current?.name ?? "Todos os projetos"}</span>
          <ChevronDown size={15} />
        </button>
      )}
      {period && (
        <button
          className="os-trigger"
          aria-expanded={menu === "dates"}
          aria-haspopup="dialog"
          onClick={() => toggle("dates")}
        >
          <CalendarDays size={17} />
          <span>
            {custom
              ? format(parseISO(custom.from), "dd/MM") + " – " + format(parseISO(custom.to), "dd/MM/yy")
              : period.label}
          </span>
          <ChevronDown size={15} />
        </button>
      )}
      {menu && (
        <div
          className={"os-pop os-pop-" + menu}
          role="dialog"
          aria-label={menu === "projects" ? "Filtrar por projeto" : "Selecionar período"}
        >
          <header>
            {menu === "projects" ? "Projetos" : "Período"}
            <button onClick={close} aria-label="Fechar filtro">
              <X size={17} />
            </button>
          </header>
          {menu === "projects" ? (
            <ProjectList projects={projects} projectId={projectId} apply={apply} />
          ) : (
            period && (
              <RangePicker period={period} apply={apply}>
                {children}
              </RangePicker>
            )
          )}
        </div>
      )}
    </div>
  );
}
