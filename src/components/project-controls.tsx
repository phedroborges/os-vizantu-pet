"use client";
import { useRef, useLayoutEffect, type ComponentProps } from "react";
import { CircleCheck } from "lucide-react";
export function CompletionMark({ done, filled = false }: { done: boolean; filled?: boolean }) {
  return (
    <CircleCheck
      aria-hidden="true"
      size={filled ? 21 : 16}
      className="pc-completion"
      data-done={done}
      data-filled={done && filled}
    />
  );
}
export function InlineNotes(props: ComponentProps<"textarea">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "0px";
      el.style.height = el.scrollHeight + "px";
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        fit();
      }
    });
    observer.observe(el);
    let mounted = true;
    document.fonts?.ready.then(() => {
      if (mounted) fit();
    });
    return () => {
      mounted = false;
      observer.disconnect();
    };
  }, [props.value, props.disabled]);
  return <textarea {...props} className="mg-writing" ref={ref} rows={1} />;
}
