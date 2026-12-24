import { AdminShell } from "@/components/admin-shell";
import { SettingsView, type SettingsStart } from "@/components/settings-view";
import { requirePageAccess } from "@/lib/page-guard";
import { listAllMemberListAccess, listAllProjectAccess, listMembers, listProjects } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Configurações — Vizantu" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<SettingsStart> }) {
  const [user, start] = await Promise.all([requirePageAccess("configuracoes"), searchParams]);
  const [members, projects, projectAccess, listAccess] = user.role === "dono" ? await Promise.all([listMembers(), listProjects(), listAllProjectAccess(), listAllMemberListAccess()]) : [];
  return (
    <AdminShell active="configuracoes" user={user}>
      <SettingsView user={user} start={start} people={members && projects && { members, projects, projectAccess: projectAccess ?? {}, listAccess: listAccess ?? {} }} />
    </AdminShell>
  );
}
