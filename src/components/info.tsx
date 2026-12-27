"use client";

// O "i" ao lado de um número: diz o que ele é e mostra a conta com os valores usados.

import { Info as Icon } from "lucide-react";
import { useState } from "react";

const WIDE = 270;
const EDGE = 14;

/** `sum`: a conta com os números do período. */
export type How = { text: string; sum?: string };

export function Info({ label, how }: { label: string; how?: How }) {
  /** Quanto o balão anda para não sair da tela. Ausente: fechado. */
  const [shift, setShift] = useState<number>();
  if (!how) return null;
  const close = () => setShift(undefined);
  const open = (button: HTMLElement) => {
    const { left } = button.getBoundingClientRect();
    setShift(Math.max(EDGE - left, Math.min(0, document.documentElement.clientWidth - EDGE - WIDE - left)));
  };
  return (
    <span className="os-info" onPointerLeave={close}>
      <button
        type="button"
        aria-label={`Como é a conta de ${label}`}
        aria-expanded={shift !== undefined}
        onPointerEnter={(event) => event.pointerType === "mouse" && open(event.currentTarget)}
        onClick={(event) => open(event.currentTarget)}
        onBlur={close}
        onKeyDown={(event) => event.key === "Escape" && close()}
      >
        <Icon size={15} />
      </button>
      {shift !== undefined && (
        <span role="status" style={{ left: shift, width: WIDE }}>
          {how.text}
          {how.sum && <b>{how.sum}</b>}
        </span>
      )}
    </span>
  );
}
