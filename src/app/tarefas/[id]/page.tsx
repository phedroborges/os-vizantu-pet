import { AdminShell } from "@/components/admin-shell";
import { TarefasView } from "@/components/tarefas-view";
import { podePlanejar } from "@/lib/permissions";
import { requirePageAccess } from "@/lib/page-guard";
import { readMemberPreferences } from "@/lib/storage";
import { loadTarefasData } from "@/lib/tarefas-data";

export const dynamic = "force-dynamic";

export default async function TarefaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageAccess("tarefas");

  const [{ tasks, projects, guestProjects, members, formatTags, channelTags, categoryTags, statusColors }, storedPreferences] = await Promise.all([
    loadTarefasData(user),
    readMemberPreferences(user.id),
  ]);

  return (
    <AdminShell active="tarefas" user={user}>
      <TarefasView
        initialTasks={tasks}
        initialProjects={projects}
        guestProjects={guestProjects}
        initialMembers={members}
        initialFormatTags={formatTags}
        initialChannelTags={channelTags}
        categoryTags={categoryTags}
        initialStatusColors={statusColors}
        initialPreferences={storedPreferences.preferences}
        hasSavedPreferences={storedPreferences.saved}
        canEdit
        canDelete={podePlanejar(user.role)}
        canEditStatusColors={user.role === "dono"}
        currentUserId={user.id}
        initialTaskId={id}
      />
    </AdminShell>
  );
}
