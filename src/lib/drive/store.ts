import { getSupabase } from "../supabase-client";
import type { DrivePlace } from "./files";

export async function getProjectDrive(projectId: string): Promise<DrivePlace | null> {
  const { data, error } = await getSupabase().from("project_drive").select("drive_id, drive_name").eq("project_id", projectId).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { id: data.drive_id, name: data.drive_name } : null;
}
export async function setProjectDrive(projectId: string, drive: DrivePlace | null) {
  const table = getSupabase().from("project_drive");
  const { error } = drive
    ? await table.upsert({ project_id: projectId, drive_id: drive.id, drive_name: drive.name, updated_at: new Date().toISOString() })
    : await table.delete().eq("project_id", projectId);
  if (error) throw new Error(error.message);
}
/** O drive de cada projeto que já escolheu um. */
export async function listProjectDrives(): Promise<Record<string, string>> {
  const { data, error } = await getSupabase().from("project_drive").select("project_id, drive_id");
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map((row) => [row.project_id, row.drive_id]));
}
