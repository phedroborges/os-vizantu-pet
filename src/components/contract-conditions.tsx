"use client";
// Valor, prazo, vencimento e escopo de um contrato. O comum fica à vista; o que
// quase nunca muda fica atrás de "Mais condições".
import { ChevronRight, Plus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ProjectSelect } from "@/components/project-choice";
import { TaskDatePicker } from "@/components/task-options";
import { Input } from "@/components/vz";
import { Stepper } from "@/components/whatsapp-parts";
import { InlineNotes } from "@/components/project-controls";
import type { ContractPatch } from "@/lib/contract-change";
import { contractPending } from "@/lib/contract-client";
import { contractInputKeys, formatFaixas, parseFaixas } from "@/lib/contract-render";
import { CONTRACT_FIELDS, PAYMENT_STRUCTURES, type ContractField, type PaymentMode, type PaymentStructure } from "@/lib/contract-templates";
import type { Contract } from "@/lib/types";

const MAIN = ["valor_mensal", "escalonamento", "parcelas", "dia_vencimento", "vigencia_inicio", "vigencia_meses", "meta_garantia"];
const STEPS: Record<string, { min: number; max: number; unit: string }> = {
  dia_vencimento: { min: 1, max: 28, unit: "do mês" },
  vigencia_meses: { min: 1, max: 60, unit: "meses" },
  parcelas: { min: 1, max: 24, unit: "vezes" },
};
const LABELS: Record<string, string> = {
  valor_mensal: "Valor por mês",
  dia_vencimento: "Vencimento, todo dia",
  vigencia_meses: "Prazo",
  verba_minima: "Verba mínima de anúncio",
  valor_site: "Valor do site, se o cliente quiser levar",
};
const MONEY = new Set(["valor_mensal", "verba_minima", "valor_site"]);
const PAYMENT_MODES = [
  { value: "pre", label: "Antes do mês", hint: "Paga primeiro, e o mês de trabalho vem depois." },
  { value: "pos", label: "Dentro do mês", hint: "Paga no dia combinado do mês em execução." },
];

/** O número guardado é só dígitos e vírgula; o ponto de milhar é da tela. */
export function plainMoney(value: string) {
  const text = /^\d+\.\d{1,2}$/.test(value) ? value.replace(".", ",") : value;
  const [whole, ...cents] = text.replace(/[^\d,]/g, "").split(",");
  return whole.replace(/^0+(?=\d)/, "") + (cents.length ? "," + cents.join("").slice(0, 2) : "");
}
export function MoneyInput({ value, change, label, disabled }: { value: string; change: (value: string) => void; label: string; disabled?: boolean }) {
  const [whole, cents] = plainMoney(value).split(",");
  return (
    <span className="ct-money">
      <i>R$</i>
      <Input aria-label={label} inputMode="decimal" disabled={disabled} placeholder="0" value={whole.replace(/\B(?=(\d{3})+$)/g, ".") + (cents === undefined ? "" : "," + cents)} onChange={(e) => change(plainMoney(e.target.value))} />
    </span>
  );
}

function Cell({ label, hint, wide, missing, children }: { label: string; hint?: string; wide?: boolean; missing?: boolean; children: ReactNode }) {
  return (
    <div className="ct-cell vz-field" data-wide={wide} data-missing={missing}>
      <span className="vz-label">{label}</span>
      {children}
      {hint ? <span className="vz-hint">{hint}</span> : null}
    </div>
  );
}

/** As faixas do contrato que sobe de valor, um degrau por linha. */
function Tiers({ value, change }: { value: string; change: (value: string) => void }) {
  const tiers = parseFaixas(value);
  const [draft, setDraft] = useState(tiers.length ? tiers.map((tier) => ({ meses: tier.meses, valor: String(tier.valor) })) : [{ meses: 3, valor: "" }]);
  const ends = draft.map((_, i) => draft.slice(0, i + 1).reduce((sum, tier) => sum + tier.meses, 0));
  function save(next: typeof draft) {
    setDraft(next);
    change(formatFaixas(next.filter((tier) => tier.valor).map((tier) => ({ meses: tier.meses, valor: Number(tier.valor.replace(",", ".")) }))));
  }
  return (
    <div className="ct-tiers">
      {draft.map((tier, i) => {
        const from = (ends[i - 1] || 0) + 1;
        const set = (patch: Partial<typeof tier>) => save(draft.map((item, at) => (at === i ? { ...item, ...patch } : item)));
        return (
          <div key={i}>
            <small>{from === ends[i] ? `${from}º mês` : `Do ${from}º ao ${ends[i]}º mês`}</small>
            <Stepper label={`Meses da faixa ${i + 1}`} value={tier.meses} min={1} max={36} unit={tier.meses === 1 ? "mês" : "meses"} change={(meses) => set({ meses })} />
            <MoneyInput label={`Valor por mês da faixa ${i + 1}`} value={tier.valor} change={(valor) => set({ valor })} />
            <button type="button" className="rl-icon" aria-label={`Tirar a faixa ${i + 1}`} disabled={draft.length === 1} onClick={() => save(draft.filter((_, at) => at !== i))}><X size={16} /></button>
          </div>
        );
      })}
      <button type="button" className="pl-text" onClick={() => save([...draft, { meses: 3, valor: "" }])}><Plus size={15} /> Adicionar faixa</button>
    </div>
  );
}

export function ContractConditions({ contract, change }: { contract: Contract; change: (patch: ContractPatch, now?: boolean) => void }) {
  const used = contractInputKeys(contract.body);
  // No escalonado, o prazo e o total saem da soma das faixas. Mostrar o campo de
  // meses seria oferecer um número que o documento ignora.
  if (contract.paymentStructure === "escalonado") { used.add("escalonamento"); used.delete("vigencia_meses"); used.delete("valor_mensal"); } else used.delete("escalonamento");
  const pending = new Set(contractPending(contract));
  const fields = CONTRACT_FIELDS.filter((field) => used.has(field.key) && !field.key.startsWith("contratante_"));
  const main = MAIN.flatMap((key) => fields.find((field) => field.key === key) ?? []);
  const more = fields.filter((field) => !MAIN.includes(field.key));
  const hidden = more.some((field) => pending.has(field.key));
  const [open, setOpen] = useState(false);
  const project = contract.paymentStructure === "projeto";
  const payment = contract.body.includes("## CLÁUSULA 3 ") && contract.templateId !== "branco";

  function control(field: ContractField) {
    const value = contract.fields[field.key] || "";
    const set = (next: string, now?: boolean) => change({ fields: { ...contract.fields, [field.key]: next } }, now);
    const label = field.key === "valor_mensal" && project ? "Valor do projeto" : LABELS[field.key] || field.label.replace(/ em R\$$/, "");
    const step = STEPS[field.key] ?? (field.key.startsWith("qtd_") ? { min: 0, max: 60, unit: "por mês" } : null);
    const props = { key: field.key, label: step && field.key.startsWith("qtd_") ? label.replace(/ por mês$/, "") : label, missing: pending.has(field.key) };
    if (field.type === "faixas") return <Cell {...props} key={field.key} wide><Tiers value={value} change={set} /></Cell>;
    if (MONEY.has(field.key)) return <Cell {...props} key={field.key}><MoneyInput label={label} value={value} change={set} /></Cell>;
    if (step) return <Cell {...props} key={field.key}><Stepper {...step} label={label} value={Number(value) || 0} change={(next) => set(String(next))} /></Cell>;
    if (field.type === "data") return <Cell {...props} key={field.key}><TaskDatePicker title={label} placeholder="Escolher data" value={value} onChange={(day) => set(day, true)} /></Cell>;
    if (field.type === "linhas") return <Cell {...props} key={field.key} wide><InlineNotes className="mg-writing" aria-label={label} value={value} onChange={(e) => set(e.target.value)} /></Cell>;
    return <Cell {...props} key={field.key} wide={field.key === "meta_garantia" || field.key === "forma_pagamento"} hint={field.key === "meta_garantia" ? "É o número que vale para a garantia. Feche com o cliente na reunião." : undefined}><Input aria-label={label} value={value} placeholder={field.hint?.startsWith("Ex.: ") ? field.hint : undefined} onChange={(e) => set(e.target.value)} /></Cell>;
  }

  return (
    <>
      <div className="ct-cells">{main.map(control)}</div>
      {more.length || payment ? (
        <>
          <button type="button" className="mg-disclosure ct-more" aria-expanded={open || hidden} onClick={() => setOpen(!open)}>
            Mais condições
            <ChevronRight size={17} />
          </button>
          {open || hidden ? (
            <div className="ct-cells">
              {payment ? (
                <>
                  <Cell label="Como o valor é cobrado" hint={PAYMENT_STRUCTURES.find((item) => item.id === contract.paymentStructure)?.descricao}>
                    <ProjectSelect label="Como o valor é cobrado" value={contract.paymentStructure} options={PAYMENT_STRUCTURES.map((item) => ({ value: item.id, label: item.label, hint: item.descricao }))} change={(value) => change({ paymentStructure: value as PaymentStructure }, true)} />
                  </Cell>
                  <Cell label="Quando o cliente paga" hint={PAYMENT_MODES.find((item) => item.value === contract.paymentMode)?.hint}>
                    <ProjectSelect label="Quando o cliente paga" value={contract.paymentMode} options={PAYMENT_MODES} change={(value) => change({ paymentMode: value as PaymentMode }, true)} />
                  </Cell>
                </>
              ) : null}
              {more.map(control)}
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}
