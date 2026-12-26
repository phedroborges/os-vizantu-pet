// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { placeFor } from "@/components/rich-text-field";
import { TaskDetailLoader } from "@/components/task-detail-loader";
import type { Task } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/resize-image", () => ({ resizeImageFile: async (file: File) => file }));

// O servidor de verdade muda só o que recebe. Aqui ele também recebe mudança de
// outra pessoa enquanto a tarefa está aberta nesta tela.
let root: Root, host: HTMLDivElement, server: Task, patches: Record<string, unknown>[], uploads: ((url: string) => void)[], hold: Promise<void> | undefined;
const base = { id: "a", projectId: "p1", name: "Vídeo", kind: "tarefa", status: "rascunho", dueDate: "2026-12-30", description: "", comments: [], images: [], formatTagIds: [], channelTagIds: [], categoryTagIds: [], lists: [], statusHistory: [] };
const onSaved = vi.fn();
beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); localStorage.clear(); onSaved.mockClear();
  server = { ...base } as unknown as Task; patches = []; uploads = []; hold = undefined;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "/api/uploads") return new Promise((resolve) => uploads.push((to) => resolve(Response.json({ url: to }))));
    if (init?.method !== "PATCH") return Response.json({ activity: [], preferences: {} });
    const patch = JSON.parse(String(init.body));
    patches.push(patch);
    await hold;
    server = { ...server, ...patch, name: String(patch.name ?? server.name).trim() };
    return Response.json({ task: server });
  });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const open = () => act(async () => root.render(<TaskDetailLoader {...({ task: { ...server }, projects: [{ id: "p1", name: "Projeto" }], members: [{ id: "m1", name: "Bia", active: true }], formatTags: [], channelTags: [], statusColors: [], currentUserId: "m1", defaultProjectId: "p1", canEdit: true, onClose: vi.fn(), onSaved } as unknown as ComponentProps<typeof TaskDetailLoader>)} />));
const title = () => document.querySelector<HTMLTextAreaElement>(".meta-title-input")!;
const type = (text: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(title(), text); title().dispatchEvent(new Event("input", { bubbles: true })); });
const pause = (ms = 800) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const settle = () => pause(0);

it("mudar o nome não desfaz a etapa nem o texto que outra pessoa mudou, e a tela acompanha", async () => {
  await open();
  server = { ...server, status: "aprovado", description: "Texto do cliente" } as Task;
  await type("Vídeo novo"); await pause();
  expect(patches).toEqual([{ name: "Vídeo novo" }]);
  expect(server).toMatchObject({ status: "aprovado", description: "Texto do cliente" });
  expect(document.body.textContent).toContain("Texto do cliente");
  expect(document.body.textContent).toContain("Aprovado");
  // A gravação seguinte também não manda o que não é dela.
  await type("Vídeo novíssimo"); await pause();
  expect(patches[1]).toEqual({ name: "Vídeo novíssimo" });
});
it("o que foi digitado enquanto salvava continua na tela e vai em seguida, sem levar valor velho", async () => {
  await open();
  let free = () => {};
  hold = new Promise((resolve) => { free = resolve; });
  await type("Um "); await pause();
  server = { ...server, status: "aprovado" } as Task;
  await type("Um dois"); await pause();
  await act(async () => { free(); }); await settle();
  expect(title().value).toBe("Um dois");
  expect(patches).toEqual([{ name: "Um " }, { name: "Um dois" }]);
  expect(server).toMatchObject({ name: "Um dois", status: "aprovado" });
});
it("tirar o prazo grava sem prazo", async () => {
  await open();
  const day = document.querySelector<HTMLButtonElement>(".vz-date-picker")!;
  await act(async () => day.click()); await pause();
  const clear = [...document.querySelectorAll<HTMLButtonElement>(".date-choice button")].find((item) => item.textContent?.trim() === "Sem data")!;
  await act(async () => clear.click()); await settle();
  expect(patches).toEqual([{ dueDate: "" }]);
});
it("várias imagens de uma vez ficam todas, com o que foi escrito durante o envio", async () => {
  await open();
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: ["1", "2", "3"].map((name) => new File(["x"], `${name}.png`, { type: "image/png" })) });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
  await type("Escrito durante");
  for (const at of [0, 1, 2]) { await act(async () => uploads[at](`https://x/${at}.png`)); await settle(); }
  await pause();
  expect(server.images).toEqual(["https://x/0.png", "https://x/1.png", "https://x/2.png"]);
  expect(server.name).toBe("Escrito durante");
});
it("a imagem colada no texto entra no lugar dela, mesmo se o texto mudou", () => {
  const put = (pasted: string, current: string, start: number, end = start) => { const { at, to } = placeFor(pasted, current, start, end); return `${current.slice(0, at)}[img]${current.slice(to)}`; };
  expect(put("ab|cd", "ab|cd", 2, 3)).toBe("ab[img]cd");
  expect(put("abcd", "ab novo cd", 2)).toBe("ab[img] novo cd");
  expect(put("abcd", "novo abcd", 2)).toBe("novo ab[img]cd");
  expect(put("abcd", "abcd continua", 4)).toBe("abcd continua[img]");
  expect(put("abcd", "outro", 2)).toBe("outro[img]");
});
