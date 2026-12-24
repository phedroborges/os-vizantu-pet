import { useLayoutEffect, useRef, type RefObject } from "react";

const MOVE = { duration: 340, easing: "cubic-bezier(0.65, 0, 0.2, 1)" };

/** Faz os itens de uma lista trocarem de lugar à vista de quem clicou.
 *
 * Marque cada item com `data-move="<id>"` e chame a função devolvida logo antes
 * de mudar a ordem, com o id do item que a pessoa moveu. As posições são lidas
 * por id, e não pelo elemento, porque um item que muda de bloco é remontado.
 * Um clique no meio do movimento parte de onde o item está na tela. */
export function useSwap(root: RefObject<HTMLElement | null>) {
  const before = useRef<{ tops: Map<string, number>; lead?: string; focus?: string | null } | null>(null);

  useLayoutEffect(() => {
    const last = before.current;
    if (!last || !root.current) return;
    before.current = null;
    const items = [...root.current.querySelectorAll<HTMLElement>("[data-move]")];
    for (const item of items) {
      item.getAnimations?.().forEach((animation) => animation.cancel());
      delete item.dataset.lead;
    }
    const lead = items.find((item) => item.dataset.move === last.lead);
    // Mover o elemento na página tira o foco do botão, e o teclado se perderia.
    if (lead && last.focus && !lead.contains(document.activeElement)) {
      const buttons = [...lead.querySelectorAll<HTMLButtonElement>("[data-step]")].filter((button) => !button.disabled);
      (buttons.find((button) => button.dataset.step === last.focus) || buttons[0])?.focus({ preventScroll: true });
    }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return lead?.scrollIntoView?.({ block: "nearest" });
    const shifts = items.map((item) => (last.tops.get(item.dataset.move!) ?? NaN) - item.getBoundingClientRect().top);
    lead?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    items.forEach((item, i) => {
      if (!shifts[i] || !item.animate) return;
      const animation = item.animate([{ transform: `translateY(${shifts[i]}px)` }, { transform: "none" }], MOVE);
      if (item !== lead) return;
      item.dataset.lead = "true";
      animation.onfinish = () => delete item.dataset.lead;
    });
  });

  return (lead?: string) => {
    const items = [...(root.current?.querySelectorAll<HTMLElement>("[data-move]") || [])];
    before.current = {
      lead,
      focus: document.activeElement?.closest<HTMLElement>("[data-step]")?.dataset.step,
      tops: new Map(items.map((item) => [item.dataset.move!, item.getBoundingClientRect().top])),
    };
  };
}
