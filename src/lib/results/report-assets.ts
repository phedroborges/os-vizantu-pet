import { firstFrame } from "./ad-frame";
import { EMOJI, type ResultsImage } from "./report-pdf";
import type { ResultsReport } from "./types";

// O PDF aceita JPEG e PNG. Qualquer imagem do relatório é redesenhada num
// canvas e sai como JPEG: resolve WebP, limita o tamanho (um print de 4000 px
// deixaria o arquivo enorme) e entrega a largura e a altura de que o gerador
// precisa para manter a proporção.
const MAX_SIDE = 1600;

async function loadImage(url: string): Promise<ResultsImage> {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error("imagem indisponível");
  const bitmap = await createImageBitmap(await response.blob());
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas indisponível");
  // Fundo branco: transparência de PNG viraria preto no JPEG.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { data: canvas.toDataURL("image/jpeg", 0.88), width: canvas.width, height: canvas.height };
}

/** Desenha os emojis das mensagens com a fonte de emoji do próprio aparelho,
 * já que a fonte do PDF não os tem. O que não puder ser desenhado fica de
 * fora, e o gerador tira o emoji do texto. */
export function loadReportEmoji(report: ResultsReport): Record<string, ResultsImage> {
  const symbols = new Set(report.sections.flatMap((section) => [...(section.callouts ?? []).map((item) => item.title), ...(section.triggers ?? []).map((item) => item.message)].flatMap((value) => value.match(EMOJI) ?? [])));
  const drawn: Record<string, ResultsImage> = {};
  for (const symbol of symbols) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const context = canvas.getContext("2d");
    if (!context) continue;
    context.font = '78px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(symbol, 48, 53);
    drawn[symbol] = { data: canvas.toDataURL("image/png"), width: 96, height: 96 };
  }
  return drawn;
}

/** Carrega as imagens do relatório. A que falhar fica de fora do PDF, e a
 * lista de falhas volta para a tela avisar. */
export async function loadReportImages(report: ResultsReport): Promise<{ images: Record<string, ResultsImage>; failed: string[] }> {
  const sources = new Map<string, {poster?: string; video?: string}>();
  for (const section of report.sections) {
    for (const image of section.images ?? []) sources.set(image.url, {poster: image.url});
    for (const item of section.table?.previews ?? []) {
      const url = item?.poster || item?.video;
      if (item && url) sources.set(url, item);
    }
  }
  const images: Record<string, ResultsImage> = {};
  const failed: string[] = [];
  await Promise.all([...sources].map(async ([url, item]) => {
    if (item.poster) {
      try { images[url] = await loadImage(item.poster); return; } catch { /* Tenta o vídeo. */ }
    }
    try {
      if (!item.video) throw new Error();
      images[url] = await loadImage(await firstFrame(item.video));
    } catch { failed.push(url); }
  }));
  return { images, failed };
}
