"use client";

import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { NOTIFICATION_META, notificationHref } from "@/components/notification-meta";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { IconButton } from "@/components/vz";
import { groupNotifications } from "@/lib/notification-groups";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import type { Notification } from "@/lib/types";

export function NotificationBell({ request = sendRequest, preview }: { request?: SendRequest; preview?: boolean }) {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  const inFlight = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    if (document.visibilityState === "hidden" || inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      const response = await request("/api/notifications?preview=1", { signal: controller.signal });
      if (!response.ok) return;
      const data = await response.json();
      if (!controller.signal.aborted) { setItems(data.notifications || []); setUnread(data.unread || 0); }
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
      if (response.ok) return;
    } catch { /* cai no aviso abaixo */ }
    setItems(before.items); setUnread(before.unread); setFailed(true);
  }

  const groups = groupNotifications(items);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<IconButton className="notification-bell" aria-label={unread === 1 ? "1 notificação não lida" : `${unread} notificações não lidas`} title="Notificações" />}>
        <Bell size={17} />{unread ? <span>{unread > 99 ? "99+" : unread}</span> : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="notification-popover !p-0 !gap-0">
        <header>
          <div><strong>Notificações</strong><small>{unread ? `${unread} não lida${unread > 1 ? "s" : ""}` : "Tudo em dia"}</small></div>
          {unread ? <button type="button" onClick={() => markRead("all")}><CheckCheck size={14} /> Ler todas</button> : null}
        </header>
        {failed ? <p role="alert">Não deu para marcar como lida. Tente de novo.</p> : null}
        <div className="notification-preview">
          {groups.slice(0, 7).map((group) => {
            const Icon = NOTIFICATION_META[group.type].icon;
            return (
              <Link key={group.key} href={notificationHref(group.latest.actionUrl, preview)} className={group.unread ? "is-unread" : ""} onClick={() => { setOpen(false); if (group.unread) void markRead(group.ids); }}>
                <i data-type={group.type}><Icon size={15} /></i>
                <span><strong>{group.title}</strong><small>{group.detail}</small></span>
              </Link>
            );
          })}
          {!groups.length ? <p>Nenhum aviso por enquanto.</p> : null}
        </div>
        <footer><Link href={preview ? "/design-system/os/notificacoes" : "/notificacoes"} onClick={() => setOpen(false)}>Ver todas</Link></footer>
      </PopoverContent>
    </Popover>
  );
}
