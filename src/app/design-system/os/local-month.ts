// Só na prévia, só no computador: a leitura real de um mês, guardada fora do projeto
// para nunca ir ao GitHub. Sem o arquivo, a prévia mostra o exemplo inventado.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { TrafficMonth } from "@/lib/results/traffic";
import type { ServiceClient, ServiceContact } from "@/lib/service/report";
import type { ServiceReview } from "@/lib/service/review";

export type LocalMonth = { name: string; month: string; readAt: string; client: ServiceClient; contacts: ServiceContact[]; review: ServiceReview; traffic: TrafficMonth };

export async function readLocalMonth(): Promise<LocalMonth | undefined> {
  if (process.env.NODE_ENV !== "development") return undefined;
  const file = process.env.DADOS_LOCAIS ?? path.join(/* turbopackIgnore: true */ process.cwd(), "../../dados-locais/atendimento/casa-caramelo-2026-12.json");
  try {
    return JSON.parse(await readFile(file, "utf8")) as LocalMonth;
  } catch {
    return undefined;
  }
}
