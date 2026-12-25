"use client";
// As conversas em janelinhas, no canto de baixo: responde sem sair do funil.
import { ChevronUp, Maximize2, Minus, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCrm } from "@/components/crm-context";
import { LeadPhoto } from "@/components/crm-parts";
import { LeadChat } from "@/components/crm-talk";
import { contactTitle } from "@/lib/crm/figures";
import type { CrmDeal } from "@/lib/crm/types";
import { moves } from "@/lib/motion";

export type Dock = { id: string; folded: boolean };
export const MAX_DOCKS = 2;
export const NO_DOCKS: Dock[] = [];
/** Abre a janelinha do lead. Passou do limite, a mais antiga dá lugar. */
export const withDock = (docks: Dock[], id: string): Dock[] =>
  docks.some((dock) => dock.id === id) ? docks.map((dock) => (dock.id === id ? { id, folded: false } : dock)) : [...docks, { id, folded: false }].slice(-MAX_DOCKS);

export function ChatDocks({ docks, change, beside, show }: { docks: Dock[]; change: (docks: Dock[]) => void; beside: boolean; show: (dealId: string) => void }) {
  const { data } = useCrm();
  // A conversa fechada continua aqui até terminar de descer.
  const [shown, setShown] = useState<(Dock & { leaving?: boolean })[]>(docks);
  const [last, setLast] = useState(docks);
  if (last !== docks) {
    setLast(docks);
    const kept = shown.flatMap((dock) => docks.find((item) => item.id === dock.id) ?? (moves() ? [{ ...dock, leaving: true }] : []));
    setShown([...kept, ...docks.filter((dock) => !shown.some((item) => item.id === dock.id))]);
  }
  const box = useRef<HTMLDivElement>(null);
  const places = useRef<Map<Element, number> | null>(null);
  useEffect(() => {
    if (!shown.some((dock) => dock.leaving)) return;
    const timer = window.setTimeout(() => {
      places.current = new Map([...(box.current?.children ?? [])].map((item) => [item, item.getBoundingClientRect().left]));
      setShown((now) => now.filter((dock) => !dock.leaving));
    }, 210);
    return () => window.clearTimeout(timer);
  }, [shown]);
  // Quem ficou desliza até o lugar vago.
  useLayoutEffect(() => {
    const before = places.current;
    places.current = null;
    before?.forEach((left, item) => {
      const gap = item.isConnected ? left - item.getBoundingClientRect().left : 0;
      if (gap) item.animate([{ transform: `translateX(${gap}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
    });
  }, [shown]);
  if (!shown.length) return null;
  return (
    <div className="crm-docks" data-beside={beside} ref={box}>
      {shown.map((dock) => {
        const deal = data.deals.find((item) => item.id === dock.id);
        return deal?.chat ? <ChatDock key={dock.id} deal={deal} folded={dock.folded} leaving={dock.leaving} show={() => show(deal.id)} close={() => change(docks.filter((item) => item !== dock))} fold={(folded) => change(docks.map((item) => (item === dock ? { ...item, folded } : item)))} /> : null;
      })}
    </div>
  );
}

// No celular a conversa ocupa a tela toda: ver a ficha minimiza a conversa.
function ChatDock({ deal, folded, leaving, show, close, fold }: { deal: CrmDeal; folded: boolean; leaving?: boolean; show: () => void; close: () => void; fold: (folded: boolean) => void }) {
  const { talk } = useCrm();
  const name = contactTitle(deal.contact);
  const unread = deal.chat?.unread ?? 0;
  const who = <><LeadPhoto deal={deal} size={30} /><span><strong>{name}</strong>{deal.contact.business && deal.contact.name ? <small>{deal.contact.name}</small> : null}</span></>;
  const shut = <button type="button" className="crm-icon" aria-label={`Fechar conversa com ${name}`} title="Fechar" onClick={close}><X size={17} /></button>;
  return (
    <section className="crm-dock" data-folded={folded} data-leaving={leaving} inert={leaving} aria-label={`Conversa com ${name}`} onKeyDown={(event) => { if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) { event.preventDefault(); close(); } }}>
      {folded ? (
        <header className="crm-chathead">
          <button type="button" className="crm-chatwho" aria-label={`Abrir conversa com ${name}`} onClick={() => fold(false)}>{who}{unread ? <b>{unread}<span className="sr-only"> não lidas</span></b> : null}<ChevronUp size={16} /></button>
          <span>{shut}</span>
        </header>
      ) : (
        <LeadChat deal={deal} chatId={deal.chat!.id} opened={() => undefined} small
          head={<button type="button" className="crm-chatwho" title="Ver ficha do lead" onClick={() => { show(); if (window.matchMedia("(max-width: 860px)").matches) fold(true); }}>{who}</button>}
          tail={<><button type="button" className="crm-icon" aria-label="Minimizar" title="Minimizar" onClick={() => fold(true)}><Minus size={17} /></button><button type="button" className="crm-icon" aria-label="Abrir em Conversas" title="Abrir em Conversas" onClick={() => talk(deal.chat!.id)}><Maximize2 size={15} /></button>{shut}</>} />
      )}
    </section>
  );
}
