// A página de resumo do contrato: o que o cliente quer saber antes de ler as
// cláusulas. Tudo sai do próprio contrato, então resumo e texto não se contradizem.
import { contractFigures, isOpenEnded } from "./contract-client";
import { contractTemplate, isPetTemplate } from "./contract-templates";
import { dataPorExtenso, derivedFields, renderContract } from "./contract-render";
import type { Contract } from "./types";

export type SummaryItem = { label: string; value: string; detail?: string };
export type ContractSummary = { service: string; client: string; brand: string; items: SummaryItem[]; scope: string[]; guarantee?: { goal: string; detail: string } };

export const shortDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : "");

export function contractSummary(contract: Contract): ContractSummary {
  const { fields, body, templateId } = contract;
  const figures = contractFigures(contract);
  const derived = derivedFields(fields, contract.paymentMode, contract.paymentStructure);
  const { text } = renderContract(body, fields, contract.paymentMode, contract.paymentStructure);
  const items: SummaryItem[] = [];
  const monthly = contract.paymentStructure !== "projeto";
  if (figures.value) items.push({ label: "Investimento", value: figures.value, detail: monthly ? (contract.paymentStructure === "mensal" ? "por mês" : figures.detail) : figures.detail });
  if (figures.months && monthly) {
    const open = isOpenEnded(templateId);
    items.push({
      label: open ? "Prazo mínimo" : "Prazo",
      value: `${figures.months} ${figures.months === 1 ? "mês" : "meses"}`,
      detail: figures.start ? (open ? `até ${shortDate(figures.end)}, depois mês a mês` : `de ${shortDate(figures.start)} a ${shortDate(figures.end)}`) : open ? "depois, mês a mês" : "",
    });
  }
  if (fields.dia_vencimento?.trim() && body.includes("{{dia_vencimento}}")) {
    const first = isPetTemplate(templateId) && contract.paymentMode === "pre" && contract.paymentStructure === "mensal" ? "a primeira, na assinatura" : derived.primeiro_vencimento_frase ? `a primeira ${derived.primeiro_vencimento_frase}` : "";
    items.push({ label: "Vencimento", value: `Dia ${fields.dia_vencimento.trim()}`, detail: first });
  }
  if (derived.verba_minima_formatada && body.includes("{{verba_minima_formatada}}")) items.push({ label: "Verba de anúncio", value: `R$ ${derived.verba_minima_formatada}`, detail: "no mínimo por mês, paga direto às plataformas" });
  const goal = body.includes("{{meta_garantia}}") ? fields.meta_garantia?.trim() : "";
  return {
    service: contractTemplate(templateId)?.label || contract.title,
    client: fields.contratante_nome?.trim() || fields.marca?.trim() || contract.title,
    brand: fields.marca?.trim() || fields.contratante_nome?.trim() || contract.title,
    items,
    scope: [...text.matchAll(/^\*\*1\.1\.\d+\.\s+(.+?):?\*\*\s*$/gm)].map((match) => match[1]),
    ...(goal ? { guarantee: { goal, detail: "nos primeiros 30 dias de campanha. Se a meta não for atingida, o mês seguinte é grátis, nas condições da cláusula 4." } } : {}),
  };
}

export const contractDate = (contract: Contract) => dataPorExtenso(contract.fields.data_assinatura || "");
