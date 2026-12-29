import { describe, expect, it } from "vitest";
import { contractAlerts, contractEntries, money, monthAdd, producerClosing, productionLines, teamClosingsFromLines, validDate } from "../src/lib/finance/calculations";
import { DEFAULT_SETTINGS, type Entry } from "../src/lib/finance/types";
import type { Contract, Member, Task, UserRole } from "../src/lib/types";
const entry = (patch: Partial<Entry> = {}): Entry => ({ id: "e1", direction: "income", category: "servicos", description: "Mensalidade", amount: 100000, competence: "2026-09", projectId: "p1", memberId: null, recurring: true, seriesId: "s1", sourceKey: null, cancelled: false, notes: "", createdAt: "2026-09-01", ...patch });
const contract = (patch: Partial<Contract> = {}): Contract => ({ id: "contract", projectId: "p1", title: "Gestão", templateId: "gestao_marca", paymentMode: "pre", paymentStructure: "mensal", status: "assinado", fields: { valor_mensal: "2.000,00", vigencia_inicio: "2026-09-01", vigencia_meses: "3", dia_vencimento: "10", data_assinatura: "2026-08-20" }, body: "", createdAt: "", updatedAt: "", ...patch });
const quem = (id: string, role: UserRole = "diretor_criativo"): Member => ({ id, name: id, email: `${id}@v.com`, role, aiEnabled: false, active: true, createdAt: "", updatedAt: "" });
const equipe: Member[] = [quem("member"), quem("a"), quem("b"), quem("social", "social_media"), quem("dono", "dono")];
function task(i: number, patch: Partial<Task> = {}): Task { return { id: `t${i}`, projectId: "p1", name: "Reels", kind: "conteudo", createdAt: "2026-09-01T12:00:00Z", updatedAt: "2026-09-01T12:00:00Z", status: "aprovado", statusHistory: [{ status: "aprovado", enteredAt: "2026-09-04T12:00:00Z", exitedAt: null }], images: [], formatTagIds: [], channelTagIds: [], categoryTagIds: [], lists: [], comments: [], assigneeId: "member", captacaoId: "cap", ...patch }; }

describe("contratos e recorrência", () => {
  it("gera uma parcela por competência, sem inventar vencimento", () => {
    const result = contractEntries(contract());
    expect(result.entries).toHaveLength(3);
    expect(result.entries.map((e) => e.competence)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(new Set(result.entries.map((e) => e.sourceKey)).size).toBe(3);
  });
  it("não importa rascunhos ou contratos incompletos", () => {
    expect(contractEntries(contract({ status: "rascunho" })).entries).toHaveLength(0);
    expect(contractEntries(contract({ fields: {} })).warning).toContain("complete");
  });
  it("importa escalonamento sem achatar os valores", () => {
    const c = contract(); c.paymentStructure = "escalonado"; c.fields.escalonamento = "2 x 1000\n1 x 1500";
    expect(contractEntries(c).entries.map((e) => e.amount)).toEqual([100000,100000,150000]);
  });
  it("parcelamento de projeto conserva centavos e não é recorrente", () => {
    const c = contract(); c.paymentStructure = "projeto"; c.fields = { ...c.fields, valor_mensal: "100,01", vigencia_meses: "1", parcelas: "3" };
    const result = contractEntries(c).entries;
    expect(result.map((e) => e.amount)).toEqual([3334,3334,3333]); expect(result.every((e) => !e.recurring)).toBe(true);
  });
  it("projeto fechado vale o que foi digitado, não o valor vezes o prazo", () => {
    const c = contract(); c.paymentStructure = "projeto"; c.fields = { ...c.fields, valor_mensal: "4200", vigencia_meses: "6", parcelas: "3" };
    expect(contractEntries(c).entries.map((e) => e.amount)).toEqual([140000, 140000, 140000]);
  });
  it("datas andam sem estourar o mês, e as inválidas são recusadas", () => {
    expect(monthAdd("2024-01-31",1)).toBe("2024-02-29"); expect(validDate("2026-02-31")).toBe(false);
  });
});
describe("produção e precificação", () => {
  it("pacote de cinco reels custa 280, e seis custam 350", () => {
    expect(productionLines(Array.from({ length: 5 }, (_, i) => task(i)), [], DEFAULT_SETTINGS, equipe).reduce((s, r) => s+r.total,0)).toBe(28000);
    expect(productionLines(Array.from({ length: 6 }, (_, i) => task(i)), [], DEFAULT_SETTINGS, equipe).reduce((s, r) => s+r.total,0)).toBe(35000);
  });
  it("não mistura pacotes de responsáveis diferentes", () => {
    const lines = productionLines(Array.from({ length: 5 }, (_, i) => task(i, { assigneeId: i < 3 ? "a" : "b" })), [], DEFAULT_SETTINGS, equipe);
    expect(lines.reduce((s,r)=>s+r.total,0)).toBe(35000);
  });
  it("só precifica tarefas aprovadas ou finalizadas", () => {
    const lines = productionLines([
      task(1, { status: "aprovado" }),
      task(2, { status: "finalizado", statusHistory: [{ status: "finalizado", enteredAt: "2026-09-04T12:00:00Z", exitedAt: null }] }),
      task(3, { status: "para_aprovacao", statusHistory: [{ status: "para_aprovacao", enteredAt: "2026-09-04T12:00:00Z", exitedAt: null }] }),
      task(4, { status: "problema", statusHistory: [{ status: "problema", enteredAt: "2026-09-04T12:00:00Z", exitedAt: null }] }),
    ], [], DEFAULT_SETTINGS, equipe);
    expect(lines.map((line) => line.counted)).toEqual([true, true, false, false]);
    expect(lines.map((line) => line.total)).toEqual([7000, 7000, 0, 0]);
  });
  it("peça entregue antes da lista de tipos mantém o valor combinado", () => {
    const tag = { id: "e", kind: "formato" as const, label: "Estático", createdAt: "" };
    const piece = (i: number, paidAs?: Task["paidAs"]) => task(i, { name: "Capa", captacaoId: undefined, formatTagIds: ["e"], paidAs });
    expect(productionLines([piece(1), piece(2, "reels"), piece(3, "nenhum")], [tag], DEFAULT_SETTINGS, equipe).map((line) => line.total)).toEqual([5000, 7000, 0]);
  });
  it("dias úteis pulam fim de semana", () => {
    const [line] = productionLines([task(1,{ createdAt:"2026-09-11T12:00:00Z", captacaoId:undefined })],[],{ ...DEFAULT_SETTINGS, deadlineMode:"business" }, equipe);
    expect(line.dueDate).toBe("2026-09-14");
  });
  it("não gera produção pagável sem data de aprovação/finalização", () => { expect(productionLines([task(1,{ statusHistory:[] })],[],DEFAULT_SETTINGS,equipe)[0].ready).toBe(false); });
});

// ---------- Quem recebe pela peça ----------
// A regra do dono: uma peça gera um pagamento só e vai para o diretor criativo
// que é o responsável atual. Social media e dono nunca entram na conta.
describe("crédito da produção", () => {
  it("ignora quem não é diretor criativo e avisa em vez de pagar errado", () => {
    const [line] = productionLines([task(1, { assigneeId: "social" })], [], DEFAULT_SETTINGS, equipe);
    expect(line.producerId).toBeNull();
    expect(line.ready).toBe(false);
    expect(line.pendencia).toContain("responsável atual");
    expect(line.total).toBe(0);
  });

  it("paga o diretor criativo que aparece como responsável atual", () => {
    const t = task(1, { assigneeId: "a", statusHistory: [{ status: "aprovado", enteredAt: "2026-09-04T12:00:00Z", exitedAt: null, assigneeId: "b" }] });
    const [line] = productionLines([t], [], DEFAULT_SETTINGS, equipe);
    expect(line.producerId).toBe("a");
    expect(line.ready).toBe(true);
  });

  it("muda o crédito quando o responsável atual muda depois da aprovação", () => {
    const t = task(1, { assigneeId: "b", statusHistory: [{ status: "aprovado", enteredAt: "2026-09-04T12:00:00Z", exitedAt: null, assigneeId: "a" }] });
    expect(productionLines([t], [], DEFAULT_SETTINGS, equipe)[0].producerId).toBe("b");
  });

  it("pacote de cinco só fecha entre peças do mesmo diretor criativo", () => {
    // Três de "a" e duas de "b": ninguém completa cinco, então tudo é unitário.
    const lines = productionLines(Array.from({ length: 5 }, (_, i) => task(i, { assigneeId: i < 3 ? "a" : "b" })), [], DEFAULT_SETTINGS, equipe);
    expect(lines.reduce((total, line) => total + line.total, 0)).toBe(35000);
    expect(new Set(lines.map((line) => line.producerId))).toEqual(new Set(["a", "b"]));
  });
});

// ---------- Régua de cobrança e fim de contrato ----------
describe("contratos: quanto valem e quando acabam", () => {
  it("avisa contrato que termina dentro de trinta dias, e só ele", () => {
    const perto = contract({ id: "perto", fields: { ...contract().fields, vigencia_inicio: "2026-07-01", vigencia_meses: "3" } });
    const longe = contract({ id: "longe", fields: { ...contract().fields, vigencia_inicio: "2026-09-01", vigencia_meses: "12" } });
    const alertas = contractAlerts([perto, longe, contract({ id: "rascunho", status: "rascunho" })], "2026-09-13");
    expect(alertas.map((alerta) => alerta.contractId)).toEqual(["perto"]);
    expect(alertas[0]).toMatchObject({ endsOn: "2026-10-01", days: 18, continues: true });
    expect(contractAlerts([{ ...perto, paymentStructure: "projeto" }], "2026-09-13")[0].continues).toBe(false);
  });

  it("reajuste anual entra só a partir da décima terceira parcela", () => {
    const c = contract({ fields: { ...contract().fields, vigencia_meses: "24" } });
    const valores = contractEntries(c, { annualAdjustment: 10 }).entries.map((parcela) => parcela.amount);
    expect(valores[0]).toBe(200000);
    expect(valores[11]).toBe(200000);
    expect(valores[12]).toBe(220000);
    expect(contractEntries(c).entries[12].amount).toBe(200000); // sem configurar, não reajusta
  });
});

// ---------- Fechamento por diretor criativo ----------
describe("fechamento por diretor criativo", () => {
  const linhas = (entregas: { id: number; quem: string; formato?: string }[]) =>
    productionLines(entregas.map((entrega) => task(entrega.id, { assigneeId: entrega.quem, name: entrega.formato ?? "Reels", captacaoId: undefined })), [], DEFAULT_SETTINGS, equipe);

  it("soma por pessoa, conta as peças e separa por formato", () => {
    const [fechamento] = producerClosing(linhas([{ id: 1, quem: "a" }, { id: 2, quem: "a" }, { id: 3, quem: "a", formato: "Carrossel" }]), []);
    expect(fechamento).toMatchObject({ producerId: "a", pieces: 3, launched: 0, pending: 24000, total: 24000 });
    // Ordenado pelo que pesa mais no bolso: dois reels valem mais que um carrossel.
    expect(fechamento.byFormat).toEqual([
      { rateKey: "reels", count: 2, total: 14000 },
      { rateKey: "carrossel", count: 1, total: 10000 },
    ]);
  });

  it("não mistura o fechamento de duas pessoas", () => {
    const fechamentos = producerClosing(linhas([{ id: 1, quem: "a" }, { id: 2, quem: "b" }, { id: 3, quem: "b" }]), []);
    expect(fechamentos.map((f) => [f.producerId, f.pieces, f.total])).toEqual([["b", 2, 14000], ["a", 1, 7000]]);
  });

  // Mudar a tabela de preços depois não pode reescrever o que já foi combinado.
  it("usa o valor gravado no que já foi lançado, e a estimativa no que falta", () => {
    const lancado = entry({ id: "pago", direction: "expense", category: "producao", amount: 5000, recurring: false, sourceKey: "production:t1", memberId: "a" });
    const [fechamento] = producerClosing(linhas([{ id: 1, quem: "a" }, { id: 2, quem: "a" }]), [lancado]);
    expect(fechamento).toMatchObject({ launched: 5000, pending: 7000, total: 12000, pendingTaskIds: ["t2"] });
  });

  it("lançamento cancelado fica fora do total e não volta a contar como pendente", () => {
    const cancelado = entry({ id: "x", direction: "expense", category: "producao", amount: 5000, recurring: false, sourceKey: "production:t1", cancelled: true });
    const [fechamento] = producerClosing(linhas([{ id: 1, quem: "a" }]), [cancelado]);
    expect(fechamento).toMatchObject({ launched: 0, pending: 0, total: 0, pendingTaskIds: [], cancelledTaskIds: ["t1"] });
  });

  it("quem não é diretor criativo não gera fechamento nenhum", () => {
    expect(producerClosing(linhas([{ id: 1, quem: "social" }, { id: 2, quem: "dono" }]), [])).toEqual([]);
  });
});

// ---------- A regra que formou o preço ----------
// O extrato mostra de onde cada valor saiu: a regra aplicada é dado, não texto
// solto na interface.
describe("regra de preço registrada na linha", () => {
  const cinco = (patch: Partial<Parameters<typeof task>[1]> = {}) =>
    productionLines(Array.from({ length: 5 }, (_, i) => task(i, { assigneeId: "a", ...patch })), [], DEFAULT_SETTINGS, equipe);

  it("marca o preço de pacote quando os cinco fecham", () => {
    const linhas = cinco();
    expect(linhas.every((linha) => linha.rule?.pack)).toBe(true);
    expect(linhas[0].rule).toMatchObject({ pack: true, packSize: 5, unit: 28000, extraCards: 0 });
    expect(linhas.reduce((total, linha) => total + linha.total, 0)).toBe(28000);
  });

  it("a sobra do múltiplo de cinco volta a ser unitária", () => {
    const seis = productionLines(Array.from({ length: 6 }, (_, i) => task(i, { assigneeId: "a" })), [], DEFAULT_SETTINGS, equipe);
    expect(seis.filter((linha) => linha.rule?.pack)).toHaveLength(5);
    const avulsa = seis.find((linha) => !linha.rule?.pack)!;
    expect(avulsa.rule).toMatchObject({ pack: false, unit: 7000 });
    expect(avulsa.total).toBe(7000);
  });

  it("usa a regra-base do formato sem ajuste manual", () => {
    const t = task(1, { assigneeId: "a", captacaoId: undefined, name: "Carrossel" });
    const [linha] = productionLines([t], [], DEFAULT_SETTINGS, equipe);
    expect(linha.rule).toMatchObject({ pack: false, unit: 10000, extraCards: 0, extraCardValue: 2000 });
    expect(linha.base).toBe(10000);
  });

  it("o extrato do fechamento vem ordenado por entrega e traz as linhas inteiras", () => {
    const [fechamento] = producerClosing(cinco(), []);
    expect(fechamento.lines).toHaveLength(5);
    expect(fechamento.lines.every((linha) => linha.rule !== null && linha.producerId === "a")).toBe(true);
  });
});

describe("estado final e responsável atual", () => {
  it.each(["aprovado", "finalizado"] as const)("%s habilita recebimento", status => {
    const t = task(1, { assigneeId: "b", status, statusHistory: [{ status, enteredAt: "2026-09-04T12:00:00Z", exitedAt: null }] });
    expect(productionLines([t], [], DEFAULT_SETTINGS, equipe)[0]).toMatchObject({ producerId: "b", counted: true, ready: true, deliveredDate: "2026-09-04" });
  });
  it.each(["para_aprovacao", "problema"] as const)("%s não entra no financeiro", status => {
    const t = task(1, { assigneeId: "b", status, statusHistory: [{ status, enteredAt: "2026-09-04T12:00:00Z", exitedAt: null }] });
    expect(productionLines([t], [], DEFAULT_SETTINGS, equipe)[0]).toMatchObject({ counted: false, ready: false, deliveredDate: null, total: 0 });
  });
  it("o responsável atual prevalece sobre o responsável gravado na aprovação", () => {
    const t = task(1, { assigneeId: "a", statusHistory: [{ status: "aprovado", enteredAt: "2026-09-04T12:00:00Z", exitedAt: null, assigneeId: "b" }] });
    expect(productionLines([t], [], DEFAULT_SETTINGS, equipe)[0]).toMatchObject({ producerId: "a", ready: true });
  });
  it("se o responsável atual não é criativo, a tarefa não gera pagamento", () => {
    const t = task(1, { assigneeId: "social", statusHistory: [{ status: "aprovado", enteredAt: "2026-09-04T12:00:00Z", exitedAt: null, assigneeId: "b" }] });
    expect(productionLines([t], [], DEFAULT_SETTINGS, equipe)[0]).toMatchObject({ producerId: null, counted: true, ready: false, total: 0 });
  });
  it("mantém a primeira data da sequência Aprovado -> Finalizado", () => {
    const t = task(1, { status: "finalizado", statusHistory: [{ status: "finalizado", enteredAt: "2026-10-08T12:00:00Z", exitedAt: null }, { status: "aprovado", enteredAt: "2026-09-04T12:00:00Z", exitedAt: "2026-10-08T12:00:00Z" }] });
    expect(productionLines([t], [], DEFAULT_SETTINGS, equipe)[0]).toMatchObject({ deliveredDate: "2026-09-04", ready: true });
  });
  it("usa a nova aprovação quando uma etapa de Problema interrompeu a anterior", () => {
    const t = task(1, { status: "aprovado", statusHistory: [
      { status: "aprovado", enteredAt: "2026-09-04T12:00:00Z", exitedAt: "2026-09-08T12:00:00Z" },
      { status: "problema", enteredAt: "2026-09-08T12:00:00Z", exitedAt: "2026-10-03T12:00:00Z" },
      { status: "aprovado", enteredAt: "2026-10-03T12:00:00Z", exitedAt: null },
    ] });
    expect(productionLines([t], [], DEFAULT_SETTINGS, equipe)[0]).toMatchObject({ deliveredDate: "2026-10-03", ready: true });
  });
  it("recupera a data por atividade de status quando falta histórico", () => {
    const t = task(1, { statusHistory: [], comments: [{ id: "status", kind: "activity", fieldKey: "status", newValue: "aprovado", author: "Sistema", text: "", createdAt: "2026-09-04T12:00:00Z" }] });
    expect(productionLines([t], [], DEFAULT_SETTINGS, equipe)[0]).toMatchObject({ deliveredDate: "2026-09-04", ready: true });
  });
});

it("entrega atrasada não segue em atraso ativo enquanto aguarda cliente", () => {
  const [line] = productionLines([task(1, { captacaoId: undefined })], [], DEFAULT_SETTINGS, equipe);
  expect(line).toMatchObject({ ready: true, late: false, deliveredLate: true, total: 7000 });
});
it("aprovada sem data é sinalizada sem inventar competência", () => {
  const lines = productionLines([task(1, { assigneeId: "b", status: "aprovado", statusHistory: [] })], [], DEFAULT_SETTINGS, equipe);
  expect(lines[0].pendencia).toContain("não tem data registrada");
});

it("Stories é estático", () => {
  expect(productionLines([task(1, { name: "Horário do feriado", formatTagIds: ["stories"], captacaoId: undefined })], [{ id: "stories", label: "Stories" } as never], DEFAULT_SETTINGS, equipe)[0]).toMatchObject({ rateKey: "estatico", total: 5000 });
});

it("mês fechado e ainda não pago continua recebendo as peças dele", () => {
  const lines = productionLines([task(1, { assigneeId: "b", captacaoId: undefined }), task(2, { assigneeId: "b", captacaoId: undefined })], [], DEFAULT_SETTINGS, equipe, [{ memberId: "b", competence: "2026-09", taskIds: ["t1"], paidOn: null }]);
  expect(lines.map((line) => line.competence)).toEqual(["2026-09", "2026-09"]);
});

it("peça aprovada depois do pagamento entra no próximo mês aberto, sem mexer no pago", () => {
  const paga = task(1, { assigneeId: "b", captacaoId: undefined });
  const atrasada = task(2, { assigneeId: "b", captacaoId: undefined });
  const fechamentos = [{ memberId: "b", competence: "2026-09", taskIds: ["t1"], paidOn: "2026-10-05" }, { memberId: "b", competence: "2026-10", taskIds: [], paidOn: "2026-11-05" }];
  const lines = productionLines([paga, atrasada], [], DEFAULT_SETTINGS, equipe, fechamentos);
  expect(lines.map((line) => [line.taskId, line.deliveredDate, line.competence])).toEqual([["t1", "2026-09-04", "2026-09"], ["t2", "2026-09-04", "2026-11"]]);
  expect(teamClosingsFromLines(lines, [], equipe, DEFAULT_SETTINGS, "2026-09").find((r) => r.producerId === "b")?.pieces).toBe(1);
  expect(teamClosingsFromLines(lines, [], equipe, DEFAULT_SETTINGS, "2026-11").find((r) => r.producerId === "b")?.pieces).toBe(1);
});

it("peça paga num mês e aprovada de novo depois continua no mês em que foi paga", () => {
  const refeita = task(1, { assigneeId: "b", captacaoId: undefined, statusHistory: [
    { status: "aprovado", enteredAt: "2026-09-25T19:49:00Z", exitedAt: "2026-10-08T21:08:00Z" },
    { status: "em_criacao", enteredAt: "2026-10-08T21:08:00Z", exitedAt: "2026-10-08T21:11:00Z" },
    { status: "aprovado", enteredAt: "2026-10-08T21:11:00Z", exitedAt: null },
  ] });
  const paga = entry({ direction: "expense", category: "producao", amount: 5000, competence: "2026-09", memberId: "b", sourceKey: "production:t1", recurring: false });
  const [line] = productionLines([refeita], [], DEFAULT_SETTINGS, equipe, [], [paga]);
  expect(line).toMatchObject({ deliveredDate: "2026-10-08", competence: "2026-09" });
  expect(teamClosingsFromLines([line], [paga], equipe, DEFAULT_SETTINGS, "2026-10").find((r) => r.producerId === "b")?.total ?? 0).toBe(0);
  expect(teamClosingsFromLines([line], [paga], equipe, DEFAULT_SETTINGS, "2026-09").find((r) => r.producerId === "b")?.total).toBe(5000);
});

describe("valor digitado", () => {
  it("ponto de milhar não vira centavo", () => {
    const cases: [string, number][] = [["1.500", 150000], ["R$ 1.500", 150000], ["12.500", 1250000], ["1.250.000", 125000000], ["-1.500", -150000], ["1.500,50", 150050], ["1500,5", 150050], ["1500.50", 150050], ["1500", 150000], ["99.90", 9990], ["0,75", 75]];
    expect(cases.map(([text]) => [text, money(text)])).toEqual(cases);
    expect(money("mil")).toBeNaN();
  });
});
