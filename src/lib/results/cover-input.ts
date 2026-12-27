import type { AdPreview } from "./types";

/** O mesmo limite da coluna `poster` em `project_ad_covers`. */
export const MAX_POSTER = 180000;

export async function coverInput(request: Request, previews: AdPreview[]) {
  if (
    !request.headers.get("content-type")?.startsWith("application/json") ||
    Number(request.headers.get("content-length") || Infinity) > 185000
  )
    return;
  const data = await request.json().catch(() => null);
  if (
    typeof data?.key !== "string" ||
    !data.key ||
    data.key.length > 512 ||
    typeof data.poster !== "string" ||
    data.poster.length > MAX_POSTER ||
    !/^data:image\/jpeg;base64,\/9j\/[a-z0-9+/]+={0,2}$/i.test(data.poster) ||
    !previews.some((item) => item.key === data.key)
  )
    return;
  return { key: data.key as string, poster: data.poster as string };
}
