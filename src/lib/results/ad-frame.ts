import type { AdPreview } from "./types";

// A capa viaja sozinha. O vídeo original do computador nunca é enviado.
function jpeg(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 640 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx || !width || !height) throw new Error("Imagem inválida");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.7, 0.5, 0.32]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length < 180000) return url;
  }
  throw new Error("Imagem muito grande");
}

const pending = new Map<string, Promise<string>>();
export function firstFrame(url: string): Promise<string> {
  const known = pending.get(url);
  if (known) return known;
  const frame = new Promise<string>((resolve, reject) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const timer = setTimeout(() => finish(false), 15000);
    function finish(ok: boolean) {
      clearTimeout(timer);
      video.onloadeddata = video.onerror = null;
      try {
        if (!ok) throw new Error("Vídeo indisponível");
        resolve(jpeg(video, video.videoWidth, video.videoHeight));
      } catch (error) {
        reject(error);
      } finally {
        video.removeAttribute("src");
        video.load();
      }
    }
    video.onloadeddata = () => finish(true);
    video.onerror = () => finish(false);
    video.src = url;
  }).finally(() => pending.delete(url));
  pending.set(url, frame);
  return frame;
}

export async function coverFromFile(file: File) {
  if (file.type.startsWith("video/")) {
    const url = URL.createObjectURL(file);
    try {
      return await firstFrame(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const image = await createImageBitmap(file);
  try {
    return jpeg(image, image.width, image.height);
  } finally {
    image.close();
  }
}

export async function coverFromSource(media: AdPreview) {
  if (media.poster) {
    try {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.src = media.poster;
      await image.decode();
      return jpeg(image, image.naturalWidth, image.naturalHeight);
    } catch {
      if (!media.video) throw new Error("Imagem indisponível");
    }
  }
  if (!media.video) throw new Error("Sem vídeo");
  return firstFrame(media.video);
}
