"use client";
import { CompletionMark } from "@/components/project-controls";
import { CONTRACT_TEMPLATES, PET_BUSINESSES, type ContractTemplateId } from "@/lib/contract-templates";
import { formatarReais } from "@/lib/numero-extenso";

/** A lista de serviços. Os da Vizantu Pet vêm com valor e prazo. */
export function ServiceChoice({ value, choose, disabled }: { value: string; choose: (id: ContractTemplateId) => void; disabled?: boolean }) {
  return (
    <div className="ct-services">
      {(["Vizantu Pet", "Outros serviços"] as const).map((group) => (
        <div key={group} role="group" aria-label={group}>
          <h3>{group}</h3>
          {CONTRACT_TEMPLATES.filter((item) => item.grupo === group).map((item) => (
            <button key={item.id} type="button" aria-pressed={value === item.id} disabled={disabled} onClick={() => choose(item.id)}>
              <CompletionMark done={value === item.id} />
              <span>
                <strong>{item.label}</strong>
                <small>{item.descricao}</small>
              </span>
              {item.padroes?.valor_mensal ? <em><b>R$ {formatarReais(Number(item.padroes.valor_mensal)).replace(",00", "")}</b> por mês</em> : null}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

/** O tipo de negócio decide a meta da garantia. */
export function BusinessChoice({ value, choose }: { value: string; choose: (id: string) => void }) {
  return (
    <div className="ct-business" role="group" aria-label="Tipo de negócio">
      {PET_BUSINESSES.map((item) => (
        <button key={item.value} type="button" aria-pressed={value === item.value} onClick={() => choose(item.value)}>
          <strong>{item.label}</strong>
          <small>{item.hint}</small>
        </button>
      ))}
    </div>
  );
}
