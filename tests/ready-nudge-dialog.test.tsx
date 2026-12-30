// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReadyNudge } from "../src/components/ready-nudge";

const DAY = 86_400_000;
const tasks = [
  { id: "t1", name: "V23 · Dia de adoção", projectName: "Clínica Vida", waitingMs: 6.5 * DAY },
  { id: "t2", name: "V24 · Banho e tosa", projectName: "Bicho Feliz", waitingMs: 1.2 * DAY },
];
let patchOk = true;
let root: Root;
const request = vi.fn(async (_url: string, init?: RequestInit) =>
  init?.method === "PATCH" ? new Response("{}", { status: patchOk ? 200 : 500 }) : Response.json({ tasks }),
);
const text = () => document.body.textContent ?? "";
const button = (name: string) => [...document.querySelectorAll("button")].find((item) => (item.getAttribute("aria-label") ?? item.textContent) === name)!;
const settle = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));
async function open(preview?: typeof tasks) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<ReadyNudge preview={preview} />));
  await settle(20);
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", request);
  patchOk = true;
  request.mockClear();
  localStorage.clear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("janela das tarefas paradas", () => {
  it("mostra o cliente e os dias, e o play começa a tarefa uma vez só", async () => {
    await open();
    expect(text()).toContain("Clínica Vida · parada há 6 dias");
    expect(text()).toContain("Bicho Feliz · parada há 1 dia");
    const play = button("Dar o play: V23 · Dia de adoção");
    await act(async () => play.click());
    await act(async () => play.click());
    await settle(800);
    const saves = request.mock.calls.filter(([, init]) => init?.method === "PATCH");
    expect(saves).toHaveLength(1);
    expect(saves[0][0]).toBe("/api/tasks/t1");
    expect(JSON.parse(String(saves[0][1]?.body))).toEqual({ status: "em_criacao" });
    expect(text()).not.toContain("V23 · Dia de adoção");
    expect(text()).toContain("Essa tarefa já começou?");
  });

  it("mantém a tarefa e avisa quando não grava", async () => {
    patchOk = false;
    await open();
    await act(async () => button("Dar o play: V23 · Dia de adoção").click());
    await settle(800);
    expect(document.querySelector("[role=alert]")?.textContent).toContain("Não deu para começar");
    expect(text()).toContain("V23 · Dia de adoção");
  });

  it("lembrar depois adia todas", async () => {
    await open();
    await act(async () => button("Lembrar depois").click());
    expect(Object.keys(JSON.parse(localStorage.getItem("vz:ready-nudge-snooze")!))).toEqual(["t1", "t2"]);
  });

  it("na prévia não lê nem guarda nada", async () => {
    await open(tasks);
    await act(async () => button("Lembrar depois").click());
    expect(localStorage.length).toBe(0);
    expect(request).not.toHaveBeenCalled();
  });
});
