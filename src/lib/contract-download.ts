import type { Contract } from "./types";

/** Baixa o PDF. A biblioteca só é carregada aqui, no clique. */
export async function downloadContract(contract: Contract): Promise<void> {
  const [{ buildContractPdf }, { loadContractAssets }] = await Promise.all([import("./contract-pdf"), import("./contract-assets")]);
  const { pdf, filename } = buildContractPdf(contract, await loadContractAssets());
  await pdf.save(filename, { returnPromise: true });
}
