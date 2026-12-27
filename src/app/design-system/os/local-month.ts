// Só na prévia, só no computador: a leitura real de um mês, guardada fora do projeto
// para nunca ir ao GitHub. Sem o arquivo, a prévia mostra o exemplo inventado.
import { createHash } from "node:crypto";
import { previewFor } from "@/lib/results/ad-media";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { TrafficMonth } from "@/lib/results/traffic";
import type { ServiceClient, ServiceContact } from "@/lib/service/report";
import type { ServiceReview } from "@/lib/service/review";

export type LocalMonth = {
  name: string;
  month: string;
  readAt: string;
  client: ServiceClient;
  contacts: ServiceContact[];
  review: ServiceReview;
  traffic: TrafficMonth;
};

import type { EvidenceFile } from "@/lib/service/evidence";

export const dataFile = () =>
  process.env.DADOS_LOCAIS ??
  path.join(/* turbopackIgnore: true */ process.cwd(), "../../dados-locais/atendimento/casa-caramelo-2026-12.json");
export async function readEvidence(): Promise<(EvidenceFile & { leads: Record<string, string> }) | undefined> {
  if (process.env.NODE_ENV !== "development" || process.env.VIZANTU_PREVIEW !== "1") return;
  try {
    return JSON.parse(await readFile(dataFile() + ".provas.json", "utf8"));
  } catch {
    return;
  }
}

export async function readLocalMonth(): Promise<LocalMonth | undefined> {
  if (process.env.NODE_ENV !== "development" || process.env.VIZANTU_PREVIEW !== "1") return;
  try {
    const month = JSON.parse(await readFile(dataFile(), "utf8")) as LocalMonth;
    const summary = (await readEvidence())?.summary;
    if (summary && summary.month === month.month && summary.readAt === month.readAt) month.review.evidence = summary;
    if (month.traffic) {
      await attachPreviews(month);
      await applyLocalCovers(month);
      const valid = month.contacts.filter((c) => c.source === "meta" && !month.client.ignore?.includes(c.id));
      const before = valid.filter((c) => Date.parse(c.first) < Date.parse(month.month + "-01T00:00:00-03:00")).length;
      if (before && valid.length === month.traffic.buyers.contacts)
        month.traffic.notes.unshift(
          "Dos " +
            valid.length +
            " contatos de anúncio, " +
            (valid.length - before) +
            " iniciaram a conversa neste mês e " +
            before +
            (before === 1 ? " já tinha histórico." : " já tinham histórico."),
        );
    }
    return month;
  } catch {
    return undefined;
  }
}

// Arquivos de apresentação separados das conversas e dos originais do Drive.
type MediaIndex = {
  name: string;
  month: string;
  readAt: string;
  items: { group: "ads" | "profile"; name: string; key: string; title: string; poster?: boolean; video?: boolean }[];
};

export async function readMediaIndex(): Promise<MediaIndex | undefined> {
  if (process.env.NODE_ENV !== "development" || process.env.VIZANTU_PREVIEW !== "1") return;
  try {
    const index: MediaIndex = JSON.parse(await readFile(dataFile() + ".midias/index.json", "utf8"));
    if (index.items.every((item) => /^[a-z0-9_-]+$/.test(item.key) && ["ads", "profile"].includes(item.group)))
      return index;
  } catch {
    // A mídia é opcional. O relatório continua disponível sem ela.
  }
}

async function attachPreviews(month: LocalMonth) {
  const index = await readMediaIndex();
  if (!index || index.month !== month.month || index.readAt !== month.readAt || index.name !== month.name) return;
  for (const item of index.items) {
    const matches = month.traffic[item.group].filter((ad) => ad.name === item.name);
    if (matches.length !== 1) continue;
    const base = "/design-system/os/midia/" + item.key;
    matches[0].preview = {
      title: item.title,
      poster: item.poster === false ? undefined : base + ".jpg",
      video: item.video ? base + ".mp4" : undefined,
    };
  }
}

export function savedCoverPath(name: string, key: string) {
  return (
    path.dirname(dataFile()) +
    "/.capas/" +
    createHash("sha256")
      .update(JSON.stringify([name, key]))
      .digest("hex") +
    ".jpg"
  );
}

export function localPreviews(month: LocalMonth) {
  return [...month.traffic.ads, ...month.traffic.profile].flatMap((a) => (a.preview ? [a.preview] : []));
}

async function applyLocalCovers(month: LocalMonth) {
  for (const group of ["ads", "profile"] as const) {
    await Promise.all(
      month.traffic[group].map(async (ad, i) => {
        const scope = month.month + ":" + group;
        const unique = month.traffic[group].filter((a) => a.name === ad.name).length === 1;
        ad.preview = previewFor(ad, unique ? scope : scope + ":" + i, ad.name) ?? undefined;
        if (!ad.preview?.key) return;
        const saved = await readFile(savedCoverPath(month.name, ad.preview.key)).catch(() => null);
        if (saved) ad.preview.poster = "data:image/jpeg;base64," + saved.toString("base64");
      }),
    );
  }
}
