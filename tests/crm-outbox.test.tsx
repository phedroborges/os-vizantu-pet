// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CrmView } from "../src/components/crm-view";
import type { CrmData } from "../src/lib/crm/types";

const at = "2026-12-01T12:00:00.000Z";
const deal = (n: number) => ({
  id: `lead-${n}`, contactId: `c${n}`, funnel: "aquisicao", stageId: "e1", furthest: 1, status: "aberto", service: null, monthCents: 0, onceCents: 0, months: null, expectedOn: null, lostReason: null, lostNote: null, closedAt: null,
  stageSince: at, touchedAt: at, seenAt: at, channel: "meta_ads", paid: true, origin: {}, projectId: null, createdAt: at, ownerId: null, tagIds: [], chat: { id: `chat-${n}`, unread: 0 }, form: null, activities: [],
  contact: { id: `c${n}`, name: `Pessoa ${n}`, phone: `556290000000${n}`, email: null, instagram: null, business: `Pet ${n}`, businessTypes: [], city: null, uf: null, team: null, revenue: null, pains: [], createdAt: at },
});
const server = { stages: [{ id: "e1", funnel: "aquisicao", name: "Novo lead", position: 1, chance: 10, staleDays: 1, color: "violet", icon: "entrada" }], deals: [deal(1)], tags: [], settings: { lostReasons: [], goalCents: 0, defaultOwnerId: null }, unread: 0, scheduled: [] } as unknown as CrmData;
let offline = false;
const sent: string[] = [];
const request = vi.fn(async (url: string, init?: RequestInit) => {
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  if (body.action === "enviar") { if (offline) throw new TypeError("Failed to fetch"); sent.push(body.text); return new Response("{}"); }
  if (url === "/api/crm") return new Response(JSON.stringify(server));
  if (url === "/api/crm/whatsapp") return new Response(JSON.stringify({ configured: true }));
  if (url === "/api/crm/conversas") return new Response(JSON.stringify({ chats: [], replies: [] }));
  return new Response(JSON.stringify({ messages: [], more: false, scheduled: [] }));
});
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  window.history.replaceState(null, "", "/crm");
  container = document.body.appendChild(document.createElement("div")); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
const press = async (label: string) => act(async () => { container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click(); });
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 20)); });

it("mensagem que não saiu continua lá depois de fechar a conversa, e dá para reenviar", async () => {
  await act(async () => root.render(<CrmView initial={server} members={[]} me="m1" request={request as never} />));
  await press("Conversar com Pessoa 1");
  await settle();
  const field = container.querySelector<HTMLTextAreaElement>(".crm-dock textarea")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "Oi, tudo bem?"); field.dispatchEvent(new Event("input", { bubbles: true })); });
  offline = true;
  await press("Enviar");
  await settle();
  expect(container.querySelector('[data-out="falhou"]')?.textContent).toContain("Oi, tudo bem?");
  await press("Fechar conversa com Pet 1");
  expect(container.querySelector(".crm-dock")).toBeNull();
  await press("Conversar com Pessoa 1");
  await settle();
  expect(container.querySelector('[data-out="falhou"]')?.textContent).toContain("Oi, tudo bem?");
  offline = false;
  await act(async () => { [...container.querySelectorAll<HTMLButtonElement>(".crm-dock button")].find((item) => /de novo|reenviar/i.test(item.textContent ?? ""))!.click(); });
  await settle();
  expect(sent).toEqual(["Oi, tudo bem?"]);
  expect(container.querySelector("[data-out]")).toBeNull();
});
