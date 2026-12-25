"use client";

import {
  BarChart3,
  Bell,
  CheckSquare,
  ClipboardList,
  FileQuestion,
  FileText,
  Folders,
  Funnel,
  LogOut,
  Megaphone,
  Menu,
  PlugZap,
  Settings,
  Sparkles,
  Trophy,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useChartsOnSight } from "@/lib/motion";
import { AnnouncementComposer } from "@/components/announcement-composer";
import { AnnouncementGate } from "@/components/announcement-gate";
import { LiveStatus } from "@/components/live-status";
import { NotificationBell } from "@/components/notification-bell";
import { ReadyNudge } from "@/components/ready-nudge";
import { useFollowSystemTheme } from "@/components/theme-switch";
import { Avatar } from "@/components/avatar";
import { Logo } from "@/components/vz/logo";
import type { CurrentUser } from "@/lib/current-user";
import type { SendRequest } from "@/lib/send-request";
import { createClient } from "@/lib/supabase/browser-client";
import { apareceNoMenu, podeGerenciarEquipe, type AppArea } from "@/lib/permissions";
import { USER_ROLES, type UserRole } from "@/lib/types";

export type AdminShellActive =
  | "financeiro"
  | "meu_financeiro"
  | "dashboard"
  | "ranking"
  | "projetos"
  | "tarefas"
  | "planos"
  | "pesquisas"
  | "contratos"
  | "configuracoes"
  | "notificacoes"
  | "comunicados"
  | "ia"
  | "mcp"
  | "crm";

// A ordem aqui é a ordem do menu. A área de cada item é o que decide quem o
// enxerga — nenhum `if` de cargo espalhado pelo JSX.
const ITENS_DO_MENU: { area: AppArea; href: string; label: string; Icone: typeof BarChart3 }[] = [
  { area: "dashboard", href: "/", label: "Dashboard", Icone: BarChart3 },
  { area: "ranking", href: "/ranking", label: "Ranking", Icone: Trophy },
  { area: "projetos", href: "/projetos", label: "Projetos", Icone: Folders },
  { area: "tarefas", href: "/tarefas", label: "Tarefas", Icone: CheckSquare },
  { area: "notificacoes", href: "/notificacoes", label: "Notificações", Icone: Bell },
  { area: "planos", href: "/planos", label: "Planos", Icone: ClipboardList },
  { area: "ia", href: "/ia", label: "IA", Icone: Sparkles },
  { area: "mcp", href: "/mcp", label: "MCP", Icone: PlugZap },
  { area: "crm", href: "/crm", label: "CRM", Icone: Funnel },
  { area: "pesquisas", href: "/pesquisas", label: "Pesquisas", Icone: FileQuestion },
  { area: "comunicados", href: "/comunicados", label: "Comunicação", Icone: Megaphone },
  { area: "financeiro", href: "/financeiro", label: "Financeiro", Icone: Wallet },
  { area: "meu_financeiro", href: "/meu-financeiro", label: "Meu financeiro", Icone: Wallet },
  { area: "contratos", href: "/contratos", label: "Contratos", Icone: FileText },
  { area: "configuracoes", href: "/configuracoes", label: "Configurações", Icone: Settings },
];

const OS_PREVIEW = "/design-system/os";
const PREVIEW_PAGES: Partial<Record<AppArea, string>> = {
  dashboard: OS_PREVIEW,
  tarefas: OS_PREVIEW + "/tarefas",
  projetos: OS_PREVIEW + "/projetos",
  planos: OS_PREVIEW + "/planos",
  ranking: OS_PREVIEW + "/ranking",
  notificacoes: OS_PREVIEW + "/notificacoes",
  comunicados: OS_PREVIEW + "/comunicacao",
  pesquisas: OS_PREVIEW + "/pesquisas",
  financeiro: OS_PREVIEW + "/financeiro",
  meu_financeiro: OS_PREVIEW + "/meu-financeiro",
  contratos: OS_PREVIEW + "/contratos",
  configuracoes: OS_PREVIEW + "/configuracoes",
  ia: OS_PREVIEW + "/ia",
  mcp: OS_PREVIEW + "/mcp",
  crm: OS_PREVIEW + "/crm",
};

const GRUPOS: { title: string; items: AppArea[] }[] = [
  { title: "Operação", items: ["dashboard", "tarefas", "projetos", "planos", "ia", "mcp", "ranking"] },
  { title: "Relacionamento", items: ["crm", "notificacoes", "comunicados", "pesquisas"] },
  { title: "Gestão", items: ["financeiro", "meu_financeiro", "contratos", "configuracoes"] },
];

const CARGO: Record<UserRole, string> = Object.fromEntries(
  USER_ROLES.map((papel) => [papel.value, papel.label]),
) as Record<UserRole, string>;

export function AdminShell({
  active,
  preview = false,
  request,
  user,
  children,
}: {
  active: AdminShellActive;
  preview?: boolean;
  /** Na prévia, quem responde no lugar do servidor. Sem isso, sino e aviso não aparecem. */
  request?: SendRequest;
  user: CurrentUser;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const router = useRouter();
  useFollowSystemTheme();
  const main = useRef<HTMLDivElement>(null);
  useChartsOnSight(main);
  async function signOut() {
    if (preview) return router.push(OS_PREVIEW + "/entrar");
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="admin-shell os-shell">
      <button
        className={`admin-menu-backdrop ${menuOpen ? "visible" : ""}`}
        type="button"
        aria-label="Fechar menu"
        onClick={() => setMenuOpen(false)}
      />
      <aside className={`admin-sidebar ${menuOpen ? "open" : ""}`} aria-label="Navegação">
        <div className="admin-brand">
          <span className="os-brand">
            <Logo height={26} /> <b>OS</b>
          </span>
          <button
            type="button"
            className="admin-menu-close"
            aria-label="Fechar menu"
            onClick={() => setMenuOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <nav className="admin-nav">
          {/* A IA ainda é teste e só existe na prévia: publicada, a página não abriria. */}
          {GRUPOS.map((group) => {
            const items = group.items.flatMap((area) =>
              ITENS_DO_MENU.filter((it) => it.area === area && apareceNoMenu(user.role, it.area) && (preview || area !== "ia")),
            );
            if (!items.length) return null;
            return (
              <div className="os-group" key={group.title}>
                <small>{group.title}</small>
                {items.map(({ area, href, label, Icone }) => {
                  const url = preview ? PREVIEW_PAGES[area] + ((area === "configuracoes" || area === "ia") && user.role !== "dono" ? "?como=equipe" : "") : href;
                  const content = (
                    <>
                      <Icone size={18} />
                      <span>{label}</span>
                    </>
                  );
                  return url ? (
                    <Link
                      key={area}
                      className={active === area ? "active" : ""}
                      aria-current={active === area ? "page" : undefined}
                      href={url}
                      onClick={() => setMenuOpen(false)}
                    >
                      {content}
                    </Link>
                  ) : (
                    <span key={area} aria-disabled="true" title="Fora da prévia local">
                      {content}
                    </span>
                  );
                })}
              </div>
            );
          })}
        </nav>
        {preview && <small className="os-preview">Prévia local · Dados simulados</small>}
        <div className="admin-user">
          <Link
            className="admin-user-link"
            href={preview ? OS_PREVIEW + "/configuracoes?aba=perfil" + (user.role === "dono" ? "" : "&como=equipe") : "/configuracoes?aba=perfil"}
            title="Abrir meu perfil"
            onClick={() => setMenuOpen(false)}
          >
            <Avatar name={user.name} imageUrl={user.avatarUrl} size={30} />
            <span>
              <strong>{user.name}</strong>
              <small>{CARGO[user.role]}</small>
            </span>
          </Link>
          <button type="button" className="admin-user-signout" onClick={signOut} title="Sair" aria-label="Sair">
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <div className="admin-main" ref={main}>
        {(!preview || request) && (
          <div className="admin-global-actions">
            {preview ? null : <LiveStatus />}
            <NotificationBell request={request} preview={preview} />
            {podeGerenciarEquipe(user.role) ? <AnnouncementComposer currentUserRole={user.role} request={request} /> : null}
          </div>
        )}
        {/* Enviar aviso é ação de qualquer lugar, não de uma tela específica. */}
        <header className="admin-mobile-bar">
          <button type="button" aria-label="Abrir menu" onClick={() => setMenuOpen(true)}>
            <Menu size={21} />
          </button>
          <span className="os-brand">
            <Logo className="admin-mobile-logo" height={20} />
            <b>OS</b>
          </span>
          {preview ? <small className="os-mobile-preview">Dados simulados</small> : <span style={{ width: 38 }} />}
        </header>
        {children}
      </div>
      {!preview && (
        <>
          <AnnouncementGate />
          <ReadyNudge />
        </>
      )}
    </div>
  );
}
