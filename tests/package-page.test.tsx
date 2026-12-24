// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlanoDetailView } from "@/components/plano-detail-view";
import type { Member, Plan, PlanCaptacao, Project, Task } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
const plan = { id: "p", projectId: "c", title: "Casa Caramelo", periodMonth: "2026-10", kind: "content", status: "draft" } as Plan;
const task = (id: string, status: Task["status"], sequenceOrder: number) =>
  ({ id, projectId: "c", planId: "p", captacaoId: "k", name: id, status, sequenceOrder, kind: "conteudo", description: "**Roteiro**\nTexto de " + id, comments: [], statusHistory: [], images: [], formatTagIds: ["reels"], channelTagIds: [], categoryTagIds: [] }) as unknown as Task;
const props = {
  plan,
  project: { id: "c", name: "Casa Caramelo" } as Project,
  today: "2026-10-15",
  initialCaptacoes: [{ id: "k", planId: "p", label: "Gravação na loja", packageKind: "capture", recordingAssigneeId: "m", editingAssigneeId: "m" } as PlanCaptacao],
  initialTasks: [task("Banho", "aguardando_captacao", 0), task("Tosa", "aprovacao_copy", 1)],
  initialApprovals: [],
  approvalResponses: [],
  captureSuggestions: [{ id: "e", planId: "p", eventType: "captacao:k", eventDate: "2026-10-20" }] as never,
  members: [{ id: "m", name: "Ana Souza" } as Member],
  formatTags: [{ id: "reels", label: "Reels", kind: "formato" as const, createdAt: "" }],
  channelTags: [],
  categoryTags: [],
  statusColors: [],
  currentUserId: "m",
};
let box: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.scrollTo = () => {};
  history.replaceState(null, "", "/planos/p?aba=pacotes");
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent)?.includes(text))!;
const press = (text: string) => act(async () => button(text).click());
const reply = (body: unknown, ok = true) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => body })));

it("a lista abre a página do pacote e o voltar retorna para a lista", async () => {
  await act(async () => root.render(<PlanoDetailView {...props} initialTab="pacotes" />));
  expect(box.textContent).toContain("Falta liberar 1 texto");
  await press("Gravação na loja");
  expect(location.search).toContain("pacote=k");
  expect(box.textContent).toContain("Pronto para gravar?");
  await press("Casa Caramelo, ");
  expect(location.search).not.toContain("pacote=");
  expect(box.textContent).toContain("Preparo");
});
it("marcar gravado move a tarefa para a criação e salva no servidor", async () => {
  reply({ task: { ...props.initialTasks[0], status: "pronto_para_criacao" } });
  await act(async () => root.render(<PlanoDetailView {...props} initialPackage="k" />));
  expect(box.querySelectorAll(".pk-recorded [role=checkbox]")).toHaveLength(1);
  await press("Gravado: Banho");
  expect(fetch).toHaveBeenCalledWith("/api/tasks/Banho", expect.objectContaining({ body: JSON.stringify({ status: "pronto_para_criacao" }) }));
  expect(button("Gravado: Banho").getAttribute("aria-checked")).toBe("true");
});
it("quando o servidor recusa, explica e não finge que gravou", async () => {
  reply({ error: "Outra pessoa mudou esta tarefa." }, false);
  await act(async () => root.render(<PlanoDetailView {...props} initialPackage="k" />));
  await press("Gravado: Banho");
  expect(box.querySelector('[role="alert"]')?.textContent).toBe("Outra pessoa mudou esta tarefa.");
  expect(button("Gravado: Banho").getAttribute("aria-checked")).toBe("false");
});
it("modo gravação mostra o roteiro e passa para o próximo", async () => {
  await act(async () => root.render(<PlanoDetailView {...props} initialPackage="k" />));
  await press("Modo gravação");
  expect(document.querySelector(".pk-reader")?.textContent).toContain("Texto de Banho");
  await press("Próximo conteúdo");
  expect(document.querySelector(".pk-reader")?.textContent).toContain("Texto de Tosa");
  expect(document.querySelector(".pk-reader")?.textContent).toContain("Texto ainda não liberado");
});
it("quem não edita lê o pacote sem controles, e o criativo não o abre", async () => {
  await act(async () => root.render(<PlanoDetailView {...props} initialPackage="k" canEdit={false} />));
  expect(box.textContent).toContain("Ana Souza");
  for (const label of ["Adicionar", "Ações do pacote", "Subir"]) expect(button(label), label).toBeUndefined();
  expect(box.querySelector('[role="switch"]')).toBeNull();
  await act(async () => root.render(<PlanoDetailView key="criativo" {...props} initialPackage="k" creativeOnly canEdit={false} />));
  expect(box.textContent).not.toContain("Pronto para gravar?");
});
