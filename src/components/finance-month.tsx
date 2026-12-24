"use client";

// As peças que o Financeiro e o Meu financeiro dividem: o mês, a lista do que
// foi produzido, o PDF e a nota fiscal.

import { CalendarDays, ChevronLeft, ChevronRight, Download, FileText, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { SingleChoice } from "@/components/task-options";
import { shortDate } from "@/lib/contract-summary";
import { currentMonthKey, formatDateTime, monthLabel, moveMonth } from "@/lib/dates";
import { brl, monthName } from "@/lib/finance/calculations";
import { formatCounts, type MonthState, type PersonMonth, type Piece, type TaskRef, type Waiting } from "@/lib/finance/team";
import type { Closing } from "@/lib/finance/types";
import { networkError, responseError } from "@/lib/request-error";
import type { SendRequest } from "@/lib/send-request";

/** Valor sem centavos quando eles são zero: "R$ 2.000". */
export const reais = (cents: number) => brl(cents).replace(/,00$/, "");
export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
/** "novembro", e o ano só quando não é o atual. */
export const shortMonth = (month: string) => (month.slice(0, 4) === currentMonthKey().slice(0, 4) ? monthName(month).split(" de ")[0] : monthName(month));

export function MonthPicker({ value, change, months, latest }: { value: string; change: (month: string) => void; months?: string[]; latest?: string }) {
  const current = currentMonthKey();
  const options = months ?? [...new Set([...Array.from({ length: 25 }, (_, i) => moveMonth(current, i - 12)), value])].filter((month) => !latest || month <= latest).sort();
  const step = (count: number) => {
    if (!months) return moveMonth(value, count);
    const sorted = [...months].sort();
    return sorted[sorted.indexOf(value) + count];
  };
  const previous = step(-1);
  const next = step(1);
  return (
    <div className="pl-period fn-period">
      <button type="button" aria-label="Mês anterior" disabled={!previous} onClick={() => previous && change(previous)}><ChevronLeft size={16} /></button>
      <SingleChoice buttonClass="pl-choice" title="Mês" value={value} choose={change} options={() => options.map((id) => ({ id, label: monthLabel(id), hint: id === current ? "Atual" : undefined }))}>
        <CalendarDays size={15} />
        {monthLabel(value)}
      </SingleChoice>
      <button type="button" aria-label="Próximo mês" disabled={!next || Boolean(latest && next > latest)} onClick={() => next && change(next)}><ChevronRight size={16} /></button>
    </div>
  );
}

const STATES: Record<MonthState, [string, string]> = { aberto: ["Em aberto", ""], fechado: ["A pagar", "amber"], pago: ["Pago", "green"] };
export function MonthTag({ month, own }: { month: Pick<PersonMonth, "state" | "total" | "pieces">; own?: boolean }) {
  if (month.state === "aberto" && !month.pieces.length && !month.total) return <span className="rl-tag">Sem entregas</span>;
  const [label, tone] = STATES[month.state];
  return <span className="rl-tag" data-tone={tone}>{own && month.state === "fechado" ? "A receber" : label}</span>;
}

/** "8 reels, 4 estáticos" em marcas pequenas. */
export function FormatCounts({ pieces }: { pieces: Pick<Piece, "format">[] }) {
  return (
    <span className="fn-formats">
      {formatCounts(pieces).map(({ label, count }) => <span key={label} data-missing={label === "Sem formato"}><b>{count}</b> {label}</span>)}
    </span>
  );
}

/** Na prévia a tarefa abre pelo endereço da lista. */
const taskHref = (base: string, id: string) => (base ? `${base}/tarefas?tarefa=${id}` : `/tarefas/${id}`);
const PAGE = 20;
export function PieceList({ month, base }: { month: PersonMonth; base: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? month.pieces : month.pieces.slice(0, PAGE);
  if (!month.pieces.length && !month.others.length) return null;
  return (
    <div className="pl-surface">
      <div className="pl-grid pl-head fn-pieces"><span>Peça</span><span>Formato</span><span>Aprovada em</span><span>Valor</span></div>
      {shown.map((piece) => (
        <div className="pl-grid fn-pieces" key={piece.id}>
          <span className="cm-cell">
            {piece.taskId ? <Link className="pl-title" prefetch={false} href={taskHref(base, piece.taskId)}>{piece.name}</Link> : <strong>{piece.name}</strong>}
            <small>{piece.client}</small>
          </span>
          <span className="cm-cell">{piece.format || <small>Sem formato</small>}</span>
          <span className="cm-cell">{piece.date ? shortDate(piece.date) : <small>Sem data</small>}</span>
          <span className="cm-cell fn-value">
            {piece.amount === null ? <small data-soon={piece.issue !== "Incluída no salário"}>{piece.issue}</small> : <><strong>{reais(piece.amount)}</strong>{piece.pack ? <small>Preço de pacote</small> : null}</>}
          </span>
        </div>
      ))}
      {month.others.map((item, i) => (
        <div className="pl-grid fn-pieces" key={`outro-${i}`}>
          <span className="cm-cell"><strong>{item.description}</strong><small>{item.amount < 0 ? "Desconto combinado" : "Valor combinado"}</small></span>
          <span className="cm-cell" />
          <span className="cm-cell" />
          <span className="cm-cell fn-value"><strong>{reais(item.amount)}</strong></span>
        </div>
      ))}
      {shown.length < month.pieces.length ? <button type="button" className="rl-more" onClick={() => setAll(true)}>Ver as {month.pieces.length} peças</button> : null}
    </div>
  );
}

/** O trabalho que ainda não virou valor, e por quê. */
export function WaitingList({ waiting, base, own }: { waiting: Waiting; base: string; own?: boolean }) {
  const groups: [string, string, TaskRef[]][] = [
    ["Voltaram para ajuste", own ? "Entram no seu valor quando forem aprovadas." : "Entram no valor quando forem aprovadas.", waiting.adjusting],
    ["Aprovadas sem data", "O sistema não registrou o dia da aprovação, então não entraram em nenhum mês. Aprove de novo na tarefa.", waiting.undated],
  ];
  const visible = groups.filter(([, , tasks]) => tasks.length);
  if (!visible.length) return null;
  return (
    <section className="pl-surface fn-block">
      <h2>Ainda fora do valor</h2>
      {visible.map(([title, detail, tasks]) => (
        <div className="fn-waiting" key={title}>
          <h3>{title} <small>{tasks.length}</small></h3>
          <p>{detail}</p>
          <ul>
            {tasks.slice(0, 8).map((task) => <li key={task.id}><Link prefetch={false} href={taskHref(base, task.id)}>{task.name}</Link><small>{task.client}</small></li>)}
          </ul>
          {tasks.length > 8 ? <small>E mais {tasks.length - 8}.</small> : null}
        </div>
      ))}
    </section>
  );
}

export function PdfButton({ month, person, fail }: { month: PersonMonth; person: { name: string }; fail: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    fail("");
    try {
      const [{ buildMonthPdf }, { loadContractAssets }] = await Promise.all([import("@/lib/finance/statement-pdf"), import("@/lib/contract-assets")]);
      const { pdf, filename } = buildMonthPdf(month, person, await loadContractAssets());
      await pdf.save(filename, { returnPromise: true });
    } catch {
      fail("Não deu para gerar o PDF. Confira a internet e tente de novo.");
    }
    setBusy(false);
  }
  return <button type="button" className="pc-manage" onClick={() => void download()} disabled={busy}><Download size={15} /> {busy ? "Gerando…" : "Baixar PDF"}</button>;
}

export const invoiceUrl = (closing: Closing) => `/api/financeiro/fechamentos/${closing.id}/nota`;

export function InvoiceLink({ closing, open }: { closing: Closing; open?: (closing: Closing) => void }) {
  if (!closing.invoiceUploadedAt) return null;
  const title = `${closing.invoiceName || "Nota fiscal"}, enviada em ${formatDateTime(closing.invoiceUploadedAt)}`;
  return open ? <button type="button" className="pc-manage" title={title} onClick={() => open(closing)}><FileText size={15} /> Ver nota</button> : <a className="pc-manage" title={title} href={invoiceUrl(closing)} target="_blank" rel="noreferrer"><FileText size={15} /> Ver nota</a>;
}

/** Quem recebe envia a nota do mês fechado. O dono também pode anexar. */
export function InvoiceUpload({ closing, request, done, fail, main }: { closing: Closing; request: SendRequest; done: () => void; fail: (message: string) => void; main?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function send(file: File) {
    if (file.size > 10 * 1024 * 1024) return fail("A nota precisa ter até 10 MB.");
    setBusy(true);
    fail("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await request(invoiceUrl(closing), { method: "POST", body: form });
      if (response.ok) done();
      else fail(await responseError(response, "enviar a nota fiscal"));
    } catch {
      fail(networkError("enviar a nota fiscal"));
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  }
  return (
    <>
      <input ref={input} type="file" hidden aria-label="Arquivo da nota fiscal" accept=".pdf,.xml,application/pdf,application/xml,text/xml,image/png,image/jpeg" onChange={(event) => { const file = event.target.files?.[0]; if (file) void send(file); }} />
      <button type="button" className={main && !closing.invoiceUploadedAt ? "os-new" : "pc-manage"} onClick={() => input.current?.click()} disabled={busy}>
        <Upload size={15} /> {busy ? "Enviando…" : closing.invoiceUploadedAt ? "Trocar nota" : "Enviar nota fiscal"}
      </button>
    </>
  );
}
