"use client";

import { ArrowDownRight, ArrowUpRight, FileSignature } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { MonthPicker, plural, reais, shortMonth } from "@/components/finance-month";
import { shortDate } from "@/lib/contract-summary";
import { currentMonthKey, moveMonth, todayIso } from "@/lib/dates";
import { bookIssues, bookMoves, contractBook, type BookData, type BookMonth, type BookRow } from "@/lib/finance/book";
import { monthName } from "@/lib/finance/calculations";

const BEFORE = 5;
const WINDOW = 12;
const short = (month: string) => new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`)).replace(".", "");

function MonthBars({ months, value, choose }: { months: BookMonth[]; value: string; choose: (month: string) => void }) {
  const top = Math.max(1, ...months.map((month) => month.total));
  const current = currentMonthKey();
  const ongoing = months.some((month) => month.secured < month.total);
  return (
    <div className="fn-chart">
      <div className="fn-bars" role="group" aria-label="Valor contratado por mês">
        {months.map((item) => {
          const open = item.total - item.secured;
          const label = `${monthName(item.month)}: ${reais(item.total)}${open ? `, sendo ${reais(open)} de contrato que segue mês a mês` : ""}`;
          return (
            <button type="button" key={item.month} aria-pressed={item.month === value} aria-label={label} onClick={() => choose(item.month)}>
              <span className="fn-tip" aria-hidden="true">{reais(item.total)}</span>
              <i aria-hidden="true">
                {open ? <em style={{ height: `${(open / top) * 100}%` }} /> : null}
                {item.secured ? <b style={{ height: `${(item.secured / top) * 100}%` }} /> : null}
              </i>
              <small data-now={item.month === current}>{short(item.month)[0]}<span>{short(item.month).slice(1)}</span></small>
            </button>
          );
        })}
      </div>
      {ongoing ? <p className="fn-key"><span><b /> Dentro do prazo assinado</span><span><em /> Segue mês a mês</span></p> : null}
    </div>
  );
}

function Until({ row, today }: { row: BookRow; today: string }) {
  if (row.closedOn) return <><strong>{shortDate(row.closedOn)}</strong><small>Último dia</small></>;
  if (row.part) return <><strong>Parcela {row.part.number} de {row.part.of}</strong><small>Projeto fechado</small></>;
  if (!row.ends) return <><strong>Cadastro antigo</strong><small>Ainda sem contrato no sistema</small></>;
  if (row.openEnded) return row.ends < today ? <><strong>Mês a mês</strong><small>Até alguém encerrar</small></> : <><strong>{shortDate(row.ends)}</strong><small>Prazo mínimo</small></>;
  return <><strong>{shortDate(row.ends)}</strong><small data-late={row.ends < today}>{row.ends < today ? "Prazo terminou" : "Fim do prazo"}</small></>;
}

export function FinanceContracts({ data, month, choose, base, act }: {
  data: BookData;
  month: string;
  choose: (month: string) => void;
  base: string;
  /** Devolve verdadeiro quando deu certo. */
  act: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState("");
  const { confirm, ConfirmDialog } = useConfirm();
  const today = todayIso();
  const now = currentMonthKey();
  const { window, previous, selected, ahead } = useMemo(() => {
    let first = moveMonth(now, -BEFORE);
    const last = moveMonth(first, WINDOW - 1);
    if (month < first) first = month;
    else if (month > last) first = moveMonth(month, 1 - WINDOW);
    const [previous, selected] = contractBook(data, [moveMonth(month, -1), month]);
    return { window: contractBook(data, Array.from({ length: WINDOW }, (_, i) => moveMonth(first, i))), previous, selected, ahead: contractBook(data, Array.from({ length: 6 }, (_, i) => moveMonth(now, i + 1))).reduce((sum, item) => sum + item.secured, 0) };
  }, [data, month, now]);
  const projects = useMemo(() => new Map(data.projects.map((project) => [project.id, project])), [data.projects]);
  const { joined, left } = bookMoves(previous, selected);
  const issues = bookIssues(data, today);
  const difference = selected.total - previous.total;
  const name = (id?: string) => projects.get(id || "")?.name;
  const contractHref = (id: string) => `${base}/contratos?contrato=${id}`;

  async function run(key: string, body: Record<string, unknown>) {
    setBusy(key);
    await act(body);
    setBusy("");
  }
  async function stop(row: BookRow) {
    const client = name(row.projectId) || row.service;
    if (await confirm({ title: `Parar de contar ${client}?`, message: `O valor sai de ${monthName(month)} em diante. Os meses anteriores ficam como estão.`, confirmLabel: "Parar de contar" })) void run(row.key, { action: "stopManual", entryId: row.entryId });
  }

  const line = (row: BookRow, gone = false) => {
    const project = projects.get(row.projectId);
    const content = (
      <>
        <span className="pl-person">
          <Avatar name={project?.name || row.service} imageUrl={project?.avatarUrl} color={project?.avatarColor} size={40} />
          <span><strong>{project?.name || "Cliente removido"}</strong><small>{row.service}</small></span>
        </span>
        <span className="cm-cell fn-amount"><strong>{reais(row.amount)}</strong><small>{gone ? "saiu do mês" : row.part ? "nesta parcela" : "por mês"}</small></span>
        <span className="cm-cell"><Until row={row} today={today} /></span>
        <span className="fn-mark">
          {gone ? <span className="rl-tag" data-tone="red">Saiu</span> : joined.has(row.projectId) && !row.part ? <span className="rl-tag" data-tone="green">Entrou</span> : null}
          {row.entryId && !gone && !row.part ? <button type="button" className="pl-text" disabled={busy === row.key} onClick={() => void stop(row)}>{busy === row.key ? "Salvando…" : "Parar de contar"}</button> : null}
        </span>
      </>
    );
    return row.contractId ? <Link prefetch={false} className="pl-grid pl-entry fn-contracts" data-gone={gone} key={row.key} href={contractHref(row.contractId)}>{content}</Link> : <div className="pl-grid fn-contracts" data-gone={gone} key={row.key}>{content}</div>;
  };

  const nothing = !selected.rows.length && !selected.extras.length && !left.length;
  return (
    <>
      {issues.map((issue) => (
        <div className="rl-alert" key={issue.kind + issue.id}>
          <span>
            <strong>{name(issue.projectId) || issue.name}</strong>{" "}
            {issue.kind === "vencido" ? `está com o prazo do contrato terminado desde ${shortDate(issue.detail!)} e parou de contar.` : issue.kind === "fora" ? "tem contrato assinado, mas foi tirado da conta no Financeiro antigo." : "tem contrato assinado sem valor, início ou prazo, então não entra na conta."}
          </span>
          {issue.kind === "fora" ? <button type="button" disabled={busy === issue.id} onClick={() => void run(issue.id, { action: "importContract", contractId: issue.id, restore: true })}>Voltar a contar</button> : <Link className="pl-text" prefetch={false} href={contractHref(issue.id)}>Abrir contrato</Link>}
        </div>
      ))}
      <section className="pl-surface fn-total">
        <div>
          <MonthPicker value={month} change={choose} />
          <h2>{month > now ? "Já contratado para" : "Contratado em"} {shortMonth(month)}</h2>
          <p className="fn-big">{reais(selected.total)}</p>
          <p className="fn-move" data-tone={difference > 0 ? "up" : difference < 0 ? "down" : ""}>
            {difference > 0 ? <ArrowUpRight size={16} /> : difference < 0 ? <ArrowDownRight size={16} /> : null}
            {difference ? `${reais(Math.abs(difference))} a ${difference > 0 ? "mais" : "menos"} que ${shortMonth(previous.month)}` : `Igual a ${shortMonth(previous.month)}`}
          </p>
          <dl className="fn-facts">
            <div><dt>Clientes no mês</dt><dd>{new Set(selected.rows.map((row) => row.projectId)).size}</dd></div>
            <div><dt>Assinado para os próximos 6 meses</dt><dd>{reais(ahead)}</dd></div>
          </dl>
        </div>
        <MonthBars months={window} value={month} choose={choose} />
      </section>

      {nothing ? (
        <div className="rl-empty pl-surface">
          <FileSignature size={30} />
          <h2>Nenhum contrato em {shortMonth(month)}</h2>
          <p>Quando um contrato é marcado como assinado, o valor dele aparece aqui sozinho.</p>
          <Link className="os-new" prefetch={false} href={`${base}/contratos`}>Ver contratos</Link>
        </div>
      ) : null}
      {selected.rows.length || left.length ? (
        <div className="pl-surface">
          <div className="pl-grid pl-head fn-contracts"><span>Cliente</span><span>Valor</span><span>Vai até</span><span /></div>
          {selected.rows.map((row) => line(row))}
          {left.map((row) => line(row, true))}
        </div>
      ) : null}
      {selected.rows.length > 1 ? <p className="bc-hint">{plural(selected.rows.length, "contrato mensal", "contratos mensais")}. Para mudar um valor, mude no contrato.</p> : null}
      {selected.extras.length ? (
        <section className="fn-extras">
          <h2>Projetos fechados <small>{reais(selected.extraTotal)} em {shortMonth(month)}, fora do valor mensal</small></h2>
          <div className="pl-surface">{selected.extras.map((row) => line(row))}</div>
        </section>
      ) : null}
      {ConfirmDialog}
    </>
  );
}
