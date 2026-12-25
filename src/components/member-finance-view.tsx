"use client";

import { Tally } from "@/components/tally";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { InvoiceLink, InvoiceUpload, FormatCounts, MonthPicker, MonthTag, PdfButton, PieceList, plural, reais, shortMonth, WaitingList } from "@/components/finance-month";
import { PriceTable } from "@/components/finance-team";
import { shortDate } from "@/lib/contract-summary";
import { currentMonthKey, monthLabel } from "@/lib/dates";
import type { PersonFinance } from "@/lib/finance/team";
import type { Closing } from "@/lib/finance/types";
import { sendRequest, type SendRequest } from "@/lib/send-request";

const RECENT = 6;

/** O que a pessoa do criativo vê: as peças dela, o valor e a nota fiscal. */
export function MemberFinanceView({ data, startMonth, base = "", request = sendRequest, openInvoice, reload }: {
  data: PersonFinance;
  startMonth?: string;
  base?: string;
  request?: SendRequest;
  openInvoice?: (closing: Closing) => void;
  reload?: () => void;
}) {
  const router = useRouter();
  const now = currentMonthKey();
  const [value, setValue] = useState(data.months.some((item) => item.month === startMonth) ? startMonth! : now);
  const [problem, setProblem] = useState("");
  const [all, setAll] = useState(false);
  const month = data.months.find((item) => item.month === value) ?? data.months[0];
  const { closing } = month;
  const refresh = reload ?? (() => router.refresh());
  // Mês fechado sem nota é o que ela precisa resolver, esteja em que mês estiver.
  const missing = data.months.filter((item) => item.closing && !item.closing.invoiceUploadedAt && item.month !== month.month);
  const others = data.months.filter((item) => item.month !== now && (item.total || item.pieces.length));
  function choose(next: string) {
    setProblem("");
    setValue(next);
    window.history.replaceState(null, "", window.location.pathname + (next === now ? "" : "?mes=" + next));
  }
  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page ct-page fn-page">
      <header className="os-title"><h1>Meu financeiro</h1></header>
      {problem ? <div className="rl-alert" role="alert"><span>{problem}</span></div> : null}
      {missing.length ? (
        <div className="rl-alert">
          <span>Falta a nota fiscal de {missing.slice(0, 3).map((item) => shortMonth(item.month)).join(", ")}{missing.length > 3 ? ` e mais ${missing.length - 3}` : ""}.</span>
          <button type="button" onClick={() => choose(missing[0].month)}>Abrir {shortMonth(missing[0].month)}</button>
        </div>
      ) : null}
      <section className="pl-surface fn-total" data-single="true">
        <div>
          <MonthPicker value={month.month} change={choose} months={data.months.map((item) => item.month)} />
          <h2>{month.state === "pago" ? "Você recebeu de" : month.state === "fechado" ? "Você tem a receber de" : "Até agora em"} {shortMonth(month.month)}</h2>
          <p className="fn-big"><Tally>{reais(month.total)}</Tally></p>
          <p className="fn-move">
            {closing?.paidOn ? `Pago em ${shortDate(closing.paidOn)}` : closing ? "Mês fechado. Emita a nota neste valor e envie por aqui." : month.month === now ? "O mês fecha sozinho no dia 1º" : "Ainda não foi fechado"}
          </p>
          <div className="pl-actions">
            {closing ? <InvoiceUpload closing={closing} request={request} done={refresh} fail={setProblem} main /> : null}
            {closing ? <InvoiceLink closing={closing} open={openInvoice} /> : null}
            {month.pieces.length || month.others.length ? <PdfButton month={month} person={data.member} fail={setProblem} /> : null}
          </div>
        </div>
        <FormatCounts pieces={month.pieces} />
      </section>
      {month.pieces.length || month.others.length ? <PieceList key={month.month} month={month} base={base} /> : (
        <div className="rl-empty pl-surface">
          <span className="rl-dog" data-dog="pastor" aria-hidden="true" />
          <h2>Nada aprovado em {shortMonth(month.month)}</h2>
          <p>A peça entra aqui no dia em que é aprovada.{data.waiting.inProgress ? ` Você tem ${plural(data.waiting.inProgress, "tarefa", "tarefas")} em andamento.` : ""}</p>
        </div>
      )}
      {month.month === now ? <WaitingList waiting={data.waiting} base={base} own /> : null}
      {others.length ? (
        <section className="fn-extras">
          <h2>Meses anteriores</h2>
          <div className="pl-surface">
            {(all ? others : others.slice(0, RECENT)).map((item) => (
              <button type="button" className="pl-grid pl-entry fn-history" key={item.month} aria-current={item.month === month.month ? "true" : undefined} onClick={() => { choose(item.month); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                <span className="cm-cell"><strong>{monthLabel(item.month)}</strong><small>{plural(item.pieces.length, "peça", "peças")}</small></span>
                <span className="cm-cell fn-amount"><strong>{reais(item.total)}</strong></span>
                <span className="fn-state"><MonthTag month={item} own />{item.closing ? <small>{item.closing.invoiceUploadedAt ? "Nota enviada" : "Falta a nota"}</small> : null}</span>
              </button>
            ))}
            {!all && others.length > RECENT ? <button type="button" className="rl-more" onClick={() => setAll(true)}>Ver todos os meses</button> : null}
          </div>
        </section>
      ) : null}
      {month.salary ? null : <PriceTable rates={data.rates} />}
    </main>
  );
}
