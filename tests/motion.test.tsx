// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Tally } from "../src/components/tally";

let box: HTMLDivElement;
let root: Root;
let frames: FrameRequestCallback[];
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  frames = [];
  Element.prototype.animate = vi.fn() as never;
  window.matchMedia = (() => ({ matches: false })) as never;
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  vi.stubGlobal("IntersectionObserver", class { constructor(private seen: (list: unknown[]) => void) {} observe() { this.seen([{ isIntersecting: true }]); } disconnect() {} });
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => { await act(async () => root.unmount()); box.remove(); vi.unstubAllGlobals(); delete (Element.prototype as { animate?: unknown }).animate; });
const show = (text: string | number) => act(async () => root.render(<Tally>{text}</Tally>));
const at = (time: number) => { const run = frames.splice(0); run.forEach((frame) => frame(time)); return box.textContent; };

it("o número sobe do zero, no formato certo, e para no valor exato", async () => {
  await show("R$ 6.910");
  expect(box.textContent).toBe("R$ 0");
  at(1);
  expect(at(150)).toMatch(/^R\$ \d\.\d{3}$/);
  expect(at(5000)).toBe("R$ 6.910");
  expect(frames).toHaveLength(0);
});
it("quando o valor muda, anda do antigo para o novo", async () => {
  await show("82%"); at(1); at(5000);
  await show("90%");
  expect(box.textContent).toBe("82%");
  at(1);
  expect(at(5000)).toBe("90%");
});
it("texto sem número e zero ficam parados", async () => {
  await show("—");
  expect(box.textContent).toBe("—");
  await show(0);
  expect(box.textContent).toBe("0");
  expect(frames).toHaveLength(0);
});
it("quem pediu menos movimento vê o valor direto", async () => {
  window.matchMedia = (() => ({ matches: true })) as never;
  await show("147");
  expect(box.textContent).toBe("147");
});
it("todo gráfico que cresce também sabe esperar aparecer na tela", () => {
  const css = readFileSync("src/styles/os-motion.css", "utf8");
  const list = readFileSync("src/lib/motion.ts", "utf8").match(/const CHARTS =\s*"([^"]+)"/)![1].split(", ");
  const drawn = [...css.matchAll(/\.os-shell :is\(([^{]+)\) \{\s*transform-origin/g)].flatMap((m) => m[1].split(", ")).map((part) => part.trim().split(/[ >]/)[0]);
  expect(drawn.length).toBeGreaterThan(10);
  expect(drawn.filter((name) => !list.includes(name))).toEqual([]);
});
