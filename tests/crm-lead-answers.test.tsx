// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CrmProvider, serverFiles } from "../src/components/crm-context";
import { LeadPage } from "../src/components/crm-lead";
import type { CrmData, CrmDeal, CrmDetail, CrmEvent, CrmForm } from "../src/lib/crm/types";

const at = "2026-12-25T12:00:00Z";
const deal = {
  id: "lead-1", contactId: "c1", stageId: "e1", furthest: 1, status: "aberto", service: null, monthCents: 0, onceCents: 0, months: null, expectedOn: null, lostReason: null, lostNote: null, closedAt: null,
  stageSince: at, touchedAt: at, seenAt: at, channel: "direto", paid: false, origin: {}, projectId: null, createdAt: at, ownerId: null, tagIds: [], chat: null, form: null, activities: [],
  contact: { id: "c1", name: "Marina", phone: "5562900000000", email: null, instagram: null, business: null, businessTypes: [], city: null, uf: null, team: null, revenue: null, pains: [], createdAt: at },
} as unknown as CrmDeal;
const data = { stages: [{ id: "e1", name: "Novo lead", position: 1, chance: 10, staleDays: 1, color: "violet", icon: "entrada" }], deals: [deal], tags: [], settings: { lostReasons: [], goalCents: 0, defaultOwnerId: null }, unread: 0, scheduled: [] } as unknown as CrmData;
const form = (patch: Partial<CrmForm>): CrmForm => ({ id: "form-0001", version: "completa", state: "completo", step: 8, total: 8, stepId: null, channel: "direto", paid: false, origin: {}, page: null, createdAt: at, answers: {}, ...patch });
const event = (kind: string, form_id: string): CrmEvent => ({ id: `${kind}-${form_id}`, kind, text: "", data: { form_id, version: "completa", channel: "direto" }, memberId: null, createdAt: at });

let container: HTMLDivElement;
let root: Root;
beforeEach(() => { (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true; container = document.body.appendChild(document.createElement("div")); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

async function open(forms: CrmForm[], events: CrmEvent[]) {
  const detail: CrmDetail = { deal, others: [], forms, consents: [], events, chatId: null };
  const request = vi.fn(async () => new Response(JSON.stringify(detail)));
  await act(async () => root.render(<CrmProvider value={{ data, act: vi.fn(async () => ({})), request, reload: vi.fn(), members: [], me: "m1", base: "", today: "2026-12-25", files: serverFiles, link: null, peek: vi.fn(), open: vi.fn(), talk: vi.fn(), talkTo: vi.fn(), win: vi.fn(), lose: vi.fn(), schedule: vi.fn(), register: vi.fn(), adjust: vi.fn(), say: vi.fn() }}><LeadPage dealId="lead-1" move={vi.fn()} back={vi.fn()} /></CrmProvider>));
  return [...container.querySelectorAll<HTMLElement>(".crm-history li")];
}

describe("respostas do formulário no histórico do lead", () => {
  it("mostra todas as respostas numa nota só, no fim do formulário", async () => {
    const [finished, arrived] = await open([form({ answers: { nome: "Marina", whatsapp: "5562900000000", email: "marina@exemplo.com", negocio: "Pata Azul", tipo: ["Pet shop", "Clínica"], cidade: "Mineiros", uf: "GO", funcionarios: "4 a 10", problemas: ["Horário vazio na agenda", "Não sei de onde vem o cliente"], faturamento: "Até R$ 50 mil", ciente: "Entendi, quero conversar" } })], [event("formulario", "form-0001"), event("entrou", "form-0001")]);
    expect([...finished.querySelectorAll("dd")].map((item) => item.textContent)).toEqual(["Marina", expect.stringContaining("90000-0000"), "marina@exemplo.com", "Pata Azul", "Pet shop, Clínica", "Mineiros", "GO", "4 a 10", "Horário vazio na agenda, Não sei de onde vem o cliente", "Até R$ 50 mil", "Entendi, quero conversar"]);
    expect(arrived.querySelector(".crm-form")).toBeNull();
  });

  it("quem parou no meio mostra o que já respondeu e em que etapa parou", async () => {
    const [arrived] = await open([form({ state: "parcial", step: 2, answers: { nome: "Marina", email: "marina@exemplo.com" } })], [event("entrou", "form-0001")]);
    expect(arrived.textContent).toContain("Parou no meio");
    expect(arrived.textContent).toContain("Etapa 2 de 8");
    expect(arrived.textContent).toContain("marina@exemplo.com");
  });

  it("dois formulários do mesmo lead não misturam as respostas", async () => {
    const [second, first] = await open([form({ answers: { cidade: "Mineiros" } }), form({ id: "form-0002", version: "simples", answers: { cidade: "Jataí" } })], [event("formulario", "form-0002"), event("formulario", "form-0001")]);
    expect(second.querySelector("dd")?.textContent).toBe("Jataí");
    expect(first.querySelector("dd")?.textContent).toBe("Mineiros");
  });
});
