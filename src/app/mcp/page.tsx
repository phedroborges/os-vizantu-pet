import { AdminShell } from "@/components/admin-shell";
import { McpHub } from "@/components/mcp-hub";
import { requirePageAccess } from "@/lib/page-guard";
import { listAllMemberListAccess, listAllProjectAccess, listMembers, listProjects } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const metadata = { title: "MCP — Vizantu OS" };

export default async function McpPage() {
  const user = await requirePageAccess("mcp");
  const [members, projects, projectAccess, listAccess] = await Promise.all([
    listMembers(),
    listProjects(),
    listAllProjectAccess(),
    listAllMemberListAccess(),
  ]);
  return (
    <AdminShell active="mcp" user={user}>
      <McpHub
        user={user}
        people={{
          members,
          projects,
          projectAccess,
          listAccess,
        }}
      />
    </AdminShell>
  );
}
