"use client";

import { ArrowLeft, Check, CircleDollarSign, Ellipsis, FileCheck2, FilePen, Lock, Send, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { ClientDataField } from "@/components/client-data-field";
import { useConfirm } from "@/components/confirm-dialog";
import { ContractAssistant } from "@/components/contract-assistant";
import { ContractConditions, MoneyInput } from "@/components/contract-conditions";
import { ContractDocument } from "@/components/contract-document";
import { ContractDownload } from "@/components/contract-download";
import { MonthPicker } from "@/components/finance-month";
import { CompletionMark, InlineNotes } from "@/components/project-controls";
import { TaskDatePicker } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { clientFieldsFor, type ClientField } from "@/lib/client-fields";
import { applyChange, type ContractPatch } from "@/lib/contract-change";
import { contractFigures, contractPending, currentFigures, isLocked, keepsGoing, PARTY_FIELDS, pendingLabel, valueChanges, type ValueChange, contractService } from "@/lib/contract-client";
import { contractSummary, shortDate } from "@/lib/contract-summary";
import { isPetTemplate } from "@/lib/contract-templates";
import { currentMonthKey, todayIso } from "@/lib/dates";
import { contractEntries, money } from "@/lib/finance/calculations";
import type { SigningResult } from "@/lib/project-setup";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, type SendRequest } from "@/lib/send-request";
import { useAutosave } from "@/lib/use-autosave";
import { useCurrentTab } from "@/lib/use-current-tab";
import { CONTRACT_STATUSES, type Contract, type ContractStatus, type Project, type ProjectProfile } from "@/lib/types";

export const CONTRACT_TONES: Record<ContractStatus, string> = { rascunho: "amber", enviado: "violet", assinado: "green", encerrado: "" };
export function ContractTag({ status }: { status: ContractStatus }) {
  return <span className="rl-tag" data-tone={CONTRACT_TONES[status]}>{CONTRACT_STATUSES.find((item) => item.value === status)?.label}</span>;
}

/** Grava o contrato e a ficha do cliente, cada um no seu lugar. Serve à tela do
 * contrato e ao projeto novo. */
export function useContract(contract: Contract, request: SendRequest, change: (contract: Contract) => void, changeClient: (patch: Partial<ProjectProfile>) => void) {
  const latest = useRef(contract);
  useEffect(() => {
    latest.current = contract;
  }, [contract]);
  const text = useAutosave<ContractPatch>(async (patch, last) => {
    try {
      const response = await request(`/api/contracts/${contract.id}`, { ...jsonBody("PATCH", patch), keepalive: true });
      if (!response.ok) return responseError(response, "salvar o contrato");
      const saved = (await response.json()).contract as Contract;
      if (last()) change({ ...saved, fields: { ...saved.fields, ...partyOf(latest.current) } });
      return "";
    } catch {
      return networkError("salvar o contrato");
    }
  });
  const client = useAutosave<Partial<ProjectProfile>>(async (patch) => {
    try {
      const response = await request(`/api/projects/${contract.projectId}/profile`, { ...jsonBody("PATCH", patch), keepalive: true });
      return response.ok ? "" : responseError(response, "salvar o cadastro do cliente");
    } catch {
      return networkError("salvar o cadastro do cliente");
    }
  });
  function edit(patch: ContractPatch, now = false) {
    const next = applyChange(latest.current, patch, todayIso());
    latest.current = next;
    change(next);
    text.push(patch, now);
  }
  function editClient(field: ClientField, value: string) {
    const key = Object.entries(PARTY_FIELDS).find(([, source]) => source === field)?.[0];
    if (!key) return;
    const fields = { ...latest.current.fields, [key]: value };
    if (!contract.projectId) return edit({ fields });
    latest.current = { ...latest.current, fields };
    change(latest.current);
    changeClient({ [field]: value });
    client.push({ [field]: value });
  }
  return {
    edit,
    editClient,
    flush: async () => (await client.flush()) && (await text.flush()),
    state: [text.state, client.state].includes("saving") ? "saving" : text.state === "error" || client.state === "error" ? "error" : text.state || client.state,
    error: text.error || client.error,
  };
}
const partyOf = (contract: Contract) => (contract.projectId ? Object.fromEntries(Object.keys(PARTY_FIELDS).map((key) => [key, contract.fields[key] || ""])) : {});

export function ContractClientData({ contract, edit }: { contract: Contract; edit: (field: ClientField, value: string) => void }) {
  const value = (field: ClientField) => contract.fields[Object.entries(PARTY_FIELDS).find(([, source]) => source === field)![0]] || "";
  return (
    <div className="ct-cells">
      {clientFieldsFor(contract.fields.contratante_documento).map((field) => <ClientDataField key={field} field={field} value={value(field)} change={(next) => edit(field, next)} />)}
    </div>
  );
}

export function PendingNotice({ contract }: { contract: Contract }) {
  const pending = contractPending(contract);
  const labels = [...new Set(pending.map((key) => pendingLabel(contract, key)))];
  return pending.length ? (
    <p className="ct-pending"><FilePen size={17} /><span>Falta {labels.length === 1 ? "preencher" : `preencher ${labels.length} dados`}: {labels.join(", ")}.</span></p>
  ) : (
    <p className="ct-pending" data-ready="true"><CompletionMark done /><span>Tudo preenchido. Pode baixar e mandar para o cliente.</span></p>
  );
}

function SignDialog({ contract, close, sign }: { contract: Contract; close: () => void; sign: (day: string) => Promise<string> }) {
  const [day, setDay] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const entries = contractEntries({ ...contract, status: "assinado" }).entries.length;
  async function confirm() {
    setBusy(true);
    setError(await sign(day));
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog !max-w-[460px]">
        <DialogTitle>Marcar como assinado</DialogTitle>
        <div className="pl-fields">
          <div>
            Dia da assinatura
            <TaskDatePicker title="Dia da assinatura" value={day} onChange={(next) => next && setDay(next)} />
          </div>
        </div>
        <ul className="ct-effects">
          <li><CompletionMark done={false} />O texto trava e para de acompanhar o cadastro</li>
          <li><CompletionMark done={false} />O marco entra na linha do tempo</li>
          {entries ? <li><CompletionMark done={false} />O valor entra sozinho no Financeiro</li> : null}
          <li><CompletionMark done={false} />{isPetTemplate(contract.templateId) ? "Escopo, verba e LGPD ficam" : "Escopo e verba ficam"} marcados no Onboarding</li>
        </ul>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
          <button type="button" className="os-new" onClick={confirm} disabled={busy}>{busy ? "Salvando…" : "Confirmar assinatura"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function EndDialog({ contract, close, end }: { contract: Contract; close: () => void; end: (day: string) => Promise<string> }) {
  const [day, setDay] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function confirm() {
    setBusy(true);
    setError(await end(day));
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog !max-w-[460px]">
        <DialogTitle>Encerrar contrato</DialogTitle>
        <p>{contract.paymentStructure === "projeto" ? "O projeto sai dos contratos em vigor. As parcelas até o último dia continuam no Financeiro." : "O valor mensal conta no Financeiro até o último dia. Depois dele, o cliente sai da conta."}</p>
        <div className="pl-fields">
          <div>
            Último dia do contrato
            <TaskDatePicker title="Último dia do contrato" value={day} onChange={(next) => next && setDay(next)} />
          </div>
        </div>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
          <button type="button" className="os-new" onClick={() => void confirm()} disabled={busy}>{busy ? "Salvando…" : "Encerrar contrato"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function ValueDialog({ contract, close, save }: { contract: Contract; close: () => void; save: (newValue: ValueChange) => Promise<string> }) {
  const [value, setValue] = useState("");
  const [from, setFrom] = useState(currentMonthKey());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cents = money(value);
  async function confirm() {
    setBusy(true);
    setError(await save({ from, cents }));
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog !max-w-[460px]">
        <DialogTitle>Mudar valor</DialogTitle>
        <p>Hoje são {currentFigures(contract, currentMonthKey()).value} por mês. O texto assinado continua igual: só a conta do Financeiro muda, do mês escolhido em diante.</p>
        <div className="pl-fields" style={{ display: "grid" }}>
          <div>Novo valor por mês<MoneyInput label="Novo valor por mês" value={value} change={setValue} /></div>
          <div>A partir de<MonthPicker value={from} change={setFrom} /></div>
        </div>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
          <button type="button" className="os-new" onClick={() => void confirm()} disabled={busy || !(cents > 0)}>{busy ? "Salvando…" : "Salvar valor"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function Started({ contract, base, result }: { contract: Contract; base: string; result?: SigningResult }) {
  const entries = contractEntries({ ...contract, status: "assinado" }).entries.length;
  const project = `${base}/projetos/${contract.projectId}`;
  // Os assinados antes desta tela não passaram por aqui: não dá para afirmar o que foi criado.
  if (!contract.projectId || !(result || contract.fields.assinado_em)) return null;
  return (
    <>
    <ul className="ct-effects">
      <li><CompletionMark done={result?.timeline ?? true} /><Link href={project}>Marco na linha do tempo</Link></li>
      {entries ? <li><CompletionMark done={!result || result.entries > 0} /><Link href={`${base}/financeiro`}>Valor no Financeiro</Link></li> : null}
      <li><CompletionMark done={result?.onboarding ?? true} /><Link href={project + "?aba=onboard"}>Itens marcados no Onboarding</Link></li>
    </ul>
    {result?.note ? <p>{result.note}</p> : null}
    </>
  );
}

export function ContractEditor({ contract, project, canEdit, aiEnabled, request, base, back, change, changeClient, removed }: {
  contract: Contract;
  project?: Project;
  canEdit: boolean;
  aiEnabled: boolean;
  request: SendRequest;
  /** Início dos endereços: vazio no sistema, o da prévia na prévia. */
  base: string;
  back: () => void;
  change: (contract: Contract) => void;
  changeClient: (patch: Partial<ProjectProfile>) => void;
  removed: () => void;
}) {
  const [tab, setTab] = useState<"contrato" | "clausulas" | "ia">("contrato");
  const tabs = useCurrentTab(tab);
  const [menu, setMenu] = useState(false);
  const [signing, setSigning] = useState(false);
  const [ending, setEnding] = useState(false);
  const [pricing, setPricing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [started, setStarted] = useState<SigningResult>();
  const { confirm, ConfirmDialog } = useConfirm();
  const { edit, editClient, flush, state, error } = useContract(contract, request, change, changeClient);
  const locked = isLocked(contract);
  const editable = canEdit && !locked;
  const summary = contractSummary(contract);
  const current = editable ? tab : "contrato";

  /** Devolve o texto do erro, ou vazio quando deu certo. */
  async function send(patch: ContractPatch): Promise<string> {
    setMenu(false);
    setProblem("");
    if (!(await flush())) return "O contrato ainda não foi salvo. Tente de novo em instantes.";
    setBusy(true);
    try {
      const response = await request(`/api/contracts/${contract.id}`, jsonBody("PATCH", patch));
      if (!response.ok) return await responseError(response, "mudar a situação do contrato");
      const result = await response.json();
      setStarted(result.started);
      if (result.started?.warning || result.warning) setProblem(result.started?.warning || result.warning);
      change(result.contract);
      setTab("contrato");
      return "";
    } catch {
      return networkError("mudar a situação do contrato");
    } finally {
      setBusy(false);
    }
  }
  const step = (status: ContractStatus) => void send({ status }).then((message) => message && setProblem(message));
  const pending = locked ? [] : contractPending(contract);
  function openSigning() {
    setMenu(false);
    setProblem(pending.length ? `Antes de assinar, falta preencher: ${pending.map((key) => pendingLabel(contract, key)).join(", ")}.` : !contract.projectId ? "Este contrato não está ligado a um projeto, então não dá para marcar como assinado." : "");
    if (!pending.length && contract.projectId) setSigning(true);
  }

  async function undo() {
    setMenu(false);
    if (await confirm({ title: "Desfazer a assinatura?", message: "O contrato volta para rascunho, o marco sai da linha do tempo e o valor sai do Financeiro. Os itens do Onboarding continuam marcados.", confirmLabel: "Desfazer assinatura", danger: true })) step("rascunho");
  }
  async function remove() {
    setMenu(false);
    if (!(await confirm({ title: `Excluir “${contract.title}”?`, message: "O texto e as condições se perdem. Não dá para desfazer.", confirmLabel: "Excluir contrato", danger: true }))) return;
    setBusy(true);
    try {
      const response = await request(`/api/contracts/${contract.id}`, { method: "DELETE" });
      if (response.ok) return removed();
      setProblem(await responseError(response, "excluir o contrato"));
    } catch {
      setProblem(networkError("excluir o contrato"));
    }
    setBusy(false);
  }

  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page sv-page ct-page">
      <button type="button" className="pc-back" onClick={() => void flush().then(back)}><ArrowLeft size={16} /> Contratos</button>
      <header className="sv-head">
        <Avatar name={project?.name || contract.title || "?"} imageUrl={project?.avatarUrl} color={project?.avatarColor} size={52} />
        <div>
          <h1 className="mg-field sv-title">
            {canEdit && !locked ? <InlineNotes aria-label="Nome do contrato" placeholder="Nome do contrato" value={contract.title} maxLength={140} onChange={(e) => edit({ title: e.target.value.replace(/\n/g, " ") })} /> : <span>{contract.title}</span>}
          </h1>
          <p>
            {project ? <Link href={`${base}/projetos/${project.id}?aba=documentos`}>{project.name}</Link> : "Sem projeto"}
            <ContractTag status={contract.status} />
          </p>
        </div>
        <div className="pl-actions">
          <ContractDownload contract={contract} fail={setProblem} main={!canEdit || contract.status === "assinado" || contract.status === "encerrado"} />
          {canEdit && contract.status === "rascunho" ? <button type="button" className="os-new" onClick={() => step("enviado")} disabled={busy}><Send size={15} /> Marcar como enviado</button> : null}
          {canEdit && contract.status === "enviado" ? <button type="button" className="os-new" onClick={openSigning} disabled={busy}><FileCheck2 size={16} /> Marcar como assinado</button> : null}
          {canEdit ? (
            <Popover open={menu} onOpenChange={setMenu}>
              <PopoverTrigger className="rl-icon" aria-label="Mais opções" title="Mais opções"><Ellipsis size={19} /></PopoverTrigger>
              <PopoverContent align="end" className="choice-popup pl-options">
                {contract.status === "rascunho" ? <button type="button" className="pc-manage" onClick={openSigning}><FileCheck2 size={15} /> Marcar como assinado</button> : null}
                {contract.status === "enviado" ? <button type="button" className="pc-manage" onClick={() => step("rascunho")}><FilePen size={15} /> Voltar para rascunho</button> : null}
                {contract.status === "assinado" && keepsGoing(contract) ? <button type="button" className="pc-manage" onClick={() => { setMenu(false); setPricing(true); }}><CircleDollarSign size={15} /> Mudar valor</button> : null}
                {contract.status === "assinado" ? <button type="button" className="pc-manage" onClick={() => { setMenu(false); setEnding(true); }}><Lock size={15} /> Encerrar contrato</button> : null}
                {contract.status === "assinado" ? <button type="button" className="pc-manage" data-danger="true" onClick={undo}><Undo2 size={15} /> Desfazer assinatura</button> : null}
                {contract.status === "encerrado" ? <button type="button" className="pc-manage" onClick={() => step("assinado")}><Undo2 size={15} /> Reabrir contrato</button> : null}
                {contract.status === "rascunho" || contract.status === "enviado" ? <button type="button" className="pc-manage" data-danger="true" onClick={remove}><Trash2 size={15} /> Excluir contrato</button> : null}
              </PopoverContent>
            </Popover>
          ) : null}
        </div>
      </header>
      {editable ? (
        <nav className="os-tabs" aria-label="Contrato" ref={tabs}>
          <button aria-current={current === "contrato" ? "page" : undefined} onClick={() => setTab("contrato")}>Condições</button>
          <button aria-current={current === "clausulas" ? "page" : undefined} onClick={() => setTab("clausulas")}>Texto das cláusulas</button>
          {aiEnabled ? <button aria-current={current === "ia" ? "page" : undefined} onClick={() => setTab("ia")}>Pedir para a IA</button> : null}
          <span className="sv-state" role="status">{state === "saving" ? "Salvando…" : state === "saved" ? <><Check size={14} /> Salvo</> : ""}</span>
        </nav>
      ) : null}
      {problem || error ? <p role="alert" className="rl-alert"><span>{problem || error}</span>{error ? <button type="button" onClick={() => void flush()}>Tentar de novo</button> : null}</p> : null}

      {current === "clausulas" ? (
        <section className="mg-paper sv-paper ct-body">
          <p>Este texto é só deste contrato: o modelo continua como está. O que aparece entre chaves, como {"{{valor_mensal_formatado}}"}, vem das condições. Use ## para uma cláusula nova, - para um item de lista e **dois asteriscos** para negrito.</p>
          <div className="mg-field"><InlineNotes aria-label="Texto das cláusulas" value={contract.body} onChange={(e) => edit({ body: e.target.value })} /></div>
        </section>
      ) : (
        <div className="ct-layout">
          <div className="ct-side">
            {current === "ia" ? (
              <ContractAssistant key={contract.id} contract={contract} request={request} before={flush} onContractUpdated={change} />
            ) : editable ? (
              <>
                <PendingNotice contract={contract} />
                <section className="mg-paper ct-block">
                  <h2>Condições</h2>
                  <ContractConditions contract={contract} change={edit} />
                </section>
                <section className="mg-paper ct-block">
                  <h2>Dados do cliente</h2>
                  <p>{contract.projectId ? "Vêm do cadastro do projeto. O que você mudar aqui muda lá também." : "Este contrato não tem projeto, então os dados ficam só aqui."}</p>
                  <ContractClientData contract={contract} edit={editClient} />
                </section>
              </>
            ) : (
              <section className="mg-paper ct-block">
                <h2>{contract.status === "enviado" ? "Esperando a assinatura" : contract.status === "assinado" ? "Em vigor" : contract.status === "encerrado" ? "Encerrado" : "Em rascunho"}</h2>
                {contract.fields.encerrado_em && contract.status === "encerrado" ? <p>Valeu até {shortDate(contract.fields.encerrado_em)}.</p> : null}
                <p>
                  {contract.status === "enviado" ? "O cliente já tem uma cópia, então o texto travou. Para mudar algo, volte para rascunho." : contract.fields.assinado_em ? `Assinado em ${shortDate(contract.fields.assinado_em)}. O texto não muda mais, mesmo que o cadastro mude.` : contract.status === "rascunho" ? "O dono ainda está fechando as condições." : "O texto não muda mais."}
                </p>
                <dl className="ct-facts">
                  {contract.status === "assinado" && valueChanges(contract.fields).length ? <div><dt>Valor hoje</dt><dd>{currentFigures(contract, currentMonthKey()).value}<small>{currentFigures(contract, currentMonthKey()).detail}</small></dd></div> : null}
                  {contract.status === "assinado" && keepsGoing(contract) && contractFigures(contract).end <= todayIso() ? <div><dt>Situação</dt><dd>Mês a mês<small>o prazo assinado foi até {shortDate(contractFigures(contract).end)}; segue valendo até você encerrar</small></dd></div> : null}
                  <div><dt>Serviço</dt><dd>{contractService(contract)}</dd></div>
                  {summary.items.map((item) => <div key={item.label}><dt>{item.label === "Investimento" && contract.status === "assinado" && valueChanges(contract.fields).length ? "No contrato" : item.label}</dt><dd>{item.value}{item.detail ? <small>{item.detail}</small> : null}</dd></div>)}
                  {summary.guarantee ? <div><dt>Garantia</dt><dd>{summary.guarantee.goal}</dd></div> : null}
                </dl>
                {contract.status === "assinado" ? <Started contract={contract} base={base} result={started} /> : null}
              </section>
            )}
          </div>
          <ContractDocument contract={contract} />
        </div>
      )}
      {signing ? <SignDialog contract={contract} close={() => setSigning(false)} sign={async (day) => { const message = await send({ status: "assinado", signedOn: day }); if (!message) setSigning(false); return message; }} /> : null}
      {pricing ? <ValueDialog contract={contract} close={() => setPricing(false)} save={async (newValue) => { const message = await send({ newValue }); if (!message) setPricing(false); return message; }} /> : null}
      {ending ? <EndDialog contract={contract} close={() => setEnding(false)} end={async (day) => { const message = await send({ status: "encerrado", endedOn: day }); if (!message) setEnding(false); return message; }} /> : null}
      {ConfirmDialog}
    </main>
  );
}
