"use client";
import { Download } from "lucide-react";
import { useState } from "react";
import { downloadContract } from "@/lib/contract-download";
import type { Contract } from "@/lib/types";

export function ContractDownload({ contract, main, fail }: { contract: Contract; main?: boolean; fail: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    fail("");
    try {
      await downloadContract(contract);
    } catch (error) {
      fail(error instanceof Error ? error.message : "Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className={main ? "os-new" : "pc-manage"} onClick={download} disabled={busy}>
      <Download size={16} /> {busy ? "Gerando…" : "Baixar PDF"}
    </button>
  );
}
