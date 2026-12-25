import { AdminShell } from "@/components/admin-shell";
import { CrmView } from "@/components/crm-view";
import { loadCrm } from "@/lib/crm/storage";
import { visibleCrm } from "@/lib/crm/visible";
import { requirePageAccess } from "@/lib/page-guard";
import { listMembers } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const metadata = { title: "CRM · Vizantu OS" };

export default async function CrmPage({ searchParams }: { searchParams: Promise<{ aba?: string; funil?: string; lead?: string; ficha?: string; conversa?: string }> }) {
  const [user, start] = await Promise.all([requirePageAccess("crm"), searchParams]);
  const [initial, members] = await Promise.all([loadCrm(), listMembers()]);
  return (
    <AdminShell active="crm" user={user}>
      <CrmView initial={visibleCrm(initial, user)} start={start} me={user.id} members={members.map(({ id, name, avatarUrl, active, role }) => ({ id, name, avatarUrl, active, role }))} />
    </AdminShell>
  );
}
