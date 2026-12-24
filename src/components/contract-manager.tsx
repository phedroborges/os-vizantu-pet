"use client";

import { FileSignature, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";
import { ContractEditor, ContractTag } from "@/components/contract-editor";
import { BusinessChoice, ServiceChoice } from "@/components/contract-services";
import { foldText, ProjectChoice } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { contractFigures, contractTitle, isOpenEnded, PARTY_FIELDS } from "@/lib/contract-client";
import { shortDate } from "@/lib/contract-summary";
import { contractTemplate, isPetTemplate, PET_BUSINESSES, type ContractTemplateId } from "@/lib/contract-templates";
import { todayIso } from "@/lib/dates";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import type { Contract, ContractStatus, Project, ProjectProfile } from "@/lib/types";

const FILTERS: { id: ContractStatus | ""; label: string }[] = [
  { id: "", label: "Todos" },
  { id: "rascunho", label: "Rascunhos" },
  { id: "enviado", label: "Enviados" },
  { id: "assinado", label: "Assinados" },
  { id: "encerrado", label: "Encerrados" },
];
const SOON = 30;
const daysTo = (day: string, today: string) => Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);

/** Os dados com que o contrato nasce, além dos do modelo. */
export const newContract = (projectId: string, projectName: string, templateId: ContractTemplateId, business: string) => {
  const today = todayIso();
  const goal = PET_BUSINESSES.find((item) => item.value === business)?.meta || "";
  return { projectId, templateId, title: contractTitle(templateId, projectName), fields: { data_assinatura: today, vigencia_inicio: today, ...(isPetTemplate(templateId) ? { meta_garantia: goal } : {}) } };
};

export function NewContract({ projects, projectId, base, request, close, created }: { projects: Project[]; projectId?: string; base: string; request: SendRequest; close: () => void; created: (contract: Contract) => void }) {
  const [id, setId] = useState(projectId || "");
  const [template, setTemplate] = useState<ContractTemplateId>("pet_performance");
  const [business, setBusiness] = useState("servico");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const project = projects.find((item) => item.id === id);
  async function create() {
    if (!project) return;
    setBusy(true);
    setError("");
    try {
      const response = await request("/api/contracts", jsonBody("POST", newContract(project.id, project.name, template, business)));
      if (response.ok) return created((await response.json()).contract);
      setError(await responseError(response, "criar o contrato"));
    } catch {
      setError(networkError("criar o contrato"));
    }
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog ct-dialog !max-w-[640px]">
        <DialogTitle>Novo contrato</DialogTitle>
        {projectId ? <p>Os dados de {project?.name} já entram no contrato. Depois é só conferir valor, vencimento e início.</p> : (
          <div className="pl-fields">
            <div>
              Projeto
              <ProjectChoice projects={projects} value={id} choose={setId} buttonClass="pc-select" />
            </div>
            <Link className="pl-text" href={base + "/projetos/novo"}><Plus size={15} /> É um cliente novo</Link>
          </div>
        )}
        <ServiceChoice value={template} choose={setTemplate} />
        {isPetTemplate(template) ? <><h3 className="ct-label">Tipo de negócio</h3><BusinessChoice value={business} choose={setBusiness} /></> : null}
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
          <button type="button" className="os-new" onClick={create} disabled={busy || !project}>{busy ? "Montando…" : "Montar contrato"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function Term({ contract, today }: { contract: Contract; today: string }) {
  const { end, months } = contractFigures(contract);
  if (contract.paymentStructure === "projeto") return <small>Projeto fechado</small>;
  if (!end || !months) return <small>Sem prazo ainda</small>;
  const open = isOpenEnded(contract.templateId);
  const left = daysTo(end, today);
  const live = contract.status === "assinado";
  return (
    <>
      <strong>{shortDate(end)}</strong>
      {live && open ? <small>{left < 0 ? "Seguindo mês a mês" : "Fim do prazo mínimo"}</small> : live && left < 0 ? <small data-late="true">Prazo terminou</small> : live && left <= SOON ? <small data-soon="true">{left === 0 ? "Termina hoje" : left === 1 ? "Termina amanhã" : `Termina em ${left} dias`}</small> : <small>{contract.fields.dia_vencimento ? `Paga todo dia ${contract.fields.dia_vencimento}` : `${months} meses`}</small>}
    </>
  );
}

export function ContractManager({ initialContracts, projects, initialContractId, canEdit, aiEnabled = false, base = "", request = sendRequest }: { initialContracts: Contract[]; projects: Project[]; initialContractId?: string; canEdit: boolean; aiEnabled?: boolean; base?: string; request?: SendRequest }) {
  const [contracts, setContracts] = useState(initialContracts);
  const [openId, setOpenId] = useState(initialContractId || "");
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState<ContractStatus | "">("");
  const [query, setQuery] = useState("");
  const byId = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  const open = contracts.find((contract) => contract.id === openId);
  const today = todayIso();

  // O contrato aberto fica no endereço: recarregar volta para ele.
  function show(id: string) {
    setOpenId(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("contrato", id);
    else url.searchParams.delete("contrato");
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  }
  /** Mudou o cadastro: os outros rascunhos do mesmo cliente acompanham. */
  function clientChanged(projectId: string | undefined, patch: Partial<ProjectProfile>) {
    const fields = Object.fromEntries(Object.entries(PARTY_FIELDS).flatMap(([key, source]) => (patch[source] === undefined ? [] : [[key, patch[source] as string]])));
    setContracts((current) => current.map((item) => (item.projectId === projectId && item.status === "rascunho" ? { ...item, fields: { ...item.fields, ...fields } } : item)));
  }

  if (open)
    return (
      <ContractEditor
        key={open.id}
        contract={open}
        project={byId.get(open.projectId || "")}
        canEdit={canEdit}
        aiEnabled={aiEnabled}
        request={request}
        base={base}
        back={() => show("")}
        change={(next) => setContracts((current) => current.map((item) => (item.id === next.id ? next : item)))}
        changeClient={(patch) => clientChanged(open.projectId, patch)}
        removed={() => { setContracts((current) => current.filter((item) => item.id !== open.id)); show(""); }}
      />
    );

  const shown = contracts.filter((contract) => (!status || contract.status === status) && foldText([contract.title, byId.get(contract.projectId || "")?.name, contract.fields.contratante_nome].join(" ")).includes(foldText(query)));
  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page ct-page">
      <header className="os-title">
        <h1>Contratos</h1>
        {canEdit ? <button type="button" className="os-new" onClick={() => setCreating(true)}><Plus size={17} /> Novo contrato</button> : null}
      </header>
      <nav className="os-tabs" aria-label="Contratos">
        {FILTERS.map(({ id, label }) => {
          const total = contracts.filter((contract) => !id || contract.status === id).length;
          return <button key={id} aria-current={status === id ? "page" : undefined} onClick={() => setStatus(id)}>{label}{id && total ? " · " + total : ""}</button>;
        })}
      </nav>
      {contracts.length ? (
        <>
          <div className="pl-line pl-filters">
            <label className="pl-search sv-search">
              <Search size={16} />
              <input type="search" placeholder="Buscar cliente ou contrato" value={query} onChange={(e) => setQuery(e.target.value)} />
              {query ? <button aria-label="Limpar busca" onClick={() => setQuery("")}><X size={14} /></button> : null}
            </label>
          </div>
          <div className="pl-surface">
            <div className="pl-grid pl-head ct-grid"><span>Cliente</span><span>Valor</span><span>Situação</span><span>Vai até</span></div>
            {shown.map((contract) => {
              const client = byId.get(contract.projectId || "");
              const { value, detail } = contractFigures(contract);
              return (
                <button type="button" className="pl-grid pl-entry ct-grid" key={contract.id} onClick={() => show(contract.id)}>
                  <span className="pl-person">
                    <Avatar name={client?.name || contract.title} imageUrl={client?.avatarUrl} color={client?.avatarColor} size={40} />
                    <span>
                      <strong>{client?.name || contract.title}</strong>
                      <small>{contractTemplate(contract.templateId)?.label || contract.title}</small>
                    </span>
                  </span>
                  <span className="cm-cell">{value ? <><strong>{value.replace(/,00$/, "")}</strong><small>{detail}</small></> : <small>Sem valor ainda</small>}</span>
                  <ContractTag status={contract.status} />
                  <span className="cm-cell"><Term contract={contract} today={today} /></span>
                </button>
              );
            })}
            {!shown.length ? <div className="pl-empty">Nenhum contrato com esse filtro.<button className="pl-text" onClick={() => { setQuery(""); setStatus(""); }}>Ver todos</button></div> : null}
          </div>
        </>
      ) : (
        <div className="rl-empty pl-surface">
          <FileSignature size={30} />
          <h2>Nenhum contrato ainda</h2>
          <p>Cadastre um projeto novo e o contrato já sai montado com os dados do cliente.</p>
          {canEdit ? <Link className="os-new" href={base + "/projetos/novo"}>Novo projeto</Link> : null}
        </div>
      )}
      {creating ? <NewContract projects={projects} base={base} request={request} close={() => setCreating(false)} created={(contract) => { setCreating(false); setContracts((current) => [contract, ...current]); show(contract.id); }} /> : null}
    </main>
  );
}
