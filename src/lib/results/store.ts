import { prepareAdTables, previewsOf } from "./ad-media";
import { metaCovers } from "./meta-cover";
import { getSupabase } from "../supabase-client";
import type { AdPreview, ProjectResult, ResultsReport } from "./types";

type Row = { id: string; project_id: string; title: string; report: ResultsReport; created_at: string };

/** Os relatórios de um cliente, do mais novo para o mais antigo. */
export async function listProjectResults(projectId: string): Promise<ProjectResult[]> {
  const { data, error } = await getSupabase()
    .from("project_results")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return withCovers(
    projectId,
    (data as Row[]).map((row) => ({
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      report: row.report,
      createdAt: row.created_at,
    })),
  );
}

export async function findProjectResult(
  projectId: string,
  id: string,
  fetchCovers = true,
): Promise<ProjectResult | null> {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const { data, error } = await getSupabase()
    .from("project_results")
    .select("id,project_id,title,report,created_at")
    .eq("project_id", projectId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const result: ProjectResult = {
    id: data.id,
    projectId: data.project_id,
    title: data.title,
    report: data.report,
    createdAt: data.created_at,
  };
  if (fetchCovers) return (await withCovers(projectId, [result]))[0];
  prepareAdTables(result.report, result.id);
  return result;
}

async function withCovers(projectId: string, results: ProjectResult[]) {
  for (const result of results) prepareAdTables(result.report, result.id);
  await coversFor(projectId, results.flatMap((r) => previewsOf(r.report)));
  return results;
}

/** Coloca a capa em cada anúncio: a guardada ou, na primeira vez, a que a Meta entregar. */
export async function coversFor(projectId: string, previews: AdPreview[]) {
  if (!previews.length) return;
  const { data, error } = await getSupabase()
    .from("project_ad_covers")
    .select("media_key,poster")
    .eq("project_id", projectId);
  if (error) return;
  const covers = new Map<string, string>(data.map((item) => [item.media_key, item.poster]));
  const fresh = await metaCovers(previews.flatMap(({ key }) => (key && !covers.has(key) ? [key] : [])));
  if (fresh.size) {
    const rows = [...fresh].map(([media_key, poster]) => ({ project_id: projectId, media_key, poster }));
    // Se não gravar, a capa ainda aparece agora e é buscada de novo na próxima vez.
    await getSupabase().from("project_ad_covers").upsert(rows);
    for (const [key, poster] of fresh) covers.set(key, poster);
  }
  for (const preview of previews) preview.poster = covers.get(preview.key!) ?? preview.poster;
}
