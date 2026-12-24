import { getSupabase } from "../supabase-client";
import type { ProjectResult, ResultsReport } from "./types";

type Row = { id: string; project_id: string; title: string; report: ResultsReport; created_at: string };

/** Os relatórios de um cliente, do mais novo para o mais antigo. */
export async function listProjectResults(projectId: string): Promise<ProjectResult[]> {
  const { data, error } = await getSupabase()
    .from("project_results")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data as Row[]).map((row) => ({
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    report: row.report,
    createdAt: row.created_at,
  }));
}

export async function findProjectResult(projectId: string, id: string): Promise<ProjectResult | null> {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const { data, error } = await getSupabase()
    .from("project_results")
    .select("id,project_id,title,report,created_at")
    .eq("project_id", projectId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data
    ? { id: data.id, projectId: data.project_id, title: data.title, report: data.report, createdAt: data.created_at }
    : null;
}
