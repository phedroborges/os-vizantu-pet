// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlanosView } from "@/components/planos-view";
import { ClientDashboard, type DashboardItem } from "@/components/client-dashboard";
import { PlanoDetailView } from "@/components/plano-detail-view";
import type { Plan, Project, Task } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
const project = { id: "client", name: "Casa Caramelo" } as Project;
const plans = ["09", "10", "11"].map(
  (m) =>
    ({
      id: m,
      projectId: "client",
      title: `Casa Caramelo ${m}/26`,
      periodMonth: `2026-${m}`,
      kind: "content",
      status: "draft",
    }) as Plan,
);
const task = (id: string, assigneeId: string) =>
  ({
    id,
    projectId: "client",
    planId: "10",
    name: id,
    assigneeId,
    kind: "conteudo",
    status: "rascunho",
    comments: [],
    statusHistory: [],
    images: [],
    formatTagIds: [],
    channelTagIds: [],
    categoryTagIds: [],
  }) as unknown as Task;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-15T12:00:00Z"));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.setItem("vizantu-client-reviewer-name", "Maria");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("abre no mês atual, mantém campanhas e permite consultar o histórico", async () => {
  const campaign = { ...plans[1], periodMonth: undefined, id: "campaign", title: "Vacinação" };
  await act(async () =>
    root.render(
      <PlanosView
        projects={[project]}
        initialPlans={[...plans, campaign]}
        initialTasks={[]}
        today="2026-10-15"
        currentUserId="m1"
        currentUserRole="dono"
        canPlan
      />,
    ),
  );
  expect(container.querySelector('a[href="/planos/10"]')).not.toBeNull();
  expect(container.querySelector('a[href="/planos/campaign"]')).not.toBeNull();
  expect(container.querySelector('a[href="/planos/09"]')).toBeNull();
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Mês anterior"]')!.click());
  expect(container.querySelector('a[href="/planos/09"]')).not.toBeNull();
  expect(container.querySelector('a[href="/planos/10"]')).toBeNull();
  expect(container.querySelector(".pl-entry")?.textContent).toContain("Encerrado");
});
it("portal troca de plano sem misturar conteúdos e sem a opção Todos", async () => {
  const item = (month: string): DashboardItem => ({
    id: month,
    planId: month,
    planTitle: month,
    planPeriod: `2026-${month}`,
    name: `Conteúdo ${month}`,
    status: "aprovacao_copy",
    approvalStatus: "pending",
    reviewVersion: 1,
    dueDate: null,
    materialLink: null,
    captacaoLabel: null,
    formatLabel: null,
    channelLabel: null,
    categoryLabel: null,
    reference: null,
    description: "Texto",
    updatedAt: "2026-10-15",
  });
  const available = plans
    .filter((p) => p.id !== "09")
    .map((p) => ({ id: p.id, title: p.title, period: p.periodMonth! }));
  const fetchMock = vi.fn(async (url: string) => {
    const id = url.includes("11") ? "11" : "10";
    return { ok: true, json: async () => ({ items: [item(id)], plans: available, selectedPlanId: id }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  await act(async () =>
    root.render(
      <ClientDashboard
        clientName="Casa Caramelo"
        initialItems={[item("09"), item("10")]}
        initialPlans={available}
        initialPlanId="10"
        events={[]}
        initialScore={null}
      />,
    ),
  );
  expect(container.textContent).toContain("Conteúdo 10");
  expect(container.textContent).not.toContain("Conteúdo 09");
  await act(async () => container.querySelector<HTMLButtonElement>(".cd-plan-filter .task-choice")!.click());
  const choices = Array.from(document.querySelectorAll<HTMLButtonElement>(".choice-popup [aria-pressed]"));
  expect(choices.some((b) => b.textContent === "Todos")).toBe(false);
  await act(async () => choices.find((b) => b.textContent?.includes("11"))!.click());
  expect(fetchMock).toHaveBeenCalledWith("/api/c/items?planId=11", expect.anything());
  expect(container.textContent).toContain("Conteúdo 11");
  expect(container.textContent).not.toContain("Conteúdo 10");
});
const detail = {
  plan: plans[1],
  project,
  initialCaptacoes: [],
  initialTasks: [task("Minha demanda", "creative"), task("Outra pessoa", "someone")],
  initialApprovals: [],
  approvalResponses: [],
  captureSuggestions: [],
  members: [],
  formatTags: [{ id: "reels", label: "Reels", kind: "formato" as const, createdAt: "2026-10-15" }],
  channelTags: [],
  categoryTags: [],
  statusColors: [],
  currentUserId: "creative",
};
it("diretor criativo vê somente suas demandas, sem configuração, pacotes e link do cliente", async () => {
  await act(async () => root.render(<PlanoDetailView {...detail} creativeOnly canEdit={false} />));
  expect(container.textContent).toContain("Minha demanda");
  expect(container.textContent).not.toContain("Outra pessoa");
  expect(container.textContent).not.toContain("Pacotes de produção");
  expect(container.textContent).not.toContain("Link do cliente");
  expect(container.textContent).not.toContain("Enviar textos pendentes");
});
it("gerar conteúdos novos é opção e já vem configurado com cinco", async () => {
  await act(async () => root.render(<PlanoDetailView {...detail} />));
  const button = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Novo pacote"))!;
  await act(async () => button.click());
  await act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Criar conteúdos novos")!.click());
  expect(document.querySelector<HTMLInputElement>('input[type="number"]')?.value).toBe("5");
  expect(document.body.textContent).toContain("Criar pacote com 5 conteúdos");
});
it("novo pacote junta demandas que já existem e não cria nenhuma", async () => {
  const pack = { id: "pk", planId: detail.plan.id, label: "Reels", packageKind: "creation", sequenceOrder: 0, createdAt: "2026-10-15" };
  let fail = true;
  const fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/plan-captacoes") return { ok: true, json: async () => ({ captacao: pack }) };
    if (fail) return { ok: false, json: async () => ({ error: "Sem conexão." }) };
    return { ok: true, json: async () => ({ task: { ...detail.initialTasks[0], captacaoId: "pk" } }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  await act(async () => root.render(<PlanoDetailView {...detail} />));
  const click = async (match: (text: string) => boolean) => {
    const found = [...document.querySelectorAll("button")].filter((b) => match(b.textContent ?? "")).at(-1)!;
    await act(async () => found.click());
  };
  await click((text) => text.includes("Novo pacote"));
  await act(async () => document.querySelectorAll<HTMLButtonElement>(".pl-picker button")[0].click());
  await click((text) => text === "Criar pacote (1)");
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("Sem conexão.");
  fail = false;
  await click((text) => text === "Adicionar os que faltam (1)");
  const created = fetchMock.mock.calls.filter(([url]) => url === "/api/plan-captacoes") as unknown as [string, RequestInit][];
  expect(created).toHaveLength(1);
  expect(JSON.parse(String(created[0][1].body))).not.toHaveProperty("itemCount");
  const last = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit];
  expect(last[0]).toMatch(/^\/api\/tasks\//);
  expect(JSON.parse(String(last[1].body))).toEqual({ captacaoId: "pk" });
  expect(document.body.textContent).toContain("Pacote Reels criado.");
});
