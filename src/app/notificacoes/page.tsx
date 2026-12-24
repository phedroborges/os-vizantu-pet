import { AdminShell } from "@/components/admin-shell";
import { NotificationsView } from "@/components/notifications-view";
import { todayIso } from "@/lib/dates";
import { requirePageAccess } from "@/lib/page-guard";
import { listMembers, listNotificationsForMember, listNotificationTasks, listProjects } from "@/lib/storage";

export const dynamic = "force-dynamic";
export default async function NotificationsPage() {
  const user = await requirePageAccess("notificacoes");
  const [notifications, members, projects] = await Promise.all([
    listNotificationsForMember(user.id, 300),
    listMembers(),
    listProjects(),
  ]);
  const tasks = await listNotificationTasks(notifications.flatMap((item) => item.taskId || []));
  return (
    <AdminShell active="notificacoes" user={user}>
      <NotificationsView
        initialNotifications={notifications}
        tasks={tasks}
        members={members.map(({ id, name, avatarUrl }) => ({ id, name, avatarUrl }))}
        projects={projects.map(({ id, name, avatarUrl, avatarColor }) => ({ id, name, avatarUrl, avatarColor }))}
        today={todayIso()}
      />
    </AdminShell>
  );
}
