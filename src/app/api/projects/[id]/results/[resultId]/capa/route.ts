import { requireUser, isResponse, podeAbrirProjeto, semAcesso } from "@/lib/authz";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import { previewsOf } from "@/lib/results/ad-media";
import { coverInput } from "@/lib/results/cover-input";
import { findProjectResult } from "@/lib/results/store";
import { getSupabase } from "@/lib/supabase-client";

export async function POST(request: Request, { params }: { params: Promise<{ id: string; resultId: string }> }) {
  const user = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(user)) return user;
  const { id, resultId } = await params;
  if (!podeAbrirProjeto(user, id)) return semAcesso();
  const result = await findProjectResult(id, resultId, false);
  if (!result) return new Response(null, { status: 404 });
  const data = await coverInput(request, previewsOf(result.report));
  if (!data) return new Response(null, { status: 400 });
  const { error } = await getSupabase().from("project_ad_covers").upsert({
    project_id: id,
    media_key: data.key,
    poster: data.poster,
  });
  return new Response(null, { status: error ? 503 : 204 });
}
