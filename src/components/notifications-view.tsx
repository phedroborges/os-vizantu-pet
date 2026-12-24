"use client";

import { Check, CheckCheck, Search, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";
import { NOTIFICATION_META, notificationHref } from "@/components/notification-meta";
import { foldText } from "@/components/task-options";
import { isoDateInSaoPaulo } from "@/lib/dates";
import {
  daysLate,
  groupNotifications,
  type NotificationGroup,
  type NotificationTask,
} from "@/lib/notification-groups";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import type { Member, Notification, NotificationType, Project } from "@/lib/types";

type Person = Pick<Member, "id" | "name" | "avatarUrl">;
type Client = Pick<Project, "id" | "name" | "avatarUrl" | "avatarColor">;
const LATE_LIMIT = 5;
const PAGE = 40;

function dayLabel(day: string, today: string) {
  const distance = daysLate(day, today);
  if (day >= today) return "Hoje";
  if (distance === 1) return "Ontem";
  return new Date(day + "T12:00:00Z").toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    weekday: distance < 7 ? "long" : undefined,
    timeZone: "UTC",
  });
}
const hour = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function NotificationsView({
  initialNotifications,
  tasks = {},
  members = [],
  projects = [],
  today,
  preview,
  request = sendRequest,
}: {
  initialNotifications: Notification[];
  tasks?: Record<string, NotificationTask>;
  members?: Person[];
  projects?: Client[];
  today: string;
  preview?: boolean;
  request?: SendRequest;
}) {
  // Guarda só o que foi lido aqui: a página se atualiza sozinha e traz os novos.
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(new Set());
  const [tab, setTab] = useState<"unread" | "all">("unread");
  const [type, setType] = useState<NotificationType | "">("");
  const [query, setQuery] = useState("");
  const [allLate, setAllLate] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState<{ text: string; retry: () => void } | null>(null);

  const groups = useMemo(
    () =>
      groupNotifications(
        initialNotifications.map((item) => (readIds.has(item.id) ? { ...item, readAt: item.readAt || item.createdAt } : item)),
      ),
    [initialNotifications, readIds],
  );
  const people = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const clients = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const clientOf = (group: NotificationGroup) => {
    const task = group.latest.taskId ? tasks[group.latest.taskId] : undefined;
    return task && clients.get(task.projectId);
  };

  const unread = groups.filter((group) => group.unread);
  const inTab = tab === "unread" ? unread : groups;
  const types = (Object.keys(NOTIFICATION_META) as NotificationType[]).filter((key) =>
    inTab.some((group) => group.type === key),
  );
  const chosen = type && types.includes(type) ? type : "";
  const term = foldText(query);
  const visible = inTab.filter(
    (group) =>
      (!chosen || group.type === chosen) &&
      (!term || foldText([group.title, group.detail, clientOf(group)?.name].join(" ")).includes(term)),
  );
  // Atraso que já se resolveu não cobra ninguém: vai para o dia em que avisou.
  const isLate = (group: NotificationGroup) =>
    group.type === "task_overdue" && !!group.dueDate && tasks[group.latest.taskId || ""]?.overdue !== false;
  const late = visible.filter(isLate).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const others = visible.filter((group) => !isLate(group));
  const shown = others.slice(0, limit);
  const days = [...new Set(shown.map((group) => isoDateInSaoPaulo(Date.parse(group.latest.createdAt))))];

  async function markRead(ids: string[] | "all") {
    const list = ids === "all" ? initialNotifications.map((item) => item.id) : ids;
    const before = readIds;
    setReadIds(new Set([...before, ...list]));
    setError(null);
    let problem = "";
    try {
      const response = await request(
        "/api/notifications",
        { ...jsonBody("PATCH", ids === "all" ? { all: true } : { ids }), keepalive: true },
      );
      if (!response.ok) problem = await responseError(response, "marcar como lida");
    } catch {
      problem = networkError("marcar como lida");
    }
    if (!problem) return window.dispatchEvent(new Event("vz-notifications"));
    setReadIds((current) => new Set([...current].filter((id) => before.has(id) || !list.includes(id))));
    setError({ text: problem, retry: () => markRead(ids) });
  }

  function row(group: NotificationGroup) {
    const { icon: Icon, label } = NOTIFICATION_META[group.type];
    const actor = group.latest.actorMemberId ? people.get(group.latest.actorMemberId) : undefined;
    const client = clientOf(group);
    const lateDays = group.dueDate && isLate(group) ? daysLate(group.dueDate, today) : 0;
    return (
      <li key={group.key} className="nt-row" data-unread={group.unread} data-type={group.type}>
        <Link
          href={notificationHref(group.latest.actionUrl, preview)}
          prefetch={false}
          onClick={() => group.unread && markRead(group.ids)}
        >
          <span className="nt-face">
            {actor ? (
              <Avatar name={actor.name} imageUrl={actor.avatarUrl} size={40} />
            ) : (
              <i>
                <Icon size={18} />
              </i>
            )}
            {actor && (
              <b>
                <Icon size={11} />
              </b>
            )}
          </span>
          <span className="nt-copy">
            <strong>{group.title}</strong>
            <small>
              {group.dueDate && !lateDays ? "Já resolvida · " : ""}
              {group.detail || label}
            </small>
          </span>
          {client && (
            <span className="nt-client">
              <Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={24} />
              {client.name}
            </span>
          )}
          <span className="nt-when" data-late={lateDays > 0}>
            {lateDays ? (lateDays === 1 ? "1 dia de atraso" : lateDays + " dias de atraso") : hour(group.latest.createdAt)}
          </span>
        </Link>
        {group.unread ? (
          <button
            type="button"
            title="Marcar como lida"
            aria-label={"Marcar como lida: " + group.title}
            onClick={() => markRead(group.ids)}
          >
            <Check size={16} />
          </button>
        ) : (
          <span />
        )}
      </li>
    );
  }

  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page">
      <header className="os-title">
        <h1>Notificações</h1>
        {unread.length > 0 && (
          <button type="button" className="pc-manage" onClick={() => markRead("all")}>
            <CheckCheck size={16} />
            Marcar tudo como lido
          </button>
        )}
      </header>
      <nav className="os-tabs" aria-label="Notificações">
        <button aria-current={tab === "unread" ? "page" : undefined} onClick={() => setTab("unread")}>
          Não lidas{unread.length ? " · " + unread.length : ""}
        </button>
        <button aria-current={tab === "all" ? "page" : undefined} onClick={() => setTab("all")}>
          Todas
        </button>
      </nav>
      {error && (
        <p role="alert" className="rl-alert">
          {error.text}
          <button type="button" onClick={error.retry}>
            Tentar de novo
          </button>
        </p>
      )}
      {inTab.length > 0 && (
        <div className="pl-line pl-filters">
          <div className="pl-queues" role="group" aria-label="Tipo de aviso">
            {types.length > 1 &&
              ["" as const, ...types].map((key) => (
                <button key={key} aria-pressed={chosen === key} onClick={() => setType(key)}>
                  {key ? NOTIFICATION_META[key].plural : "Tudo"}
                  {key && <span>{inTab.filter((group) => group.type === key).length}</span>}
                </button>
              ))}
          </div>
          <label className="pl-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Buscar tarefa ou cliente"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button aria-label="Limpar busca" onClick={() => setQuery("")}>
                <X size={14} />
              </button>
            )}
          </label>
        </div>
      )}
      {late.length > 0 && (
        <section className="pl-surface nt-late">
          <header className="pl-line">
            <h2>{late.length === 1 ? "1 tarefa em atraso com você" : late.length + " tarefas em atraso com você"}</h2>
            <small>Cada tarefa aparece uma vez, até andar.</small>
          </header>
          <ul>{(allLate ? late : late.slice(0, LATE_LIMIT)).map(row)}</ul>
          {late.length > LATE_LIMIT && (
            <button type="button" className="rl-more" onClick={() => setAllLate(!allLate)}>
              {allLate ? "Mostrar só as mais antigas" : "Mostrar mais " + (late.length - LATE_LIMIT)}
            </button>
          )}
        </section>
      )}
      {days.map((day) => (
        <section className="nt-day" key={day}>
          <h2>{dayLabel(day, today)}</h2>
          <ul className="pl-surface">
            {shown.filter((group) => isoDateInSaoPaulo(Date.parse(group.latest.createdAt)) === day).map(row)}
          </ul>
        </section>
      ))}
      {others.length > limit && (
        <button type="button" className="rl-more" onClick={() => setLimit(limit + PAGE)}>
          Mostrar mais antigas
        </button>
      )}
      {!visible.length && (
        <div className="rl-empty">
          {!inTab.length && <i className="rl-dog" data-dog="pastor" aria-hidden="true" />}
          <h2>{inTab.length ? "Nada com esse filtro" : tab === "unread" && groups.length ? "Tudo lido" : "Nenhum aviso ainda"}</h2>
          <p>
            {inTab.length
              ? "Tente outra palavra ou volte para todos os avisos."
              : "Menções, tarefas novas e atrasos chegam aqui e no sino."}
          </p>
          {inTab.length > 0 ? (
            <button
              type="button"
              className="pl-text"
              onClick={() => {
                setQuery("");
                setType("");
              }}
            >
              Limpar filtros
            </button>
          ) : (
            tab === "unread" &&
            groups.length > 0 && (
              <button type="button" className="pl-text" onClick={() => setTab("all")}>
                Ver as antigas
              </button>
            )
          )}
        </div>
      )}
    </main>
  );
}
