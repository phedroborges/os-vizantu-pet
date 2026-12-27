import type { AdPreview, ResultsReport } from "./types";

// Campos aceitos no fechamento e na importação de criativos.
export type AdSource = {
  preview?: AdPreview;
  creativeId?: string;
  adId?: string;
  ad_id?: string;
  creative_id?: string;
  thumbnail_url?: string;
  image_url?: string;
  video_url?: string;
  creative?: { id?: string; thumbnail_url?: string; image_url?: string; video_url?: string };
};

export function previewFor(ad: AdSource, scope: string, name: string): AdPreview | null {
  if (/^(?:outros?(?:\s+\d+)?(?:\s+an[uú]ncios?)?|total(?: geral)?|subtotal)$/i.test(name.trim())) return null;
  const id = ad.creativeId || ad.creative_id || ad.creative?.id;
  const adId = ad.adId || ad.ad_id;
  const source = ad.preview;
  const key = source?.key || (id ? "creative:" + id : adId ? "ad:" + adId : scope + ":" + name);
  const poster =
    source?.poster || ad.image_url || ad.creative?.image_url || ad.thumbnail_url || ad.creative?.thumbnail_url;
  const video = source?.video || ad.video_url || ad.creative?.video_url;
  return { key, title: source?.title, poster, video };
}

// Relatórios antigos continuam funcionando. Colunas de mídia são consumidas
// aqui para não imprimir URLs nem mostrar os identificadores na tabela.
export function prepareAdTables(report: ResultsReport, reportId: string) {
  report.sections.forEach(({ table }, section) => {
    if (!table || (!table.previews && !/^(?:nome do )?an[uú]ncios?$/i.test(table.columns[0]?.trim()))) return;
    const fields = table.columns.map((column) => column.toLowerCase().trim());
    const keys = ["image_url", "thumbnail_url", "video_url", "creative_id", "ad_id"];
    const keep = (_: string, i: number) => !keys.includes(fields[i]);
    table.previews = table.rows.map((row, i) => {
      const get = (field: string) => row[fields.indexOf(field)];
      return previewFor(
        {
          preview: table.previews?.[i] ?? undefined,
          creativeId: get("creative_id"),
          adId: get("ad_id"),
          image_url: get("image_url"),
          thumbnail_url: get("thumbnail_url"),
          video_url: get("video_url"),
        },
        reportId + ":" + section + ":" + i,
        row[0],
      );
    });
    table.columns = table.columns.filter(keep);
    table.rows = table.rows.map((row) => row.filter(keep));
  });
}

export function previewsOf(report: ResultsReport) {
  return report.sections.flatMap((s) => s.table?.previews?.filter((a): a is AdPreview => !!a?.key) ?? []);
}
