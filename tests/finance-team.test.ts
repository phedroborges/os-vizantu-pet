import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { formatCounts, readTeam } from "../src/lib/finance/team";
import { buildMonthPdf } from "../src/lib/finance/statement-pdf";
import { DEFAULT_SETTINGS, type Closing, type Entry, type FinanceData } from "../src/lib/finance/types";
import { podeVer, podeVerFinanceiroDe } from "../src/lib/permissions";
import type { Member, Task } from "../src/lib/types";

const NOW = "2026-09-25T15:00:00.000Z";
const members = ([["ana", "social_media"], ["beto", "diretor_criativo"], ["clara", "diretor_criativo"]] as const).map(([id, role]): Member => ({ id, name: id, email: `${id}@teste.com`, role, aiEnabled: false, active: true, createdAt: NOW, updatedAt: NOW }));
const [ana, beto, clara] = members;
const task = (id: string, name: string, status: Task["status"], day?: string, patch: Partial<Task> = {}): Task => ({ id, name, status, projectId: "p1", kind: "conteudo", images: [], formatTagIds: [], channelTagIds: [], categoryTagIds: [], lists: ["criativa"], comments: [], assigneeId: "beto", createdAt: "2026-08-01T12:00:00.000Z", updatedAt: NOW, statusHistory: day ? [{ status, enteredAt: day + "T12:00:00.000Z", exitedAt: null }] : [], ...patch });
const tasks = [
  task("a", "Reels de lançamento", "aprovado", "2026-09-05", { dueDate: "2026-09-01" }),
  task("b", "Estático de oferta", "finalizado", "2026-09-20"),
  task("c", "Peça sem tipo", "aprovado", "2026-09-10"),
  task("d", "Reels de agosto", "aprovado", "2026-08-28"),
  task("e", "Carrossel voltou", "ajuste"),
  task("f", "Reels da Clara", "aprovado", "2026-09-06", { assigneeId: "clara" }),
  task("g", "Reels da Ana", "aprovado", "2026-09-06", { assigneeId: "ana" }),
];
const booked: Entry = { id: "e1", direction: "expense", category: "producao", description: "Produção · Estático de oferta", amount: 4500, competence: "2026-09", projectId: "p1", memberId: "beto", recurring: false, seriesId: null, sourceKey: "production:b", cancelled: false, notes: "", createdAt: NOW };
const data = (patch: Partial<FinanceData> = {}): FinanceData => ({ closings: [], entries: [], settings: DEFAULT_SETTINGS, projects: [{ id: "p1", name: "Cliente", status: "ativo", createdAt: NOW, updatedAt: NOW }], members, tasks, tags: [], ...patch });
const closing = (patch: Partial<Closing> = {}): Closing => ({ id: "c1", number: 1, memberId: "beto", competence: "2026-09", lines: [{ kind: "peca", description: "Estático de oferta", amount: 4500, taskId: "b", projectName: "Cliente", deliveredDate: "2026-09-20" }, { kind: "ajuste", description: "Gravação extra", amount: 10000 }], total: 14500, taskIds: ["b"], closedAt: NOW, closedBy: null, paidOn: null, invoiceName: null, invoiceUploadedAt: null, ...patch });

describe("equipe criativa", () => {
  it("soma as peças aprovadas do mês; atraso não tira valor", () => {
    const month = readTeam(data()).month(beto, "2026-09");
    expect(month).toMatchObject({ state: "aberto", total: 12000 });
    expect(month.pieces.map((piece) => [piece.id, piece.format, piece.amount])).toEqual([["b", "Estático", 5000], ["c", "", null], ["a", "Reels", 7000]]);
    expect(month.pieces[1].issue).toBe("Sem formato reconhecido");
    expect(formatCounts(month.pieces).map((item) => item.label)).toEqual(["Estático", "Sem formato", "Reels"]);
  });
  it("vale o que já foi lançado, e o cancelado não volta", () => {
    expect(readTeam(data({ entries: [booked] })).month(beto, "2026-09").total).toBe(11500);
    const month = readTeam(data({ entries: [{ ...booked, cancelled: true }] })).month(beto, "2026-09");
    expect(month.total).toBe(7000);
    expect(month.pieces.find((piece) => piece.id === "b")).toMatchObject({ amount: null, issue: "Retirada do pagamento" });
  });
  it("só o criativo aparece; quem saiu continua no mês em que tem fechamento", () => {
    expect(readTeam(data()).people("2026-09").map((item) => item.member.id)).toEqual(["beto", "clara"]);
    expect(readTeam(data({ closings: [closing({ memberId: "ana" })] })).people("2026-09").map((item) => item.member.id)).toContain("ana");
  });
  it("mês fechado mostra o comprovante e separa o que ficou pronto depois", () => {
    const month = readTeam(data({ closings: [closing()], entries: [booked] })).month(beto, "2026-09");
    expect(month).toMatchObject({ state: "fechado", total: 14500, others: [{ description: "Gravação extra", amount: 10000 }] });
    expect(month.late.map((piece) => piece.id)).toEqual(["a"]);
    expect(readTeam(data({ closings: [closing({ paidOn: "2026-10-05" })] })).month(beto, "2026-09").state).toBe("pago");
  });
  it("salário fixo antigo não paga por peça", () => {
    const settings = { ...DEFAULT_SETTINGS, compensationRules: [{ memberId: "beto", fromMonth: "2026-09", mode: "salary" as const, salary: 300000 }] };
    expect(readTeam(data({ settings })).month(beto, "2026-09")).toMatchObject({ salary: true, total: 300000 });
    expect(readTeam(data({ settings })).month(beto, "2026-08")).toMatchObject({ salary: false, total: 7000 });
  });
  it("a tela da pessoa não leva nada de outra", () => {
    const own = readTeam(data({ closings: [closing({ memberId: "clara", id: "de-outra" })] })).person(beto, "2026-10-02");
    expect(own.months.map((month) => month.month)).toEqual(["2026-10", "2026-09", "2026-08"]);
    expect(own.waiting).toMatchObject({ adjusting: [{ id: "e", client: "Cliente" }], inProgress: 1 });
    expect(JSON.stringify(own)).not.toMatch(/clara|Clara|de-outra|@teste/);
    expect(readTeam(data()).person(clara, "2026-09-25").months[0].total).toBe(7000);
  });
  it("cada um abre só o seu, e o estratégico não tem financeiro", () => {
    expect(podeVer("diretor_criativo", "meu_financeiro")).toBe(true);
    expect(podeVer(ana.role, "meu_financeiro")).toBe(false);
    expect(podeVerFinanceiroDe("diretor_criativo", "beto", "beto")).toBe(true);
    expect(podeVerFinanceiroDe("diretor_criativo", "beto", "clara")).toBe(false);
    expect(podeVerFinanceiroDe("dono", "x", "clara")).toBe(true);
  });
});

describe("PDF do mês", () => {
  const asset = (path: string) => readFileSync(fileURLToPath(new URL(`../public/${path}`, import.meta.url))).toString("base64");
  const assets = { logo: asset("brand/vizantu-pdf.png"), logoWhite: asset("brand/vizantu-pdf-branca.png"), regular: asset("fonts/vizantu-pdf-regular.ttf"), semibold: asset("fonts/vizantu-pdf-semibold.ttf") };
  it("sai em aberto, fechado e pago, e quebra a página quando a lista é longa", () => {
    const many = Array.from({ length: 70 }, (_, i) => task("n" + i, "Reels " + i, "aprovado", "2026-09-05"));
    for (const [source, pages] of [[data(), 1], [data({ closings: [closing()] }), 1], [data({ closings: [closing({ paidOn: "2026-10-05" })] }), 1], [data({ tasks: many }), 2]] as const) {
      const { pdf, filename } = buildMonthPdf(readTeam(source).month(beto, "2026-09"), beto, assets);
      expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(pages);
      expect(filename).toMatch(/2026-09.*\.pdf$/);
      expect(pdf.getFontList().VizantuPDF).toEqual(["normal", "bold"]);
    }
  });
});
