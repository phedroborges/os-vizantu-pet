import { MAX_POSTER } from "./cover-input";

// A capa sai do próprio anúncio na Meta, sem ninguém escolher arquivo.
// Sem META_ADS_TOKEN nada é chamado e a escolha manual continua valendo.
const API = "https://graph.facebook.com/v27.0/";
const WAIT = 6000;
const RETRY = 60 * 60 * 1000;
const failed = new Map<string, number>();

async function read(id: string, query: string, token: string, signal: AbortSignal) {
  const response = await fetch(API + id + "?" + query, { headers: { Authorization: "Bearer " + token }, signal });
  return response.ok ? response.json() : null;
}

async function fetchCover(key: string, token: string) {
  const [, kind, id] = /^(creative|ad):(\d+)$/.exec(key) ?? [];
  if (!id) return null;
  const signal = AbortSignal.timeout(WAIT);
  const creative = kind === "ad" ? (await read(id, "fields=creative{id}", token, signal))?.creative?.id : id;
  if (!creative || !/^\d+$/.test(creative)) return null;
  for (const [width, height] of [
    [540, 960],
    [360, 640],
  ]) {
    const size = "fields=thumbnail_url&thumbnail_width=" + width + "&thumbnail_height=" + height;
    const url = (await read(creative, size, token, signal))?.thumbnail_url;
    if (typeof url !== "string" || !/^https:\/\/[a-z0-9.-]+\.(?:fbcdn\.net|cdninstagram\.com)\//i.test(url))
      return null;
    const image = await fetch(url, { signal });
    if (!image.ok || !image.headers.get("content-type")?.startsWith("image/jpeg")) return null;
    const poster = "data:image/jpeg;base64," + Buffer.from(await image.arrayBuffer()).toString("base64");
    if (poster.length <= MAX_POSTER) return poster;
  }
  return null;
}

/** Capas dos anúncios pedidos. O que a Meta não entregar fica de fora e só é tentado de novo depois de uma hora. */
export async function metaCovers(keys: string[]): Promise<Map<string, string>> {
  const token = process.env.META_ADS_TOKEN;
  const found = new Map<string, string>();
  if (!token) return found;
  const due = [...new Set(keys)].filter((key) => Date.now() - (failed.get(key) ?? 0) > RETRY).slice(0, 25);
  await Promise.all(
    due.map(async (key) => {
      const poster = await fetchCover(key, token).catch(() => null);
      if (poster) found.set(key, poster);
      else failed.set(key, Date.now());
    }),
  );
  return found;
}
