// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientAccessPanel } from "../src/components/client-access-panel";
import { FinanceDashboard } from "../src/components/finance-dashboard";
import { MemberFinanceView } from "../src/components/member-finance-view";
import { currentMonthKey, moveMonth } from "../src/lib/dates";
import { readTeam } from "../src/lib/finance/team";
import type { Contract } from "../src/lib/types";
import { financeFixture } from "./finance-fixture";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

let root: Root, container: HTMLDivElement;
const now = currentMonthKey();
const person = financeFixture.members[0];
const contract: Contract = { id: "c1", projectId: financeFixture.projects[0].id, title: "Gestão", templateId: "pet_performance", paymentMode: "pre", paymentStructure: "mensal", status: "assinado", body: "", createdAt: "", updatedAt: "", fields: { valor_mensal: "2000", vigencia_inicio: moveMonth(now, -1) + "-01", vigencia_meses: "3" } };
const production = { ...financeFixture, entries: [], tasks: financeFixture.tasks.map((task) => ({ ...task, statusHistory: [{ status: "aprovado" as const, enteredAt: `${now}-01T15:00:00Z`, exitedAt: null }] })) };
const button = (label: string) => [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === label);
const click = async (element?: HTMLElement | null) => { expect(element).toBeTruthy(); await act(async () => element!.click()); };
async function type(label: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
const request = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
  if (init?.method === "POST") return Response.json({ ok: true });
  return Response.json(url.includes("production") ? production : { contracts: [contract], projects: financeFixture.projects, entries: [], settings: financeFixture.settings });
});
const sent = () => request.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(String(init!.body)));
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); window.scrollTo = vi.fn() as never; request.mockClear(); container = document.createElement("div"); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const mount = (start = {}) => act(async () => root.render(<FinanceDashboard start={start} request={request} />));

describe("Financeiro", () => {
  it("abre no valor contratado do mês, sem custo, imposto ou resultado", async () => {
    await mount();
    expect(container.querySelector(".fn-big")?.textContent).toMatch(/R\$\s2\.000/);
    expect(container.textContent).toContain("Aurora Clínica");
    expect(container.textContent).not.toMatch(/imposto|margem|custo|resultado|MRR/i);
    expect(container.querySelector<HTMLAnchorElement>("a.fn-contracts")?.getAttribute("href")).toBe("/contratos?contrato=c1");
    await click(container.querySelector<HTMLElement>('[aria-label="Mês anterior"]'));
    await click(container.querySelector<HTMLElement>('[aria-label="Mês anterior"]'));
    expect(container.textContent).toContain("Nenhum contrato em");
  });
  it("mostra a equipe, abre peça por peça e fecha o mês com desconto e motivo", async () => {
    await mount({ aba: "equipe" });
    expect(container.querySelector(".fn-big")?.textContent).toMatch(/R\$\s280/);
    await click(container.querySelector<HTMLElement>("button.fn-team"));
    expect(container.querySelectorAll(".fn-pieces a")).toHaveLength(5);
    expect(container.querySelector(".fn-pieces a")?.getAttribute("href")).toMatch(/^\/tarefas\/task-/);
    await click(button("Fechar o mês")); await click(button("Adicionar ajuste")); await click(button("Descontar"));
    await type("Valor do ajuste 1", "20,50");
    const confirm = () => document.querySelector<HTMLElement>("[role=dialog] footer .os-new");
    await click(confirm());
    expect(document.querySelector("[role=dialog] [role=alert]")?.textContent).toContain("motivo");
    expect(sent()).toEqual([]);
    await type("Motivo do ajuste 1", "Peça refeita");
    expect(document.querySelector("[role=dialog] [role=alert]")).toBeNull();
    await click(confirm());
    expect(sent()).toEqual([{ action: "closeMonth", memberId: person.id, competence: now, requestId: expect.any(String), adjustments: [{ description: "Peça refeita", amount: -2050 }] }]);
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });
  it("edita a tabela de preços e recusa preço vazio", async () => {
    await mount({ aba: "equipe" });
    await click(button("Editar preços")); await type("Reels, cada peça", ""); await click(button("Salvar preços"));
    expect(container.textContent).toContain("maior que zero"); expect(sent()).toEqual([]);
    await type("Reels, cada peça", "80"); await click(button("Salvar preços"));
    expect(sent()[0]).toMatchObject({ action: "rates", rates: { reels: { unit: 8000, pack: 28000 }, manual: { unit: 35000, pack: null } } });
  });
  it("erro numa aba não derruba a outra e dá para tentar de novo", async () => {
    request.mockImplementationOnce(async () => Response.json({ error: "fora do ar" }, { status: 500 }));
    await mount();
    expect(container.querySelector("[role=alert]")).toBeTruthy();
    await click(button("Equipe criativa"));
    expect(container.querySelector("[role=alert]")).toBeNull(); expect(container.querySelector(".fn-team")).toBeTruthy();
    request.mockImplementationOnce(async () => { throw new TypeError("sem rede"); });
    await click(button("Contratos")); await click(button("Tentar de novo"));
    expect(container.querySelector(".fn-contracts")).toBeTruthy();
  });
});

it("Meu financeiro mostra as peças, o valor e pede a nota que falta", async () => {
  const past = moveMonth(now, -1);
  const closing = { id: "f1", number: 1, memberId: person.id, competence: past, lines: [{ kind: "peca" as const, description: "Reels antigo", amount: 7000, projectName: "Aurora Clínica" }], total: 7000, taskIds: [], closedAt: `${now}-01T12:00:00Z`, closedBy: null, paidOn: null, invoiceName: null, invoiceUploadedAt: null };
  const data = readTeam({ ...production, closings: [closing] }).person(person, `${now}-15`);
  await act(async () => root.render(<MemberFinanceView data={data} request={request} />));
  expect(container.querySelector(".fn-big")?.textContent).toMatch(/R\$\s280/);
  expect(container.textContent).toContain("Falta a nota fiscal de");
  await click(container.querySelector<HTMLElement>(".rl-alert button"));
  expect(container.querySelector(".fn-big")?.textContent).toMatch(/R\$\s70/);
  expect(button("Enviar nota fiscal")).toBeTruthy();
  expect(button("Editar preços")).toBeUndefined();
});

it("pausar a página do cliente pede motivo e mostra o erro sem fechar", async () => {
  const access = vi.fn(async (_url: string, init?: RequestInit) => (init?.method === "PUT" ? Response.json(JSON.parse(String(init.body))) : Response.json({ blocked: false, reason: "" })));
  await act(async () => root.render(<ClientAccessPanel projectId="p1" projectName="Casa Caramelo" request={access} />));
  await click(button("Pausar acesso"));
  const confirm = () => document.querySelector<HTMLButtonElement>("[role=dialog] footer .os-new")!;
  expect(confirm().disabled).toBe(true);
  const input = document.querySelector<HTMLInputElement>("[role=dialog] input")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Pagamento em atraso"); input.dispatchEvent(new Event("input", { bubbles: true })); });
  access.mockImplementationOnce(async () => Response.json({ error: "Tente mais tarde." }, { status: 500 }));
  await click(confirm());
  expect(document.querySelector("[role=dialog] [role=alert]")).toBeTruthy();
  await click(confirm());
  expect(container.textContent).toContain("Acesso pausado"); expect(container.textContent).toContain("Pagamento em atraso");
  await click(button("Liberar acesso"));
  expect(container.textContent).toContain("aprova os conteúdos");
});
