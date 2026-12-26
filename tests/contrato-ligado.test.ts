import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { applyChange, changeContract, ContractRuleError } from "../src/lib/contract-change";
import { clientFields, contractFigures, contractPending, pendingLabel, withClient } from "../src/lib/contract-client";
import { clauseTitle, inlineRuns, parseContractBlocks } from "../src/lib/contract-blocks";
import { buildContractPdf } from "../src/lib/contract-pdf";
import { renderContract } from "../src/lib/contract-render";
import { contractSummary } from "../src/lib/contract-summary";
import { buildContractBody, CONTRACT_TEMPLATES, defaultStructure, initialFields, PAYMENT_STRUCTURES, type ContractTemplateId } from "../src/lib/contract-templates";
import { documentProblem, formatCpf, formatDocument, formatPhone, validDocument } from "../src/lib/documento";
import { plainMoney } from "../src/components/contract-conditions";
import { setupSteps, signedChecks, signedMilestone, signedTimeline, startChecks, startTimeline } from "../src/lib/project-setup";
import { applyPatch, EMPTY_ONBOARDING, SECTIONS } from "../src/lib/onboarding/checklist";
import type { Contract } from "../src/lib/types";

const TODAY = "2026-12-24";
const profile = { razaoSocial: "Pata Fina Exemplo Ltda", documento: "11.222.333/0001-81", endereco: "Rua das Flores, 10", representanteNome: "Joana Exemplo", representanteCpf: "529.982.247-25" };
function draft(templateId: ContractTemplateId = "pet_performance", extra: Partial<Contract> = {}): Contract {
  const structure = defaultStructure(templateId);
  return { id: "c1", projectId: "p1", title: "Performance · Pata Fina", templateId, paymentMode: "pre", paymentStructure: structure, status: "rascunho", body: buildContractBody(templateId, "pre", structure), fields: { ...initialFields(templateId), data_assinatura: TODAY, vigencia_inicio: TODAY, meta_garantia: "20 agendamentos novos pelo WhatsApp" }, createdAt: TODAY, updatedAt: TODAY, ...extra };
}
const ready = (templateId?: ContractTemplateId) => withClient(draft(templateId), { name: "Pata Fina" }, profile);

describe("documentos", () => {
  it("formata e confere CNPJ, CPF e telefone, também pela metade", () => {
    expect(formatDocument("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatDocument("52998224725")).toBe("529.982.247-25");
    expect(formatCpf("52998224725999")).toBe("529.982.247-25");
    expect(["5", "529", "5299", "5299822", "5299822472"].map(formatCpf)).toEqual(["5", "529", "529.9", "529.982.2", "529.982.247-2"]);
    expect(formatPhone("64999990000")).toBe("(64) 99999-0000");
    expect(validDocument("11.222.333/0001-81")).toBe(true);
    expect(validDocument("11.222.333/0001-80")).toBe(false);
    expect(validDocument("111.111.111-11")).toBe(false);
    expect(documentProblem("")).toBe("");
    expect(documentProblem("11.222.333/0001-80")).not.toBe("");
    expect(documentProblem("11.222.333/0001-81", "cpf")).not.toBe("");
  });
  it("guarda dinheiro sem ponto de milhar", () => {
    expect(["1.990", "1990", "1990,5", "1990,555", "0150", "2500.50", ""].map(plainMoney)).toEqual(["1990", "1990", "1990,5", "1990,55", "150", "2500,50", ""]);
  });
});

describe("dados do cliente no contrato", () => {
  it("o rascunho acompanha a ficha, o enviado não", () => {
    const contract = ready();
    expect(contract.fields).toMatchObject({ contratante_nome: profile.razaoSocial, contratante_representante: "Joana Exemplo", marca: "Pata Fina" });
    const sent = applyChange(contract, { status: "enviado" }, TODAY);
    expect(withClient(sent, { name: "Pata Fina" }, { ...profile, endereco: "Outro" }).fields.contratante_endereco).toBe("Rua das Flores, 10");
  });
  it("não grava cópia da ficha enquanto é rascunho", () => {
    const { patch } = changeContract(ready(), { fields: { ...ready().fields, dia_vencimento: "10" } }, TODAY);
    expect(patch.fields).toMatchObject({ dia_vencimento: "10" });
    expect(patch.fields).not.toHaveProperty("contratante_nome");
  });
  it("pede quem assina quando é empresa, e não quando é pessoa física", () => {
    expect(contractPending(draft())).toEqual(expect.arrayContaining(["contratante_nome", "contratante_documento", "contratante_endereco", "contratante_representante", "contratante_representante_cpf"]));
    expect(contractPending(ready())).toEqual([]);
    const person = withClient(draft(), { name: "Pata Fina" }, { razaoSocial: "Joana Exemplo", documento: "529.982.247-25", endereco: "Rua A" });
    expect(contractPending(person)).toEqual([]);
    expect(clientFields({ razaoSocial: "  " })).toEqual({});
  });
});

describe("situação do contrato", () => {
  it("só sai do rascunho completo, e trava depois", () => {
    expect(() => changeContract(draft(), { status: "enviado" }, TODAY)).toThrow(/Falta preencher/);
    const sent = applyChange(ready(), { status: "enviado" }, TODAY);
    expect(() => changeContract(sent, { body: "outro" }, TODAY)).toThrow(ContractRuleError);
    expect(() => changeContract(sent, { status: "encerrado" }, TODAY)).toThrow(ContractRuleError);
    expect(changeContract(sent, { status: "assinado", signedOn: "2026-12-20" }, TODAY)).toMatchObject({ effect: "sign", day: "2026-12-20", patch: { fields: { assinado_em: "2026-12-20" } } });
    const signed = applyChange(sent, { status: "assinado" }, TODAY);
    expect(changeContract(signed, { status: "rascunho" }, TODAY).effect).toBe("undo");
    expect(changeContract(applyChange(signed, { status: "encerrado" }, TODAY), { status: "assinado" }, TODAY).effect).toBeUndefined();
  });
  it("não assina sem projeto", () => {
    expect(() => changeContract({ ...ready(), projectId: undefined }, { status: "assinado" }, TODAY)).toThrow(/projeto/);
  });
  it("trocar a cobrança só reescreve a cláusula 3", () => {
    const contract = ready();
    const next = applyChange({ ...contract, body: contract.body.replace("## CLÁUSULA 6", "Ajuste combinado.\n\n## CLÁUSULA 6") }, { paymentStructure: "escalonado" }, TODAY);
    expect(next.body).toContain("Ajuste combinado.");
    expect(next.body).not.toBe(contract.body);
  });
});

describe("modelos da Vizantu Pet", () => {
  const pets = CONTRACT_TEMPLATES.filter((item) => item.grupo === "Vizantu Pet").map((item) => item.id);
  it.each(pets)("%s: numeração em ordem, nada em branco e valores certos", (id) => {
    for (const { id: structure } of PAYMENT_STRUCTURES)
      for (const mode of ["pre", "pos"] as const) {
        const contract = applyChange(ready(id), { paymentStructure: structure, paymentMode: mode }, TODAY);
        const fields: Record<string, string> = { ...contract.fields, escalonamento: "3 x 1500\n3 x 2000", parcelas: "3" };
        const { text } = renderContract(contract.body, fields, mode, structure);
        expect([...text.matchAll(/^## CLÁUSULA (\d+)/gm)].map((match) => +match[1])).toEqual([...text.matchAll(/^## CLÁUSULA/gm)].map((_, i) => i + 1));
        expect(text).not.toMatch(/\{\{|undefined|NaN/);
      }
    const total = { pet_performance: "R$ 1.990,00", pet_performance_anual: "R$ 1.790,00", pet_organico: "R$ 2.500,00" }[id as string];
    expect(contractFigures(ready(id)).value).toBe(total);
    expect(contractSummary(ready(id)).scope.length).toBeGreaterThan(5);
    expect(contractSummary(ready(id)).guarantee?.goal).toBe("20 agendamentos novos pelo WhatsApp");
  });
});

describe("começo do projeto", () => {
  it("quem não escreve contrato pula serviço e contrato", () => {
    expect(setupSteps(false).map((step) => step.id)).toEqual(["dados", "projeto"]);
    expect(setupSteps(true)).toHaveLength(4);
  });
  it("escreve o começo e o objetivo, e marca só itens que existem", () => {
    const items = startTimeline({ desejo: "Encher a agenda" }, ready(), TODAY);
    expect(items.map((item) => item.kind)).toEqual(["marco", "objetivo"]);
    const keys = SECTIONS.flatMap((section) => section.items.map((item) => item.key));
    const checks = { ...startChecks({ responsavelNome: "Joana", responsavelTelefone: "1", desejo: "x" }, ["m1"]).checks, ...signedChecks(ready()).checks };
    expect(Object.keys(checks).filter((key) => !keys.includes(key))).toEqual([]);
    expect(Object.keys(applyPatch(EMPTY_ONBOARDING, { checks }, TODAY).checks)).toHaveLength(6);
    const input = signedTimeline(ready(), TODAY, TODAY);
    expect(input.detail).toContain("R$ 1.990,00");
    expect(signedMilestone([{ ...input, id: "a", projectId: "p1" } as never], ready())?.id).toBe("a");
  });
});

describe("documento e PDF", () => {
  const asset = (path: string) => readFileSync(fileURLToPath(new URL(`../public/${path}`, import.meta.url))).toString("base64");
  const assets = { logo: asset("brand/vizantu-pdf.png"), logoWhite: asset("brand/vizantu-pdf-branca.png"), regular: asset("fonts/vizantu-pdf-regular.ttf"), semibold: asset("fonts/vizantu-pdf-semibold.ttf") };
  it("lê negrito e campo vazio, mesmo um dentro do outro", () => {
    expect(inlineRuns("a **b «c» d** e")).toEqual([{ text: "a ", style: "" }, { text: "b ", style: "bold" }, { text: "c", style: "pending" }, { text: " d", style: "bold" }, { text: " e", style: "" }]);
    expect(clauseTitle("CLÁUSULA 8 – CONTAS E LGPD")).toBe("8. Contas e LGPD");
    expect(parseContractBlocks("# T\n\n- a\n- b\n\n:::assinaturas\nx\n:::").map((block) => block.kind)).toEqual(["titulo", "lista", "assinaturas"]);
  });
  it.each(CONTRACT_TEMPLATES.map((item) => item.id))("%s: gera capa, resumo e cláusulas", (id) => {
    const { pdf, filename } = buildContractPdf(ready(id), assets);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(id === "branco" ? 1 : 5);
    expect(filename).toMatch(/^contrato-.+\.pdf$/);
    if (process.env.PDF_DIR) pdf.save(`${process.env.PDF_DIR}/${id}.pdf`);
  });
});

it("CPF ou CNPJ pela metade não conta como preenchido nem deixa o contrato sair", () => {
  const half = withClient(draft(), { name: "Pata Fina" }, { ...profile, documento: "11.222.333/00", representanteCpf: "529.982.247-26" });
  expect(contractPending(ready())).toEqual([]);
  expect(contractPending(half).sort()).toEqual(["contratante_documento", "contratante_representante_cpf"]);
  expect(contractPending(half).map((key) => pendingLabel(half, key)).sort()).toEqual(["CNPJ ou CPF (faltam números)", "CPF de quem assina (número não existe)"]);
  expect(() => changeContract(half, { status: "enviado" }, TODAY)).toThrow("faltam números");
  // Pessoa física: o CPF do representante não aparece na tela, então não pode travar.
  expect(contractPending(withClient(draft(), { name: "Joana" }, { ...profile, documento: "529.982.247-25", representanteCpf: "123" }))).toEqual([]);
});
