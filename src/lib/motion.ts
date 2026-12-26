"use client";
import { useEffect, useState, type RefObject } from "react";

/** Quem pediu menos movimento no aparelho não vê nada andar. */
export const moves = () =>
  typeof window !== "undefined" && typeof Element.prototype.animate === "function" && !document.hidden && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Segura o que acabou de fechar por um instante, para dar tempo de sair da tela. */
export function useLinger<T>(value: T | undefined, ms: number): [item: T | undefined, leaving: boolean] {
  const [last, setLast] = useState(value);
  if (value && value !== last) setLast(value);
  const leaving = !value && Boolean(last);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLast(undefined), moves() ? ms : 0);
    return () => window.clearTimeout(timer);
  }, [leaving, ms]);
  return value ? [value, false] : leaving && moves() ? [last, true] : [undefined, false];
}

// Todo gráfico do sistema. O desenho de cada um está em styles/os-motion.css.
const CHARTS =
  ".os-plot, .os-stacks, .os-hist, .os-dial, .os-meter, .os-score, .pl-progress, .st-bar, .fn-bars, .cm-bars, .sv-bars, .pc-bar, .pc-metrics, .pc-split, .project-task-chart, .crm-goal, .crm-steps, .crm-tiles, .crm-flow, .crm-plot";

/** Gráfico que ainda não apareceu na tela espera: ele só cresce quando a pessoa chega nele. */
export function useChartsOnSight(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const area = root.current;
    if (!area || !moves() || typeof IntersectionObserver === "undefined") return;
    const known = new WeakSet<Element>();
    const sight = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries)
        if (isIntersecting) {
          target.removeAttribute("data-wait");
          sight.unobserve(target);
        }
    }, { rootMargin: "0px 0px -8% 0px" });
    const find = () => {
      for (const chart of area.querySelectorAll(CHARTS)) {
        if (known.has(chart)) continue;
        known.add(chart);
        chart.setAttribute("data-wait", "");
        sight.observe(chart);
      }
    };
    find();
    const watch = new MutationObserver(find);
    watch.observe(area, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      sight.disconnect();
      area.querySelectorAll("[data-wait]").forEach((chart) => chart.removeAttribute("data-wait"));
    };
  }, [root]);
}

/** Muita janela some junto com a tela que a abriu. Uma cópia dela, sem função
 * nenhuma, fica mais um instante só para terminar a saída. */
export function leaveGhost(node: HTMLElement) {
  if (!moves() || node.hasAttribute("data-closed")) return;
  const ghost = node.cloneNode(true) as HTMLElement;
  const from = node.querySelectorAll<HTMLElement>("*");
  const to = ghost.querySelectorAll<HTMLElement>("*");
  const scrolled: [HTMLElement, number][] = node.scrollTop ? [[ghost, node.scrollTop]] : [];
  from.forEach((item, i) => {
    if (item.scrollTop) scrolled.push([to[i], item.scrollTop]);
    if (item instanceof HTMLInputElement && item.type !== "file") (to[i] as HTMLInputElement).value = item.value;
    if (item instanceof HTMLTextAreaElement) (to[i] as HTMLTextAreaElement).value = item.value;
    to[i].removeAttribute("id");
  });
  // No desenvolvimento o React desmonta e monta de novo na hora: aí não é saída.
  queueMicrotask(() => {
    if (node.isConnected) return;
    ghost.removeAttribute("id");
    ghost.removeAttribute("role");
    ghost.dataset.slot += "-ghost";
    ghost.inert = true;
    ghost.style.pointerEvents = "none";
    ghost.style.animation = "none";
    document.body.append(ghost);
    for (const [item, top] of scrolled) item.scrollTop = top;
    const box = ghost.dataset.slot === "dialog-content-ghost";
    ghost
      .animate(ghost.dataset.side ? { transform: ["none", "translateX(100%)"] } : box ? { opacity: [1, 0], transform: ["none", "translateY(14px) scale(0.97)"] } : { opacity: [1, 0] }, ghost.dataset.side ? { duration: 240, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" } : { duration: 170, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" })
      .finished.catch(() => undefined)
      .finally(() => ghost.remove());
  });
}
