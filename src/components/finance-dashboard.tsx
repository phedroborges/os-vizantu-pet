"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FinanceContracts } from "@/components/finance-contracts";
import { FinanceTeam } from "@/components/finance-team";
import { VzLoading } from "@/components/vz/loading";
import { currentMonthKey } from "@/lib/dates";
import type { BookData } from "@/lib/finance/book";
import type { Closing, FinanceData } from "@/lib/finance/types";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";

export type FinanceTab = "contratos" | "equipe";
type Data = { contratos?: BookData; equipe?: FinanceData };
const TABS: [FinanceTab, string][] = [["contratos", "Contratos"], ["equipe", "Equipe criativa"]];

export function FinanceDashboard({ start = {}, base = "", request = sendRequest, openInvoice }: {
  start?: { aba?: string; mes?: string; pessoa?: string };
  /** Início dos endereços: vazio no sistema, o da prévia na prévia. */
  base?: string;
  request?: SendRequest;
  openInvoice?: (closing: Closing) => void;
}) {
  const now = currentMonthKey();
  const [tab, setTab] = useState<FinanceTab>(start.aba === "equipe" ? "equipe" : "contratos");
  const [month, setMonth] = useState(/^\d{4}-(0[1-9]|1[0-2])$/.test(start.mes || "") ? start.mes! : now);
  const [person, setPerson] = useState(start.pessoa || "");
  const [data, setData] = useState<Data>({});
  const [error, setError] = useState("");
  // Uma resposta antiga não pode passar por cima da mais nova.
  const latest = useRef(0);

  const load = useCallback(async (section: FinanceTab) => {
    const id = ++latest.current;
    try {
      const response = await request(`/api/financeiro?section=${section === "equipe" ? "production" : "contracts"}`, { cache: "no-store" });
      const problem = response.ok ? "" : await responseError(response, "abrir o Financeiro");
      const body = response.ok ? await response.json() : undefined;
      if (id !== latest.current) return;
      setError(problem);
      if (body) setData((current) => ({ ...current, [section]: body }));
    } catch {
      if (id === latest.current) setError(networkError("abrir o Financeiro"));
    }
  }, [request]);
  useEffect(() => {
    // O resultado chega depois; nada muda na tela de forma síncrona.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(tab);
  }, [load, tab]);

  /** Aba, mês e pessoa ficam no endereço: recarregar volta para o mesmo lugar. */
  function go(next: { tab?: FinanceTab; month?: string; person?: string }) {
    const to = { tab, month, person, ...next };
    if (to.tab === "contratos") to.person = "";
    if (to.tab === "equipe" && to.month > now) to.month = now;
    setTab(to.tab);
    setMonth(to.month);
    setPerson(to.person);
    if (to.tab !== tab) setError("");
    const query = new URLSearchParams({ ...(to.tab === "equipe" ? { aba: "equipe" } : {}), ...(to.month === now ? {} : { mes: to.month }), ...(to.person ? { pessoa: to.person } : {}) }).toString();
    window.history.replaceState(null, "", window.location.pathname + (query ? "?" + query : ""));
    if (to.tab !== tab || to.person !== person) window.scrollTo({ top: 0 });
  }

  /** Devolve o texto do erro, ou vazio quando deu certo e a tela já está em dia. */
  async function send(body: Record<string, unknown>): Promise<string> {
    try {
      const response = await request("/api/financeiro", jsonBody("POST", body));
      if (!response.ok) return await responseError(response, "salvar no Financeiro");
      await load(tab);
      return "";
    } catch {
      return networkError("salvar no Financeiro");
    }
  }

  const ready = data[tab];
  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page ct-page fn-page">
      <header className="os-title"><h1>Financeiro</h1></header>
      <nav className="os-tabs" aria-label="Financeiro">
        {TABS.map(([id, label]) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => go({ tab: id, person: "" })}>{label}</button>)}
      </nav>
      {error ? <div className="rl-alert" role="alert"><span>{error}</span><button type="button" onClick={() => void load(tab)}>Tentar de novo</button></div> : null}
      {!ready ? (error ? null : <VzLoading label="Somando…" />) : tab === "contratos" ? (
        <FinanceContracts data={data.contratos!} month={month} choose={(next) => go({ month: next })} base={base} act={async (body) => { const problem = await send(body); if (problem) setError(problem); return !problem; }} />
      ) : (
        <FinanceTeam data={data.equipe!} month={month > now ? now : month} choose={(next) => go({ month: next })} personId={person} open={(id) => go({ person: id })} base={base} request={request} send={send} reload={() => load("equipe")} openInvoice={openInvoice} />
      )}
    </main>
  );
}
