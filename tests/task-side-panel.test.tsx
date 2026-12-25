// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TaskDetailLoader } from "@/components/task-detail-loader";
import type { Task } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// A tarefa na tela grande ou na barra lateral, à escolha de cada pessoa.
let root: Root, host: HTMLDivElement;
const sent = vi.fn();
const task = (id: string, more = {}) => ({ id, projectId: "p1", name: `Tarefa ${id}`, kind: "tarefa", status: "nao_iniciada", description: "", comments: [], images: [], formatTagIds: [], channelTagIds: [], categoryTagIds: [], lists: [], statusHistory: [], ...more }) as unknown as Task;
const show = (props: Record<string, unknown>) => act(async () => root.render(<TaskDetailLoader {...({ projects: [{ id: "p1", name: "Projeto" }], members: [], formatTags: [], channelTags: [], statusColors: [], currentUserId: "m1", defaultProjectId: "p1", canEdit: true, onClose: vi.fn(), onSaved: vi.fn(), ...props } as unknown as ComponentProps<typeof TaskDetailLoader>)} />));
const button = (label: string) => document.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
const title = () => document.querySelector<HTMLTextAreaElement>(".meta-title-input")!.value;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); localStorage.clear(); sent.mockClear();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => { if (init?.method === "PATCH") sent(url, JSON.parse(String(init.body))); return Response.json({ activity: [], preferences: {} }); });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it("o ícone leva para a lateral, guarda na conta e volta; trocar de tarefa mantém a barra", async () => {
  await show({ task: task("a") });
  expect(document.querySelector("[data-side]")).toBeNull();
  expect(document.querySelector('[data-slot="dialog-overlay"]')).not.toBeNull();
  await act(async () => button("Abrir na lateral")!.click());
  const bar = document.querySelector("[data-side]")!;
  expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeNull();
  expect(sent).toHaveBeenLastCalledWith("/api/preferences", { taskPanel: "lateral" });
  await show({ task: task("b") });
  expect([document.querySelector("[data-side]") === bar, title()]).toEqual([true, "Tarefa b"]);
  await act(async () => button("Abrir na tela grande")!.click());
  expect(document.querySelector("[data-side]")).toBeNull();
  expect(sent).toHaveBeenLastCalledWith("/api/preferences", { taskPanel: "tela" });
});
it("o que muda na lista entra na tarefa aberta, sem apagar o que está sendo escrito", async () => {
  const open = task("a");
  await show({ task: open, listed: open });
  const field = document.querySelector<HTMLTextAreaElement>(".meta-title-input")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "Escrevendo"); field.dispatchEvent(new Event("input", { bubbles: true })); });
  await show({ task: open, listed: task("a", { name: "Outro nome", driveLink: "https://drive.google.com/novo" }) });
  expect(title()).toBe("Escrevendo");
  expect([...document.querySelectorAll<HTMLInputElement>("input")].some((input) => input.value === "https://drive.google.com/novo") || document.body.innerHTML.includes("https://drive.google.com/novo")).toBe(true);
});
