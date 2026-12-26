"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { moves } from "@/lib/motion";

const NUMBER = /\d[\d.]*(?:,\d+)?/g;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const read = (text: string) => (text.match(NUMBER) ?? []).map((part) => Number(part.replaceAll(".", "").replace(",", ".")));
const write = (text: string, values: number[]) => {
  let i = 0;
  return text.replace(NUMBER, (part) => {
    const digits = part.split(",")[1]?.length ?? 0;
    return values[i++].toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: part.includes(".") || part.length > 3 });
  });
};

/** Número de destaque que sobe até o valor: "12", "82%", "R$ 6.910", "2 dias 4 h".
 * Quando o valor muda, ele anda do antigo para o novo. */
export function Tally({ children }: { children: string | number }) {
  const text = String(children);
  const box = useRef<HTMLDataElement>(null);
  const shown = useRef<number[]>([]);
  useBeforePaint(() => {
    const node = box.current;
    const label = node?.firstChild;
    if (!node || !label) return;
    const goal = read(text);
    const start = goal.map((_, i) => (shown.current.length === goal.length ? shown.current[i] : 0));
    node.removeAttribute("data-soon");
    if (!moves() || typeof IntersectionObserver === "undefined" || goal.every((value, i) => value === start[i])) {
      shown.current = goal;
      // Sem número ("–") nada anda, mas o texto de antes ainda está escrito.
      label.nodeValue = text;
      return;
    }
    const time = shown.current.length ? 550 : 1000;
    let frame = 0;
    let began = 0;
    label.nodeValue = write(text, start);
    const step = (now: number) => {
      began ||= now;
      const part = Math.min(1, (now - began) / time);
      const eased = 1 - (1 - part) ** 4;
      shown.current = goal.map((value, i) => start[i] + (value - start[i]) * eased);
      label.nodeValue = part < 1 ? write(text, shown.current) : text;
      if (part < 1) frame = requestAnimationFrame(step);
      else shown.current = goal;
    };
    const sight = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      sight.disconnect();
      frame = requestAnimationFrame(step);
    });
    sight.observe(node);
    return () => {
      sight.disconnect();
      cancelAnimationFrame(frame);
      label.nodeValue = text;
    };
  }, [text]);
  return <data ref={box} value={text} data-soon="">{text}</data>;
}
