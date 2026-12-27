import sharp from "sharp";
import { graph } from "../meta/oauth";
import { metaToken } from "../meta/connection";
import { MAX_POSTER } from "./cover-input";

// A capa sai do próprio anúncio na Meta, sem ninguém escolher arquivo.
// Sem a Meta conectada nada é chamado e a escolha manual continua valendo.
/** Poucas por vez: a Meta limita as consultas. As outras entram nas próximas visitas. */
const MOST = 10;
const WAIT = 6000;
const RETRY = 60 * 60 * 1000;
const failed = new Map<string, number>();

async function fetchCover(key: string, token: string) {
  const [, kind, id] = /^(creative|ad):(\d+)$/.exec(key) ?? [];
  if (!id) return null;
  const creative = kind === "ad" ? (await graph<{ creative?: { id?: string } }>(id, { fields: "creative{id}" }, token, WAIT)).creative?.id : id;
  if (!creative || !/^\d+$/.test(creative)) return null;
  for (const [width, height] of [
    [540, 960],
    [360, 640],
  ]) {
    const size = { fields: "thumbnail_url", thumbnail_width: String(width), thumbnail_height: String(height) };
    const url = (await graph<{ thumbnail_url?: string }>(creative, size, token, WAIT)).thumbnail_url;
    if (typeof url !== "string" || !/^https:\/\/[a-z0-9.-]+\.(?:fbcdn\.net|cdninstagram\.com)\//i.test(url))
      return null;
    const image = await fetch(url, { signal: AbortSignal.timeout(WAIT) });
    const type = image.headers.get("content-type") ?? "";
    if (!image.ok || !/^image\/(jpeg|png|webp|avif)/.test(type)) return null;
    const file = Buffer.from(await image.arrayBuffer());
    // A Meta entrega parte das capas em PNG, e a tabela só guarda JPEG.
    const jpeg = type.startsWith("image/jpeg") ? file : await sharp(file).jpeg({ quality: 82 }).toBuffer();
    const poster = "data:image/jpeg;base64," + jpeg.toString("base64");
    if (poster.length <= MAX_POSTER) return poster;
  }
  return null;
}

/** Capas dos anúncios pedidos. O que a Meta não entregar fica de fora e só é tentado de novo depois de uma hora. */
export async function metaCovers(keys: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const due = [...new Set(keys)].filter((key) => Date.now() - (failed.get(key) ?? 0) > RETRY).filter((key) => /^(creative|ad):\d+$/.test(key)).slice(0, MOST);
  if (!due.length) return found;
  const token = await metaToken().catch(() => null);
  if (!token) return found;
  await Promise.all(
    due.map(async (key) => {
      const poster = await fetchCover(key, token).catch(() => null);
      if (poster) found.set(key, poster);
      else failed.set(key, Date.now());
    }),
  );
  return found;
}
