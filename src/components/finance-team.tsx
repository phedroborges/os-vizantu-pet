"use client";

import { Tally } from "@/components/tally";
import { ArrowLeft, Check, Plus, Trash2, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { FormatCounts, InvoiceLink, InvoiceUpload, MonthPicker, MonthTag, PdfButton, PieceList, plural, reais, shortMonth, WaitingList } from "@/components/finance-month";
import { TaskDatePicker } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { shortDate } from "@/lib/contract-summary";
import { currentMonthKey, isoDateInSaoPaulo, todayIso } from "@/lib/dates";
import { money, monthName, produz } from "@/lib/finance/calculations";
import { readTeam, type PersonMonth } from "@/lib/finance/team";
import { RATE_DETAILS, RATE_LABELS, type Closing, type FinanceData, type RateKey, type Settings } from "@/lib/finance/types";
import type { SendRequest } from "@/lib/send-request";
import type { Member } from "@/lib/types";

/** Envia ao Financeiro. Devolve o texto do erro, ou vazio quando deu certo. */
export type Send = (body: Record<string, unknown>) => Promise<string>;
const toField = (cents: number) => (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: cents % 100 ? 2 : 0 });

/** Fechar o mês ou ajustar um já fechado: é a mesma conta, com ou sem ajustes. */
function CloseDialog({ person, month, close, send }: { person: Member; month: PersonMonth; close: () => void; send: Send }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [rows, setRows] = useState<{ id: string; minus: boolean; value: string; reason: string }[]>(() => (month.closing && !month.late.length ? [{ id: crypto.randomUUID(), minus: false, value: "", reason: "" }] : []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const late = month.late.reduce((sum, piece) => sum + (piece.amount ?? 0), 0);
  const adjustments = rows.map((row) => ({ description: row.reason.trim(), amount: (row.minus ? -1 : 1) * money(row.value) }));
  const total = month.total + late + adjustments.reduce((sum, row) => sum + (row.amount || 0), 0);
  const edit = (id: string, patch: Partial<(typeof rows)[number]>) => { setError(""); setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row))); };

  async function save() {
    if (adjustments.some((row) => !row.description || !(Math.abs(row.amount) > 0))) return setError("Preencha o valor e o motivo de cada ajuste.");
    if (total < 0) return setError("O desconto ficou maior que o valor do mês.");
    setBusy(true);
    const message = await send({ ...(month.closing ? { action: "adjustClosing", closingId: month.closing.id } : { action: "closeMonth", memberId: person.id, competence: month.month }), requestId, adjustments });
    if (!message) return close();
    setError(message);
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog fn-dialog !max-w-[540px]">
        <DialogTitle>{month.closing ? "Ajustar" : "Fechar"} {shortMonth(month.month)} de {person.name}</DialogTitle>
        {!month.closing ? <p>O mês fecha sozinho no dia 1º do mês seguinte. Fechando agora, {person.name} já recebe o aviso para mandar a nota.</p> : null}
        <dl className="fn-sum">
          <div><dt>{plural(month.pieces.filter((piece) => piece.amount !== null).length, "peça", "peças")}{month.others.length ? " e ajustes" : ""}</dt><dd>{reais(month.total)}</dd></div>
          {month.late.length ? <div><dt>{plural(month.late.length, "peça pronta", "peças prontas")} depois do fechamento</dt><dd>{reais(late)}</dd></div> : null}
        </dl>
        {rows.map((row, i) => (
          <div className="fn-adjust" key={row.id}>
            <div className="os-segment" role="group" aria-label={`Tipo do ajuste ${i + 1}`}>
              <button type="button" aria-pressed={!row.minus} onClick={() => edit(row.id, { minus: false })}>Somar</button>
              <button type="button" aria-pressed={row.minus} onClick={() => edit(row.id, { minus: true })}>Descontar</button>
            </div>
            <span className="ct-money"><i>R$</i><input className="vz-input" inputMode="decimal" aria-label={`Valor do ajuste ${i + 1}`} placeholder="0" value={row.value} onChange={(e) => edit(row.id, { value: e.target.value.replace(/[^\d.,]/g, "") })} /></span>
            <button type="button" className="rl-icon" data-danger aria-label={`Remover ajuste ${i + 1}`} onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}><Trash2 size={16} /></button>
            <input className="vz-input" aria-label={`Motivo do ajuste ${i + 1}`} placeholder="Motivo, por exemplo: gravação extra" maxLength={200} value={row.reason} onChange={(e) => edit(row.id, { reason: e.target.value })} />
          </div>
        ))}
        {rows.length < 20 ? <button type="button" className="pl-text" onClick={() => setRows((current) => [...current, { id: crypto.randomUUID(), minus: false, value: "", reason: "" }])}><Plus size={15} /> Adicionar ajuste</button> : null}
        <p className="fn-result">Total a pagar <strong>{reais(total)}</strong></p>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
          <button type="button" className="os-new" onClick={() => void save()} disabled={busy || (Boolean(month.closing) && !rows.length && !month.late.length)}>{busy ? "Salvando…" : month.closing ? "Salvar ajuste" : "Fechar o mês"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function PaidDialog({ person, closing, close, send }: { person: Member; closing: Closing; close: () => void; send: Send }) {
  const [day, setDay] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true);
    const message = await send({ action: "markPaid", closingId: closing.id, paidOn: day });
    if (!message) return close();
    setError(message);
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog !max-w-[440px]">
        <DialogTitle>Marcar como pago</DialogTitle>
        <p>{reais(closing.total)} para {person.name}, de {monthName(closing.competence)}. Depois de pago, o valor desse mês não muda mais.</p>
        <div className="pl-fields">
          <div>
            Dia do pagamento
            <TaskDatePicker title="Dia do pagamento" value={day} onChange={(next) => next && setDay(next)} />
          </div>
        </div>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
          <button type="button" className="os-new" onClick={() => void save()} disabled={busy}><Check size={16} /> {busy ? "Salvando…" : "Confirmar pagamento"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

export function PriceTable({ rates, send }: { rates: Settings["rates"]; send?: Send }) {
  const keys = Object.keys(RATE_LABELS) as RateKey[];
  const [draft, setDraft] = useState<Record<string, string>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const read = () => Object.fromEntries(keys.flatMap((key) => [[key + "-unit", toField(rates[key].unit)], ...(rates[key].pack === null ? [] : [[key + "-pack", toField(rates[key].pack!)]])]));
  async function save() {
    if (!draft || !send) return;
    const next = Object.fromEntries(keys.map((key) => [key, { unit: money(draft[key + "-unit"]), pack: rates[key].pack === null ? null : money(draft[key + "-pack"]) }]));
    if (Object.values(next).some((rate) => !(rate.unit > 0) || (rate.pack !== null && !(rate.pack > 0)))) return setError("Todo preço precisa ser maior que zero.");
    setBusy(true);
    const message = await send({ action: "rates", rates: next });
    setBusy(false);
    setError(message);
    if (!message) setDraft(undefined);
  }
  const cell = (id: string, label: string, value: number | null) =>
    draft && value !== null ? (
      <span className="ct-money"><i>R$</i><input className="vz-input" inputMode="decimal" aria-label={label} value={draft[id]} onChange={(e) => setDraft({ ...draft, [id]: e.target.value.replace(/[^\d.,]/g, "") })} /></span>
    ) : <span className="cm-cell">{value === null ? <small>Sem pacote</small> : <strong>{reais(value)}</strong>}</span>;
  return (
    <section className="pl-surface fn-prices">
      <header>
        <div><h2>Tabela de preços</h2><p>O pacote vale a cada 5 peças do mesmo tipo, na mesma gravação do cliente.</p></div>
        {send && !draft ? <button type="button" className="pc-manage" onClick={() => setDraft(read())}>Editar preços</button> : null}
      </header>
      <div className="pl-grid pl-head fn-rates"><span>Tipo de peça</span><span>Cada peça</span><span>Pacote de 5</span></div>
      {keys.map((key) => (
        <div className="pl-grid fn-rates" key={key}>
          <span className="cm-cell"><strong>{RATE_LABELS[key]}</strong>{RATE_DETAILS[key] ? <small>{RATE_DETAILS[key]}</small> : null}</span>
          {cell(key + "-unit", `${RATE_LABELS[key]}, cada peça`, rates[key].unit)}
          {cell(key + "-pack", `${RATE_LABELS[key]}, pacote de 5`, rates[key].pack)}
        </div>
      ))}
      {draft ? (
        <footer>
          <p role={error ? "alert" : undefined}>{error || "Vale para o que ainda não foi fechado. Mês fechado não muda."}</p>
          <button type="button" className="pc-manage" disabled={busy} onClick={() => { setDraft(undefined); setError(""); }}>Cancelar</button>
          <button type="button" className="os-new" disabled={busy} onClick={() => void save()}>{busy ? "Salvando…" : "Salvar preços"}</button>
        </footer>
      ) : null}
    </section>
  );
}

export function FinanceTeam({ data, month, choose, personId, open, base, request, send, reload, openInvoice }: {
  data: FinanceData;
  month: string;
  choose: (month: string) => void;
  personId: string;
  open: (id: string) => void;
  base: string;
  request: SendRequest;
  send: Send;
  reload: () => Promise<void>;
  openInvoice?: (closing: Closing) => void;
}) {
  const [dialog, setDialog] = useState<"fechar" | "pagar" | "">("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const { confirm, ConfirmDialog } = useConfirm();
  const team = useMemo(() => readTeam(data), [data]);
  const people = useMemo(() => team.people(month), [team, month]);
  const now = currentMonthKey();
  const person = data.members.find((member) => member.id === personId);

  if (person) {
    const current = team.month(person, month);
    const { closing } = current;
    const invoice = closing ? <InvoiceUpload closing={closing} request={request} done={() => void reload()} fail={setProblem} /> : null;
    const change = (next: string) => { setProblem(""); choose(next); };
    async function toProduction() {
      if (!(await confirm({ title: `Pagar ${person!.name} por produção?`, message: `De ${monthName(month)} em diante, o valor passa a ser a soma das peças aprovadas, pela tabela de preços.`, confirmLabel: "Pagar por produção" }))) return;
      setBusy(true);
      setProblem(await send({ action: "compensation", memberId: person!.id, fromMonth: month }));
      setBusy(false);
    }
    return (
      <>
        <button type="button" className="pc-back" onClick={() => { setProblem(""); open(""); }}><ArrowLeft size={16} /> Equipe criativa</button>
        <header className="sv-head fn-person">
          <Avatar name={person.name} imageUrl={person.avatarUrl} size={52} />
          <div><h2>{person.name}</h2><p><MonthTag month={current} />{closing ? <span>{closing.paidOn ? `Pago em ${shortDate(closing.paidOn)}` : `Fechado em ${shortDate(isoDateInSaoPaulo(Date.parse(closing.closedAt)))}`}</span> : null}{closing && !closing.invoiceUploadedAt ? <span>Falta a nota fiscal</span> : null}</p></div>
          <MonthPicker value={month} change={change} latest={now} />
        </header>
        {problem ? <div className="rl-alert" role="alert"><span>{problem}</span></div> : null}
        {current.salary && produz(person) ? (
          <div className="rl-alert"><span>{person.name} está com salário fixo de um cadastro antigo, então as peças não geram valor.</span>{!closing ? <button type="button" disabled={busy} onClick={() => void toProduction()}>Pagar por produção</button> : null}</div>
        ) : null}
        {current.late.length && !closing?.paidOn ? (
          <div className="rl-alert"><span>{plural(current.late.length, "peça ficou pronta", "peças ficaram prontas")} depois do fechamento e ainda {current.late.length === 1 ? "não está" : "não estão"} no total.</span><button type="button" onClick={() => setDialog("fechar")}>Incluir no pagamento</button></div>
        ) : null}
        <section className="pl-surface fn-pay">
          <div>
            <p className="fn-big"><Tally>{reais(current.total)}</Tally></p>
            <FormatCounts pieces={current.pieces} />
          </div>
          <div className="pl-actions">
            {current.pieces.length || current.others.length ? <PdfButton month={current} person={person} fail={setProblem} /> : null}
            {closing ? <InvoiceLink closing={closing} open={openInvoice} /> : null}
            {closing && !closing.paidOn ? <button type="button" className="pc-manage" onClick={() => setDialog("fechar")}>Ajustar valor</button> : null}
            {invoice}
            {closing && !closing.paidOn ? <button type="button" className="os-new" onClick={() => setDialog("pagar")}><Check size={16} /> Marcar como pago</button> : null}
            {!closing && current.total > 0 ? <button type="button" className={month < now ? "os-new" : "pc-manage"} onClick={() => setDialog("fechar")}>Fechar o mês</button> : null}
          </div>
        </section>
        {current.pieces.length || current.others.length ? <PieceList key={month} month={current} base={base} /> : (
          <div className="rl-empty pl-surface"><h2>Nada aprovado em {shortMonth(month)}</h2><p>A peça entra aqui no dia em que é aprovada.</p></div>
        )}
        {month === now ? <WaitingList waiting={team.waiting(person.id)} base={base} /> : null}
        {dialog === "fechar" ? <CloseDialog person={person} month={current} close={() => setDialog("")} send={send} /> : null}
        {dialog === "pagar" && closing ? <PaidDialog person={person} closing={closing} close={() => setDialog("")} send={send} /> : null}
        {ConfirmDialog}
      </>
    );
  }

  const total = people.reduce((sum, item) => sum + item.month.total, 0);
  const paid = people.reduce((sum, item) => sum + (item.month.state === "pago" ? item.month.total : 0), 0);
  const pieces = people.flatMap((item) => item.month.pieces);
  return (
    <>
      <section className="pl-surface fn-total" data-single="true">
        <div>
          <MonthPicker value={month} change={choose} latest={now} />
          <h2>{month === now ? "Produção até agora em" : "Produção de"} {shortMonth(month)}</h2>
          <p className="fn-big"><Tally>{reais(total)}</Tally></p>
          <p className="fn-move">{paid && paid === total ? "Tudo pago" : paid ? `${reais(paid)} já pago, falta ${reais(total - paid)}` : month === now ? "O mês fecha sozinho no dia 1º" : total ? "Ainda não foi pago" : "Nada a pagar"}</p>
        </div>
        <FormatCounts pieces={pieces} />
      </section>
      {people.length ? (
        <div className="pl-surface">
          <div className="pl-grid pl-head fn-team"><span>Pessoa</span><span>Produziu</span><span>Recebe</span><span>Situação</span></div>
          {people.map(({ member, month: item }) => (
            <button type="button" className="pl-grid pl-entry fn-team" key={member.id} onClick={() => open(member.id)}>
              <span className="pl-person">
                <Avatar name={member.name} imageUrl={member.avatarUrl} size={40} />
                <span><strong>{member.name}</strong><small>{produz(member) ? "Diretor criativo" : "Mês antigo"}</small></span>
              </span>
              <span className="cm-cell"><strong>{plural(item.pieces.length, "peça", "peças")}</strong><small>{item.late.length ? `${item.late.length} fora do fechamento` : item.pieces.some((piece) => piece.amount === null) ? `${item.pieces.filter((piece) => piece.amount === null).length} sem valor` : item.salary ? "Salário fixo" : ""}</small></span>
              <span className="cm-cell fn-amount"><strong>{reais(item.total)}</strong></span>
              <span className="fn-state"><MonthTag month={item} />{item.closing ? <small>{item.closing.invoiceUploadedAt ? "Nota recebida" : "Falta a nota"}</small> : null}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="rl-empty pl-surface"><Users size={30} /><h2>Ninguém no criativo ainda</h2><p>Cadastre um membro como diretor criativo e a produção dele aparece aqui.</p></div>
      )}
      <PriceTable rates={data.settings.rates} send={send} />
    </>
  );
}
