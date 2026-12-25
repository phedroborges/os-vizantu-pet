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
