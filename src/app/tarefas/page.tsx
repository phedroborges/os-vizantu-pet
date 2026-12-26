import { AdminShell } from "@/components/admin-shell";
import { TarefasView } from "@/components/tarefas-view";
import { podePlanejar } from "@/lib/permissions";
import { requirePageAccess } from "@/lib/page-guard";
import { readMemberPreferences } from "@/lib/storage";
import { loadTarefasData } from "@/lib/tarefas-data";

export const dynamic = "force-dynamic";

export default async function TarefasPage() {
  const user = await requirePageAccess("tarefas");

  // As preferências vêm junto com a página: sem isso a tela nasceria no padrão
  // e pularia pro jeito da pessoa depois de hidratar, piscando a cada carga.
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
      />
    </AdminShell>
  );
}
