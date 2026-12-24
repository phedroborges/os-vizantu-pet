import { useEffect, useRef } from "react";

/** No celular a linha de abas rola: a aba aberta fica sempre à vista. */
export function useCurrentTab<T extends HTMLElement = HTMLElement>(tab: string) {
  const tabs = useRef<T>(null);
  useEffect(() => {
    const bar = tabs.current;
    const current = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (bar && current && bar.scrollWidth > bar.clientWidth) {
      bar.scrollLeft +=
        current.getBoundingClientRect().left -
        bar.getBoundingClientRect().left -
        (bar.clientWidth - current.offsetWidth) / 2;
    }
  }, [tab]);
  return tabs;
}
