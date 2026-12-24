import { describe, expect, it } from "vitest";
import { changeContract } from "../src/lib/contract-change";
import { bookIssues, bookMoves, contractBook, type BookData } from "../src/lib/finance/book";
import { DEFAULT_SETTINGS, type Entry } from "../src/lib/finance/types";
import type { Contract } from "../src/lib/types";

const contract = (id: string, patch: Partial<Contract> = {}, fields: Record<string, string> = {}): Contract => ({ id, projectId: "p-" + id, title: "Contrato " + id, templateId: "gestao_marca", paymentMode: "pre", paymentStructure: "mensal", status: "assinado", body: "", createdAt: "", updatedAt: "2026-11-20T12:00:00Z", ...patch, fields: { valor_mensal: "2.000,00", vigencia_inicio: "2026-09-10", vigencia_meses: "3", ...fields } });
const entry = (patch: Partial<Entry>): Entry => ({ id: "e", direction: "income", category: "servicos", description: "Gestão · 1/12", amount: 100000, competence: "2026-10", projectId: "p-a", memberId: null, recurring: true, seriesId: "antigo", sourceKey: "manual:antigo:0", cancelled: false, notes: "", createdAt: "", ...patch });
const data = (contracts: Contract[], patch: Partial<BookData> = {}): BookData => ({ contracts, projects: [], entries: [], settings: DEFAULT_SETTINGS, ...patch });
const totals = (book: BookData, months: string[]) => contractBook(book, months).map((month) => month.total);
const MONTHS = ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];

describe("contratos por mês", () => {
  it("contrato assinado conta sozinho, do início ao fim do prazo", () => {
    expect(totals(data([contract("a")]), MONTHS)).toEqual([0, 200000, 200000, 200000, 0]);
    expect(totals(data([contract("a", { status: "rascunho" }), contract("b", { status: "enviado" })]), MONTHS)).toEqual([0, 0, 0, 0, 0]);
  });
  it("com prazo mínimo segue contando mês a mês até alguém encerrar", () => {
    const [november, december] = contractBook(data([contract("a", { templateId: "pet_performance" })]), ["2026-11", "2027-08"]);
    expect(november).toMatchObject({ total: 200000, secured: 200000 });
    expect(december).toMatchObject({ total: 200000, secured: 0 });
  });
  it("encerrado conta só até o último dia", () => {
    const closed = (day: string) => totals(data([contract("a", { templateId: "pet_performance", status: "encerrado" }, { encerrado_em: day })]), MONTHS);
    expect(closed("2026-11-05")).toEqual([0, 200000, 200000, 0, 0]);
    expect(closed("2026-11-11")).toEqual([0, 200000, 200000, 200000, 0]);
  });
  it("projeto fechado fica fora do valor mensal, parcela por parcela", () => {
    const [september] = contractBook(data([contract("a", { paymentStructure: "projeto", templateId: "criacao_marca" }, { valor_mensal: "4200", parcelas: "3", vigencia_meses: "6" })]), ["2026-09"]);
    expect(september).toMatchObject({ total: 0, extraTotal: 140000, extras: [{ part: { number: 1, of: 3 } }] });
  });
  it("cadastro antigo conta até o cliente ter contrato, sem dobrar o valor", () => {
    const old = data([], { entries: [entry({})] });
    expect(contractBook(old, ["2026-10"])[0]).toMatchObject({ total: 100000, rows: [{ service: "Gestão", entryId: "e" }] });
    expect(totals({ ...old, contracts: [contract("a")] }, ["2026-10"])).toEqual([200000]);
    expect(totals({ ...old, entries: [entry({ cancelled: true })] }, ["2026-10"])).toEqual([0]);
  });
  it("respeita a parcela ajustada ou cancelada à mão no passado", () => {
    const entries = [entry({ sourceKey: "contract:a:0", competence: "2026-09", amount: 150000 }), entry({ id: "f", sourceKey: "contract:a:1", cancelled: true })];
    expect(totals(data([contract("a")], { entries }), MONTHS)).toEqual([0, 150000, 0, 200000, 0]);
  });
  it("mostra quem entrou e quem saiu", () => {
    const [before, after] = contractBook(data([contract("a"), contract("b", {}, { vigencia_inicio: "2026-12-01" })]), ["2026-11", "2026-12"]);
    const { joined, left } = bookMoves(before, after);
    expect([...joined]).toEqual(["p-b"]);
    expect(left.map((row) => row.projectId)).toEqual(["p-a"]);
  });
  it("avisa o que ficou fora da conta", () => {
    const book = data([contract("semvalor", {}, { valor_mensal: "" }), contract("venceu"), contract("fora"), contract("certo", { templateId: "pet_organico" })], { settings: { ...DEFAULT_SETTINGS, excludedContractIds: ["fora"] } });
    expect(bookIssues(book, "2026-12-24").map((issue) => [issue.id, issue.kind])).toEqual([["semvalor", "incompleto"], ["venceu", "vencido"], ["fora", "fora"]]);
  });
});

describe("encerrar o contrato", () => {
  it("grava o último dia, recusa antes do início e apaga ao reabrir", () => {
    expect(changeContract(contract("a"), { status: "encerrado", endedOn: "2026-11-30" }, "2026-12-24").patch.fields).toMatchObject({ encerrado_em: "2026-11-30" });
    expect(() => changeContract(contract("a"), { status: "encerrado", endedOn: "2026-09-01" }, "2026-12-24")).toThrow("antes do início");
    expect(changeContract(contract("a", { status: "encerrado" }, { encerrado_em: "2026-11-30" }), { status: "assinado" }, "2026-12-24").patch.fields).not.toHaveProperty("encerrado_em");
  });
});
