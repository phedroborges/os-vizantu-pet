// Lê a pasta do Drive que a equipe cola na demanda e devolve as artes e os
// vídeos prontos para aparecer no portal. Ninguém precisa colar link de arquivo.
//
// Funciona com pasta compartilhada como "qualquer pessoa com o link" e a chave
// GOOGLE_DRIVE_API_KEY. Sem chave, sem permissão ou com o Drive fora do ar, a
// lista volta vazia e o portal mostra o botão de abrir a pasta, como sempre foi.

/** `video` toca no player do portal, com `src` (o player do Google) de reserva.
 * `stream` só vem na prévia; no portal o endereço sai da demanda. */
export type DriveMedia = { id: string; name: string; kind: "image" | "video" | "frame"; src: string; poster?: string; stream?: string };

type DriveFile = { id: string; name: string; mimeType: string; resourceKey?: string };

const ID = /^[\w-]{10,}$/;

export function parseDriveLink(link: string): { type: "folder" | "file"; id: string; resourceKey?: string } | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.hostname !== "drive.google.com") return null;
  const folder = url.pathname.match(/\/folders\/([^/]+)/)?.[1];
  const id = folder || url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || url.searchParams.get("id") || "";
  if (!ID.test(id)) return null;
  const resourceKey = url.searchParams.get("resourcekey") || undefined;
  const type = folder || /folder/i.test(url.pathname) ? "folder" : "file";
  return { type, id, ...(resourceKey && /^[\w-]+$/.test(resourceKey) ? { resourceKey } : {}) };
}

function toMedia(file: DriveFile): DriveMedia | null {
  const key = file.resourceKey ? `resourcekey=${encodeURIComponent(file.resourceKey)}` : "";
  const picture = `https://drive.google.com/thumbnail?id=${file.id}&sz=w1200${key && `&${key}`}`;
  const player = `https://drive.google.com/file/d/${file.id}/preview${key && `?${key}`}`;
  if (file.mimeType.startsWith("image/")) return { id: file.id, name: file.name, kind: "image", src: picture };
  if (file.mimeType.startsWith("video/")) return { id: file.id, name: file.name, kind: "video", src: player, poster: picture };
  if (file.mimeType === "application/pdf") return { id: file.id, name: file.name, kind: "frame", src: player };
  return null;
}

const FOLDER = "application/vnd.google-apps.folder";

async function listFolder(id: string, key: string, resourceKey?: string): Promise<DriveFile[]> {
  const query = new URLSearchParams({
    q: `'${id}' in parents and trashed = false`, fields: "files(id,name,mimeType,resourceKey)", pageSize: "100",
    supportsAllDrives: "true", includeItemsFromAllDrives: "true",
  });
  const response = await fetch(`https://www.googleapis.com/drive/v3/files?${query}`, {
    headers: { "X-Goog-Api-Key": key, ...(resourceKey ? { "X-Goog-Drive-Resource-Keys": `${id}/${resourceKey}` } : {}) },
    cache: "no-store", signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { files = [] } = await response.json() as { files?: DriveFile[] };
  // "2.png" vem antes de "10.png": é a ordem das telas do carrossel.
  return files.sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
}

export async function listDriveMedia(link: string): Promise<DriveMedia[]> {
  const target = parseDriveLink(link);
  if (!target) return [];
  if (target.type === "file") return [{ id: target.id, name: "Material", kind: "frame", src: `https://drive.google.com/file/d/${target.id}/preview${target.resourceKey ? `?resourcekey=${target.resourceKey}` : ""}` }];
  const key = process.env.GOOGLE_DRIVE_API_KEY;
  if (!key) return [];
  try {
    const files = await listFolder(target.id, key, target.resourceKey);
    const media = files.map(toMedia).filter((file): file is DriveMedia => file !== null);
    if (media.length) return media;
    // Nos carrosséis as telas ficam na subpasta "images". As outras, como
    // "Assets", são material de trabalho e não aparecem para o cliente.
    const images = files.find((file) => file.mimeType === FOLDER && /^(images?|imagens?|imagem)$/i.test(file.name.trim()));
    if (!images) return [];
    return (await listFolder(images.id, key, images.resourceKey)).map(toMedia).filter((file): file is DriveMedia => file !== null);
  } catch (error) {
    console.error("[drive] pasta não pôde ser lida:", error instanceof Error ? error.message : "erro");
    return [];
  }
}

// O player pede o vídeo em vários pedaços: a pasta não é relida a cada um.
const videosByLink = new Map<string, { until: number; videos: DriveMedia[] }>();

async function folderVideo(link: string, id: string) {
  const known = videosByLink.get(link);
  let videos = known && known.until > Date.now() ? known.videos : null;
  if (!videos) {
    videos = (await listDriveMedia(link)).filter((file) => file.kind === "video");
    if (videosByLink.size > 200) videosByLink.clear();
    if (videos.length) videosByLink.set(link, { until: Date.now() + 5 * 60_000, videos });
  }
  return videos.find((file) => file.id === id);
}

/** Entrega um vídeo da pasta, no pedaço que o player pediu. Só vale para arquivo
 * que está na pasta da demanda, e a chave do Drive nunca chega ao navegador. */
export async function streamDriveVideo(link: string, id: string, request: Request): Promise<Response> {
  const key = process.env.GOOGLE_DRIVE_API_KEY;
  const file = key ? await folderVideo(link, id) : undefined;
  if (!key || !file) return new Response(null, { status: 404 });
  const range = request.headers.get("range");
  const resourceKey = parseDriveLink(file.src)?.resourceKey;
  try {
    const upstream = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, {
      headers: { "X-Goog-Api-Key": key, ...(range ? { Range: range } : {}), ...(resourceKey ? { "X-Goog-Drive-Resource-Keys": `${id}/${resourceKey}` } : {}) },
      cache: "no-store", signal: request.signal,
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      if (upstream.status !== 416) console.error("[drive] vídeo não pôde ser lido:", upstream.status);
      return new Response(null, { status: upstream.status === 416 ? 416 : 502 });
    }
    const headers = new Headers({ "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
    for (const name of ["content-type", "content-length", "content-range"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (error) {
    if (!request.signal.aborted) console.error("[drive] vídeo não pôde ser lido:", error instanceof Error ? error.name : "erro");
    return new Response(null, { status: 502 });
  }
}
