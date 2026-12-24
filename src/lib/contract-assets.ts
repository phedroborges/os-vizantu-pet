import { loadStatementAssets, type StatementAssets } from "./finance/statement-assets";

/** As fontes e a logo dos outros PDFs, mais a logo branca da capa. */
export type ContractAssets = StatementAssets & { logoWhite: string };

export async function loadContractAssets(): Promise<ContractAssets> {
  const [assets, response] = await Promise.all([loadStatementAssets(), fetch("/brand/vizantu-pdf-branca.png", { signal: AbortSignal.timeout(30_000) })]);
  if (!response.ok) throw new Error("Não foi possível carregar a identidade visual do PDF. Tente novamente.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return { ...assets, logoWhite: btoa(binary) };
}
