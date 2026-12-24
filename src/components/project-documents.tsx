"use client";
import { ArrowUpRight, FileSignature, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ContractDocument } from "@/components/contract-document";
import { ContractDownload } from "@/components/contract-download";
import { ContractTag } from "@/components/contract-editor";
import { NewContract } from "@/components/contract-manager";
import { ManagementEmpty, ManagementTitle } from "@/components/project-management";
import { contractFigures } from "@/lib/contract-client";
import { sendRequest, type SendRequest } from "@/lib/send-request";
import type { Contract, Project } from "@/lib/types";

/** Os contratos de um cliente, para ler e baixar. Editar é na tela do contrato. */
export function ProjectDocuments({ contracts, project, canEdit, base = "", request = sendRequest }: { contracts: Contract[]; project: Project; canEdit: boolean; base?: string; request?: SendRequest }) {
  const router = useRouter();
  const [id, select] = useState(contracts[0]?.id);
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState("");
  const doc = contracts.find((contract) => contract.id === id);
  const open = (contractId: string) => `${base}/contratos?contrato=${contractId}`;
  return (
    <section className="mg-paper ct-docs">
      <ManagementTitle title="Contratos" description={canEdit ? "Um contrato novo já sai com os dados deste cliente." : "Documentos deste projeto."}>
        {canEdit ? <button type="button" className="os-new" onClick={() => setCreating(true)}><Plus size={16} /> Novo contrato</button> : null}
      </ManagementTitle>
      {doc ? (
        <div className="mg-library">
          <nav aria-label="Contratos do projeto">
            {contracts.map((contract) => {
              const { value, detail } = contractFigures(contract);
              return (
                <button key={contract.id} onClick={() => select(contract.id)} aria-current={contract.id === id ? "true" : undefined}>
                  <FileSignature size={18} />
                  <strong>{contract.title}</strong>
                  <small>{value ? `${value.replace(/,00$/, "")} ${detail}` : "Sem valor ainda"}</small>
                  <ContractTag status={contract.status} />
                </button>
              );
            })}
          </nav>
          <div className="mg-document">
            <div className="ct-doc-actions">
              <ContractDownload contract={doc} fail={setProblem} />
              {canEdit ? <Link className="pc-manage" href={open(doc.id)}>Abrir contrato <ArrowUpRight size={15} /></Link> : null}
            </div>
            {problem ? <p role="alert" className="pc-danger">{problem}</p> : null}
            <ContractDocument contract={doc} />
          </div>
        </div>
      ) : (
        <ManagementEmpty title="Nenhum contrato ainda" icon={FileSignature} detail={canEdit ? "Clique em Novo contrato: os dados do cliente já entram, e você só confere valor, vencimento e início." : "Quando o dono montar o contrato deste cliente, ele aparece aqui."} />
      )}
      {creating ? <NewContract projects={[project]} projectId={project.id} base={base} request={request} close={() => setCreating(false)} created={(contract) => router.push(open(contract.id))} /> : null}
    </section>
  );
}
