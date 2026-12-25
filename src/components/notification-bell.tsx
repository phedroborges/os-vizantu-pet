"use client";

import { Bell, CheckCheck, ChevronRight, Clock3 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { NOTIFICATION_META, notificationHref } from "@/components/notification-meta";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { IconButton } from "@/components/vz";
import { isoDateInSaoPaulo, todayIso } from "@/lib/dates";
import { daysLate, groupNotifications, type NotificationGroup } from "@/lib/notification-groups";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import type { Member, Notification } from "@/lib/types";

type Face = Pick<Member, "id" | "name" | "avatarUrl">;
const ROWS = 6;

/** Hoje mostra a hora; antes disso, o dia. */
function when(iso: string, today: string) {
  const distance = daysLate(isoDateInSaoPaulo(Date.parse(iso)), today);
  const shape: Intl.DateTimeFormatOptions = distance ? { day: "numeric", month: "short" } : { hour: "2-digit", minute: "2-digit" };
  return distance === 1 ? "ontem" : new Date(iso).toLocaleString("pt-BR", { ...shape, timeZone: "America/Sao_Paulo" }).replace(" de ", " ").replace(".", "");
}

export function NotificationBell({ request = sendRequest, preview }: { request?: SendRequest; preview?: boolean }) {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [people, setPeople] = useState<Face[]>([]);
  const router = useRouter();
  const path = usePathname();
  const popup = useRef<HTMLDivElement>(null);
  const page = preview ? "/design-system/os/notificacoes" : "/notificacoes";

  const inFlight = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    if (document.visibilityState === "hidden" || inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      const response = await request("/api/notifications?preview=1", { signal: controller.signal });
      if (!response.ok) return;
      const data = await response.json();
      if (!controller.signal.aborted) { setItems(data.notifications || []); setUnread(data.unread || 0); setPeople(data.people || []); }
    } catch { /* Uma atualização posterior tenta novamente. */ }
    finally { if (inFlight.current === controller) inFlight.current = null; }
  }, [request]);
  useEffect(() => {
    const initialLoad = window.setTimeout(() => { void load(); }, 0);
    const onFocus = () => { void load(); };
    window.addEventListener("focus", onFocus);
    // A página de notificações avisa quando marca algo como lido.
    window.addEventListener("vz-notifications", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const timer = window.setInterval(onFocus, 60_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("vz-notifications", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.clearInterval(timer);
      window.clearTimeout(initialLoad);
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [load]);

  async function markRead(ids: string[] | "all") {
    const before = { items, unread };
    const now = new Date().toISOString();
    setFailed(false);
    setUnread(ids === "all" ? 0 : Math.max(0, unread - 1));
    setItems(items.map((item) => (ids === "all" || ids.includes(item.id) ? { ...item, readAt: item.readAt || now } : item)));
    try {
      const response = await request("/api/notifications", { ...jsonBody("PATCH", ids === "all" ? { all: true } : { ids }), keepalive: true });
      // Na página de notificações, a lista atrás também precisa mudar.
      if (response.ok) return path === page ? router.refresh() : undefined;
    } catch { /* cai no aviso abaixo */ }
    setItems(before.items); setUnread(before.unread); setFailed(true);
  }

  const groups = groupNotifications(items);
  const today = todayIso();
  // O atraso se repete todo dia: vários viram uma linha só, para o novo aparecer.
  const late = groups.filter((group) => group.type === "task_overdue" && group.unread);
  const gathered = late.length > 1;
  const rows = (gathered ? groups.filter((group) => group.type !== "task_overdue") : groups).slice(0, ROWS);
  const oldest = Math.max(0, ...late.map((group) => (group.dueDate ? daysLate(group.dueDate, today) : 0)));

  function row(group: NotificationGroup) {
    const Icon = NOTIFICATION_META[group.type].icon;
    const actor = people.find((person) => person.id === group.latest.actorMemberId);
    return (
      <li key={group.key} data-type={group.type} data-unread={group.unread}>
        <Link href={notificationHref(group.latest.actionUrl, preview)} onClick={() => { setOpen(false); if (group.unread) void markRead(group.ids); }}>
          <span className="nt-face">{actor ? <><Avatar name={actor.name} imageUrl={actor.avatarUrl} size={38} /><b><Icon size={11} /></b></> : <i><Icon size={17} /></i>}</span>
          <span className="nt-copy"><strong>{group.title}</strong><small>{group.detail}</small></span>
          <time dateTime={group.latest.createdAt}>{when(group.latest.createdAt, today)}</time>
        </Link>
      </li>
    );
  }

  return (
    // Um clique no sino abre o resumo; o segundo leva para a página.
    <Popover open={open} onOpenChange={(next, details) => { setOpen(next); if (!next && details.reason === "trigger-press" && path !== page) router.push(page); }}>
      <PopoverTrigger render={<IconButton className="notification-bell" aria-label={unread === 1 ? "1 notificação não lida" : `${unread} notificações não lidas`} title={open ? "Abrir todas as notificações" : "Notificações"} />}>
        <Bell size={17} />{unread ? <span>{unread > 99 ? "99+" : unread}</span> : null}
      </PopoverTrigger>
      <PopoverContent ref={popup} initialFocus={popup} align="end" sideOffset={8} aria-label="Notificações" className="choice-popup notification-popover !p-0 !gap-0">
        <header className="choice-head">
          <span><strong>Notificações</strong>{unread ? <small>{unread} não lida{unread > 1 ? "s" : ""}</small> : null}</span>
          {unread ? <button type="button" onClick={() => markRead("all")}><CheckCheck size={15} /> Ler todas</button> : null}
        </header>
        {failed ? <p role="alert">Não deu para marcar como lida. Tente de novo.</p> : null}
        <div className="notification-preview">
          {groups.length ? (
            <ul>
              {gathered ? (
                <li data-type="task_overdue" data-unread="true">
                  <Link href={page} onClick={() => setOpen(false)}>
                    <span className="nt-face"><i><Clock3 size={17} /></i></span>
                    <span className="nt-copy"><strong>{late.length} tarefas em atraso</strong><small>{oldest > 1 ? `A mais antiga venceu há ${oldest} dias` : "Venceram ontem"}</small></span>
                    <ChevronRight size={16} />
                  </Link>
                </li>
              ) : null}
              {rows.map(row)}
            </ul>
          ) : <p>Nenhum aviso por enquanto.</p>}
        </div>
        <Link className="notification-all" href={page} onClick={() => setOpen(false)}>Ver todas</Link>
      </PopoverContent>
    </Popover>
  );
}
