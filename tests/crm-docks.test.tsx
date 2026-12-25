// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CrmView } from "../src/components/crm-view";
import type { CrmData, CrmDeal } from "../src/lib/crm/types";

const at = new Date(Date.now() - 45 * 86_400_000).toISOString();
const lead = (n: number, patch: Partial<CrmDeal> = {}) => ({
  id: `lead-${n}`, contactId: `c${n}`, funnel: "aquisicao", stageId: "e1", furthest: 1, status: "aberto", service: null, monthCents: 199000, onceCents: 0, months: null, expectedOn: null, lostReason: null, lostNote: null, closedAt: null,
  stageSince: at, touchedAt: at, seenAt: at, channel: "meta_ads", paid: true, origin: {}, projectId: null, createdAt: at, ownerId: null, tagIds: [], chat: { id: `chat-${n}`, unread: 0 }, form: null, activities: [],
  contact: { id: `c${n}`, name: `Pessoa ${n}`, phone: `556290000000${n}`, email: null, instagram: null, business: `Pet ${n}`, businessTypes: [], city: null, uf: null, team: null, revenue: null, pains: [], createdAt: at },
  ...patch,
}) as unknown as CrmDeal;
const make = (deals: CrmDeal[]) => ({ stages: [{ id: "e1", funnel: "aquisicao", name: "Novo lead", position: 1, chance: 10, staleDays: 1, color: "violet", icon: "entrada" }], deals, tags: [], settings: { lostReasons: [], goalCents: 0, defaultOwnerId: null }, unread: 0, scheduled: [] }) as unknown as CrmData;

let container: HTMLDivElement;
let root: Root;
let server: CrmData;
const request = vi.fn(async (url: string, init?: RequestInit) => {
  if (url === "/api/crm/conversas" && init?.method === "POST") { server = make(server.deals.map((deal) => (deal.chat ? deal : { ...deal, chat: { id: "chat-nova", unread: 0 } } as CrmDeal))); return new Response(JSON.stringify({ chatId: "chat-nova" })); }
  if (url === "/api/crm") return new Response(JSON.stringify(server));
  if (url === "/api/crm/whatsapp") return new Response(JSON.stringify({ configured: true }));
  if (url === "/api/crm/conversas") return new Response(JSON.stringify({ chats: [], replies: [] }));
  return new Response(JSON.stringify({ messages: [], more: false, scheduled: [], deal: server.deals[0], others: [], forms: [], consents: [], events: [], chatId: "chat-1" }));
});
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  window.history.replaceState(null, "", "/crm");
  container = document.body.appendChild(document.createElement("div")); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

const show = async (deals: CrmDeal[]) => { server = make(deals); await act(async () => root.render(<CrmView initial={server} members={[]} me="m1" request={request as never} />)); };
const press = async (label: string) => act(async () => { container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click(); });
const docks = () => [...container.querySelectorAll(".crm-dock")].map((item) => item.getAttribute("aria-label"));

it("o cartão mostra o valor à parte, o tempo sem contato, e não tem mais o botão de etapa", async () => {
  await show([lead(1)]);
  const card = container.querySelector(".crm-card")!;
  expect(card.querySelector(".crm-price")!.textContent).toBe("R$\u00a01.990/mês");
  expect(card.querySelector(".crm-step")!.textContent).toBe("Parado há 45 dias");
  expect(card.querySelector(".crm-foot")!.textContent).toContain("Meta Ads");
  expect(card.textContent).not.toContain("Mover");
});

it("a conversa abre no canto, sem sair do funil, e no máximo duas", async () => {
  await show([lead(1), lead(2), lead(3)]);
  await press("Conversar com Pessoa 1");
  await press("Conversar com Pessoa 2");
  expect(docks()).toEqual(["Conversa com Pet 1", "Conversa com Pet 2"]);
  expect(window.location.search).toBe("");
  await press("Conversar com Pessoa 3");
  expect(docks()).toEqual(["Conversa com Pet 2", "Conversa com Pet 3"]);
  await press("Fechar conversa com Pet 2");
  expect(docks()).toEqual(["Conversa com Pet 3"]);
});

it("minimiza, volta e convive com a ficha do lead", async () => {
  await show([lead(1)]);
  await press("Conversar com Pessoa 1");
  await press("Minimizar");
  expect(container.querySelector(".crm-dock .crm-messages")).toBeNull();
  await press("Conversar com Pessoa 1");
  expect(container.querySelector(".crm-dock .crm-messages")).not.toBeNull();
  await act(async () => container.querySelector<HTMLElement>(".crm-dock .crm-chatwho")!.click());
  expect(container.querySelector(".crm-drawer")).not.toBeNull();
  expect(container.querySelector(".crm-docks")!.getAttribute("data-beside")).toBe("true");
});

it("sem conversa ainda, cria e já abre no canto", async () => {
  await show([lead(4, { chat: null })]);
  await press("Conversar com Pessoa 4");
  expect(docks()).toEqual(["Conversa com Pet 4"]);
});

it("a linha do tempo usa o último contato, e o texto da tarefa não aparece", async () => {
  const task = (id: string, dueOn: string, patch = {}) => ({ id, dealId: "lead-1", kind: "ligacao", title: `Ligar ${id}`, dueOn, dueTime: null, doneAt: null, ...patch });
  const talked = new Date(Date.now() - 2 * 3_600_000).toISOString();
  await show([
    lead(1, { activities: [task("a", "2099-01-01")] as never, chat: { id: "chat-1", unread: 0, lastAt: talked, lastMine: true } as never }),
    lead(2, { activities: [task("b", "2000-01-01"), task("c", "2099-01-01")] as never }),
    lead(3, { activities: [task("d", "2099-01-01"), task("e", "2000-01-01", { doneAt: talked })] as never }),
    lead(4, { touchedAt: new Date().toISOString() }),
  ]);
  const card = (n: number) => [...container.querySelectorAll(".crm-card")].find((item) => item.textContent!.includes(`Pet ${n}`))!;
  const line = (n: number) => card(n).querySelector(".crm-step")!.textContent;
  const icon = (n: number) => { const spot = card(n).querySelector<HTMLElement>("[data-tasks]")!; return [spot.dataset.tasks, spot.textContent, spot.title]; };
  expect([line(1), line(2), line(3), line(4)]).toEqual(["Sem contato há 2 h", "Parado há 45 dias", "Sem contato há 2 h", "Entrou há 45 dias"]);
  expect(icon(1)).toEqual(["pendente", "1", "1 tarefa pendente"]);
  expect(icon(2)).toEqual(["atrasada", "2", "2 tarefas pendentes, 1 atrasada"]);
  expect(icon(4)).toEqual(["em-dia", "", "Nenhuma tarefa pendente"]);
  expect(container.querySelector(".crm-board")!.textContent).not.toContain("Ligar");
  await act(async () => card(2).querySelector<HTMLElement>("[data-tasks]")!.click());
  expect(container.querySelector(".crm-drawer .crm-todo")!.textContent).toContain("Ligar b");
});
