import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildReport, periodStart, type ServiceClient, type ServiceContact } from "../src/lib/service/report";
import { readAccount, readService } from "../src/lib/service/tintim";
import { SERVICE_CLIENTS } from "../src/lib/service/clients";

const week: [number, number] = [480, 1080];
const client: ServiceClient = { account: "conta", sale: "tintim", hours: { 1: week, 2: week, 3: week, 4: week, 5: week, 6: [480, 720] }, ignore: ["9"] };
const now = Date.parse("2026-12-26T15:00:00Z");
const contact = (id: string, first: string, last = first, more: Partial<ServiceContact> = {}): ServiceContact => ({ id, source: "untracked", bought: false, first, last, changed: null, items: [], ...more });

describe("relatório do Tintim", () => {
  it("compara a semana atual com as três anteriores", () => {
    expect(new Date(periodStart(now)).toISOString()).toBe("2026-11-30T03:00:00.000Z");
    expect(buildReport([], client, now).weeks.map((item) => item.label)).toEqual(["30 nov a 6 dez", "7 a 13 dez", "14 a 20 dez", "21 a 26 dez (6 dias)"]);
    // Domingo às 23h em São Paulo ainda é a mesma semana; meia hora de segunda já é outra.
    expect(new Date(periodStart(Date.parse("2026-12-28T02:00:00Z"))).toISOString()).toBe("2026-11-30T03:00:00.000Z");
    expect(buildReport([], client, Date.parse("2026-12-28T03:30:00Z")).weeks.at(-1)!.label).toBe("28 dez (1 dia)");
  });
  it("conta origem, compra e quem sumiu sem misturar quem não é cliente", () => {
    const report = buildReport([
      contact("1", "2026-12-08T12:00:00Z", "2026-12-22T12:00:00Z", { source: "meta", bought: true }),
      contact("2", "2026-12-09T12:00:00Z"),
      contact("3", "2026-10-01T12:00:00Z", "2026-10-02T12:00:00Z", { bought: true }),
      contact("9", "2026-12-08T12:00:00Z"),
    ], client, now);
    expect(report).toMatchObject({ period: "30 de novembro a 26 de dezembro", conversations: 2, others: 1, clients: { active: 1, quiet: 2, quietBuyers: 1, since: "Quem já tinha falado até 11 de dezembro" } });
    expect(report.flows).toEqual([{ channel: "meta_ads", door: "whatsapp", status: "ganho", count: 1 }, { channel: "direto", door: "whatsapp", status: "aberto", count: 1 }]);
    expect(report.weeks[1]).toMatchObject({ conversations: 2, ads: 1, sold: 1 });
  });
  it("compara a semana atual com os mesmos dias da passada", () => {
    // Sábado às 12h: o contato de sábado passado às 14h ainda não entra na comparação.
    const report = buildReport([contact("1", "2026-12-15T12:00:00Z"), contact("2", "2026-12-19T17:00:00Z"), contact("3", "2026-12-22T12:00:00Z")], client, now);
    expect(report.weeks.map((item) => item.conversations)).toEqual([0, 0, 2, 1]);
    expect(report.before.conversations).toBe(1);
  });
  it("põe a compra marcada no pedido certo e usa o nome completo", () => {
    const item = (startedAt: string, seller: string | null = null) => ({ conversationId: "1", source: "meta" as const, startedAt, kind: "pedido" as const, seller, replies: [], talked: null, waiting: null, sold: true, unmarkedSale: true, led: false, messages: 2, clientMessages: 1 });
    const all = [contact("1", "2026-12-01T12:00:00Z", "2026-12-22T12:00:00Z", { bought: true, changed: "2026-12-09T13:00:00Z", items: [item("2026-12-01T12:00:00Z"), item("2026-12-09T12:00:00Z", "Lia"), item("2026-12-22T12:00:00Z")] })];
    expect(buildReport(all, client, now).weeks.map((week) => week.service.sold)).toEqual([0, 1, 0, 0]);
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
    const contacts = await readAccount(client, [], now);
    expect(asked.filter((path) => path.includes("/messages"))).toHaveLength(1);
    expect(contacts.map((item) => item.id)).toEqual(["1", "2", "9"]);
    expect(contacts[0]).toMatchObject({ bought: true, items: [{ seller: "Lia", replies: [[Date.parse("2026-12-08T12:00:00Z"), Date.parse("2026-12-08T12:02:00Z")]] }] });
    expect(JSON.stringify(contacts)).not.toMatch(/ração|Pessoa|000"/);
    asked.length = 0;
    expect(await readAccount(client, contacts, now)).toEqual(contacts);
    expect(asked.some((path) => path.includes("/messages"))).toBe(false);
  });
  it("avisa o que falta em vez de ficar carregando para sempre", async () => {
    vi.stubEnv("TINTIM_TOKEN", "");
    expect(await readService("projeto-sem-conta")).toBeUndefined();
    expect((await readService(Object.keys(SERVICE_CLIENTS)[0]))?.problem).toContain("TINTIM_TOKEN");
  });
});
