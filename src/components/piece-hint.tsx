"use client";

// O "i" que explica o tipo de peça. Abre ao passar o mouse e ao tocar, e fica
// por cima do menu em que está.

import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { TagGlyph } from "@/components/tag-icon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NO_PIECE_HINT, PIECE_TYPES, pieceHint } from "@/lib/piece-types";

export function Hint({ about, children }: { about: string; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={120}
        closeDelay={120}
        className="piece-hint"
        aria-label={`O que é ${about}`}
        onClick={(event) => event.stopPropagation()}
      >
        <Info size={15} aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="choice-popup piece-hint-card">
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** O que é um tipo só. */
export function PieceHint({ label }: { label: string }) {
  const hint = pieceHint(label);
  return hint ? (
    <Hint about={label}>
      <strong>{label}</strong>
      <p>{hint}</p>
    </Hint>
  ) : null;
}

/** A lista toda, ao lado do nome do campo. */
export function PieceTypesHint() {
  return (
    <Hint about="cada tipo de peça">
      <strong>Tipo de peça é o que ela é</strong>
      <p>Escolha um só. Onde ela vai é o Canal. Se for anúncio, marque o canal Meta.</p>
      <ul>
        {PIECE_TYPES.map(({ label, hint }) => (
          <li key={label}>
            <TagGlyph kind="formato" label={label} size={16} />
            <span>
              <b>{label}</b>
              {hint}
            </span>
          </li>
        ))}
      </ul>
      <p>{NO_PIECE_HINT}</p>
    </Hint>
  );
}
