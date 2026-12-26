import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveDashboardPeriod, type DashboardPeriod } from "../src/lib/dashboard-period";
import type { ServiceReport, StoredAttendance } from "../src/lib/service/analysis";
import { buildReport, type ServiceClient, type ServiceContact } from "../src/lib/service/report";
import { readAccount, readService } from "../src/lib/service/tintim";
import { SERVICE_CLIENTS } from "../src/lib/service/clients";

const week: [number, number] = [480, 1080];
const client: ServiceClient = { account: "conta", sale: "tintim", hours: { 1: week, 2: week, 3: week, 4: week, 5: week, 6: [480, 720] }, ignore: ["9"] };
const now = Date.parse("2026-12-26T15:00:00Z");
const contact = (id: string, first: string, last = first, more: Partial<ServiceContact> = {}): ServiceContact => ({ id, source: "untracked", bought: false, first, last, changed: null, items: [], ...more });

const choose = (params: Parameters<typeof resolveDashboardPeriod>[0]) => resolveDashboardPeriod(params, "2026-12-26");
const dates = (de: string, ate: string) => choose({ de, ate });
const steps = (report: ServiceReport, every = report.every) => report.views[every]!;
const labels = (period: DashboardPeriod) => steps(buildReport([], client, now, period)).map((item) => item.label);

describe("relatório do Tintim", () => {
  it("abre nos últimos 30 dias, dia a dia, e a semana vai de segunda a domingo", () => {
    const report = buildReport([], client, now);
    expect(report).toMatchObject({ period: "27 de novembro a 26 de dezembro", every: "dia", before: undefined });
    expect([steps(report).length, steps(report)[0].short, Object.keys(report.views)]).toEqual([30, "27/11", ["dia", "semana", "mês"]]);
    expect(steps(report, "semana").map((item) => [item.label, item.short, item.partial])).toEqual([
      ["27 a 29 nov (3 dias)", "27/11", true], ["30 nov a 6 dez", "30/11", false], ["7 a 13 dez", "7/12", false], ["14 a 20 dez", "14/12", false], ["21 a 26 dez (6 dias)", "21/12", true],
    ]);
  });
  it("o gráfico anda em dias, semanas ou meses conforme o período", () => {
    expect(labels(choose({ periodo: "7d" }))).toEqual(["20 dez", "21 dez", "22 dez", "23 dez", "24 dez", "25 dez", "26 dez"]);
    expect(steps(buildReport([], client, now, choose({ periodo: "7d" }))).map((item) => item.partial)).toEqual([false, false, false, false, false, false, true]);
    expect(labels(dates("2026-10-15", "2026-12-26"))).toEqual(["out (17 dias)", "nov", "dez (26 dias)"]);
    expect(labels(dates("2025-12-01", "2026-02-28"))).toEqual(["dez 2025", "jan", "fev"]);
    expect(Object.keys(buildReport([], client, now, choose({ periodo: "7d" })).views)).toEqual(["dia"]);
    expect(Object.keys(buildReport([], client, now, dates("2026-01-01", "2026-12-26")).views)).toEqual(["mês", "semana"]);
    expect(buildReport([], client, now, dates("2025-12-01", "2026-02-28")).period).toBe("1 de dezembro de 2025 a 28 de fevereiro de 2026");
  });
  it("um dia só vira horas, sem a madrugada vazia", () => {
    const report = buildReport([contact("1", "2026-12-25T13:00:00Z"), contact("2", "2026-12-26T12:30:00Z"), contact("3", "2026-12-26T14:30:00Z"), contact("4", "2026-12-26T02:30:00Z")], client, now, choose({ periodo: "hoje" }));
    // Às 23h30 em São Paulo ainda é o dia anterior.
    expect(report.total.conversations).toBe(2);
    expect(steps(report).map((item) => [item.label, item.conversations])).toEqual([["8h às 10h", 1], ["10h às 12h", 1]]);
    expect(report.period).toBe("26 de dezembro");
  });
  it("só conta o que está dentro do período escolhido", () => {
    const item = (startedAt: string): StoredAttendance => ({ conversationId: "1", source: "meta", startedAt, kind: "pedido", seller: null, replies: [], talked: null, waiting: null, sold: true, unmarkedSale: true, led: false, messages: 2, clientMessages: 1 });
    const all = [contact("1", "2026-11-10T12:00:00Z", "2026-12-22T12:00:00Z", { source: "meta", items: [item("2026-11-10T12:00:00Z"), item("2026-12-22T12:00:00Z")] })];
    const november = buildReport(all, { ...client, sale: "conversa" }, now, choose({ periodo: "mes-passado" }));
    expect(november).toMatchObject({ period: "1 a 30 de novembro", conversations: 1, summary: { attendances: 1, sold: 1 }, total: { conversations: 1, ads: 1 } });
    expect(buildReport(all, client, now, choose({ periodo: "mes" }))).toMatchObject({ conversations: 1, summary: { attendances: 1 }, total: { conversations: 0 }, flows: [] });
    expect(buildReport(all, client, now, choose({ periodo: "tudo" }))).toMatchObject({ period: "10 de novembro a 26 de dezembro", summary: { attendances: 2 }, before: undefined });
  });
  it("conta origem, compra e quem sumiu sem misturar quem não é cliente", () => {
    const report = buildReport([
      contact("1", "2026-12-08T12:00:00Z", "2026-12-22T12:00:00Z", { source: "meta", bought: true, cents: 7000 }),
      contact("2", "2026-12-09T12:00:00Z"),
      contact("3", "2026-10-01T12:00:00Z", "2026-10-02T12:00:00Z", { bought: true }),
      contact("9", "2026-12-08T12:00:00Z"),
    ], client, now);
    expect(report).toMatchObject({ others: 1, clients: { active: 1, quiet: 2, quietBuyers: 1, since: "Quem já tinha falado até 11 de dezembro" } });
    expect(report.flows).toEqual([{ channel: "meta_ads", door: "whatsapp", status: "ganho", count: 1, cents: 7000, priced: 1 }, { channel: "direto", door: "whatsapp", status: "aberto", count: 1, cents: 0, priced: 0 }]);
    expect(steps(report, "semana")[2]).toMatchObject({ conversations: 2, ads: 1, sold: 1 });
  });
  it("compara com os mesmos dias de antes, até a mesma hora", () => {
    // Sábado às 12h: o contato de sábado passado às 14h ainda não entra na comparação.
    const all = [contact("0", "2026-10-01T12:00:00Z"), contact("1", "2026-12-15T12:00:00Z"), contact("2", "2026-12-19T17:00:00Z"), contact("3", "2026-12-22T12:00:00Z")].map((item) => ({ ...item, whole: true }));
    const report = buildReport(all, client, now, choose({ periodo: "7d" }));
    expect([report.total.conversations, report.before?.conversations, report.before?.label]).toEqual([1, 1, "13 a 19 de dezembro"]);
    // Conta que nem existia no começo dos dias anteriores, ou que ainda está sendo lida, não compara.
    expect(buildReport(all.slice(1), client, now, choose({ periodo: "7d" })).before).toBeUndefined();
    // Nem quando as conversas guardadas começam depois do primeiro contato.
    expect(buildReport(all, { ...client, since: "2026-12-15" }, now, choose({ periodo: "7d" })).before).toBeUndefined();
    const half = buildReport(all.map((item) => (item.id === "1" ? { ...item, whole: false } : item)), client, now, choose({ periodo: "7d" }));
    expect([half.before, half.reading]).toEqual([undefined, 0]);
    expect(buildReport(all.map((item) => ({ ...item, whole: false })), client, now, choose({ periodo: "7d" })).reading).toBe(1);
  });
  it("põe a compra marcada no pedido certo e usa o nome completo", () => {
    const item = (startedAt: string, seller: string | null = null): StoredAttendance => ({ conversationId: "1", source: "meta", startedAt, kind: "pedido", seller, replies: [], talked: null, waiting: null, sold: true, unmarkedSale: true, led: false, messages: 2, clientMessages: 1 });
    const all = [contact("1", "2026-12-01T12:00:00Z", "2026-12-22T12:00:00Z", { bought: true, changed: "2026-12-09T13:00:00Z", items: [item("2026-12-01T12:00:00Z"), item("2026-12-09T12:00:00Z", "Lia"), item("2026-12-22T12:00:00Z")] })];
    expect(steps(buildReport(all, client, now), "semana").map((week) => week.service.sold)).toEqual([0, 0, 1, 0, 0]);
    expect(buildReport(all, { ...client, sale: "conversa", names: { Lia: "Lia Souza" } }, now).summary).toMatchObject({ sold: 3, unmarkedSales: 0, sellers: [{ name: "Lia Souza" }, { name: null }] });
  });
});

describe("leitura do Tintim", () => {
  const asked: string[] = [];
  beforeEach(() => {
    asked.length = 0;
    vi.stubEnv("TINTIM_TOKEN", "de-teste");
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      expect(init.method ?? "GET").toBe("GET");
      const path = url.split("/api/v2")[1];
      asked.push(path);
      const lead = (id: number, last: string, extra = {}) => ({ id, source: "meta", status_id: 5, first_message_datetime: "2026-12-08T12:00:00Z", last_message_datetime: last, last_status_change_datetime: null, is_active: true, name: "Pessoa", phone: "000", ...extra });
      const results = path.includes("/pipeline-stages") ? [{ id: 5, is_sales: true }]
        : path.includes("id_after=0") ? [lead(1, "2026-12-08T12:02:00Z"), lead(2, "2026-10-02T12:00:00Z"), lead(3, "2026-12-08T12:00:00Z", { is_active: false }), lead(9, "2026-12-08T12:00:00Z")]
        : path.includes("/messages") ? [{ message: "Tem ração?", from_me: false, message_datetime: "2026-12-08T12:00:00Z" }, { message: "Oi! Meu nome é Lia", from_me: true, message_datetime: "2026-12-08T12:02:00Z" }]
        : [];
      return new Response(JSON.stringify({ results, has_next: false }));
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("só baixa o que mudou e não guarda nome, telefone nem texto", async () => {
    const contacts = await readAccount(client, []);
    // As mais recentes primeiro, e o contato que não é cliente fica de fora.
    expect(asked.filter((path) => path.includes("/messages")).map((path) => path.split("/leads/")[1].split("/")[0])).toEqual(["1", "2"]);
    expect(contacts.map((item) => item.id)).toEqual(["1", "2", "9"]);
    expect(contacts[0]).toMatchObject({ bought: true, whole: true, items: [{ seller: "Lia", replies: [[Date.parse("2026-12-08T12:00:00Z"), Date.parse("2026-12-08T12:02:00Z")]] }] });
    expect(JSON.stringify(contacts)).not.toMatch(/ração|Pessoa|000"/);
    asked.length = 0;
    expect(await readAccount(client, contacts)).toEqual(contacts);
    expect(asked.some((path) => path.includes("/messages"))).toBe(false);
    // Leitura antiga, que só ia até o fim de novembro: lê de novo, uma vez, a conversa inteira.
    expect(await readAccount(client, contacts.map((item) => ({ ...item, whole: undefined })))).toEqual(contacts);
    expect(asked.filter((path) => path.includes("/messages"))).toHaveLength(2);
  });
  it("avisa o que falta em vez de ficar carregando para sempre", async () => {
    vi.stubEnv("TINTIM_TOKEN", "");
    expect(await readService("projeto-sem-conta")).toBeUndefined();
    expect((await readService(Object.keys(SERVICE_CLIENTS)[0]))?.problem).toContain("TINTIM_TOKEN");
  });
});
