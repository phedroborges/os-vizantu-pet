"use client";
// O funil no mesmo quadro das tarefas: uma coluna por etapa, arrasta para mover.
import { ArrowRightLeft, ChevronLeft, ChevronRight, Plus, Settings2, ThumbsDown, Trophy } from "lucide-react";
import { useRef, useState } from "react";
import { useCrm } from "@/components/crm-context";
import { FilterBar, Found, isFiltered, pickDeals, type LeadFilter } from "@/components/crm-filters";
import { ChannelTag, StagePill, WhatsappGlyph } from "@/components/crm-icons";
import { ago, dealWorth, HeatDot, LeadPhoto, Owner, place, StageChoice, StepLine, TagChips, worth } from "@/components/crm-parts";
import { attention, contactTitle, funnelStages, nextStep, sum } from "@/lib/crm/figures";
import type { CrmDeal, CrmFunnel } from "@/lib/crm/types";

const ORDER = ["novo", "responder", "atrasado", "hoje", "parado", "sem-passo", null];
export function CrmBoard({ funnel, filter, setFilter, move, current }: { funnel: CrmFunnel; filter: LeadFilter; setFilter: (filter: LeadFilter) => void; move: (deal: CrmDeal, stageId: string) => void; current: string }) {
  const { data, today, win, lose, adjust, register } = useCrm();
  const [drag, setDrag] = useState<CrmDeal | null>(null);
  const [target, setTarget] = useState("");
  const rail = useRef<HTMLDivElement>(null);
  const stages = funnelStages(data.stages, funnel);
  const stageOf = new Map(stages.map((stage) => [stage.id, stage]));
  const why = (deal: CrmDeal) => attention(deal, stageOf.get(deal.stageId), today);
  // O quadro é sempre do que está em aberto no funil escolhido.
  const board = { ...filter, status: "aberto" as const, funnel, stageIds: [] };
  const shown = pickDeals(data, board, today).sort((a, b) => ORDER.indexOf(why(a)) - ORDER.indexOf(why(b)) || (nextStep(a)?.dueOn ?? "9").localeCompare(nextStep(b)?.dueOn ?? "9") || b.createdAt.localeCompare(a.createdAt));
  const scroll = (way: number) => rail.current?.scrollBy({ left: way * 290, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const end = () => { setDrag(null); setTarget(""); };

  return (
    <section className="pl-surface crm-work">
      <FilterBar filter={filter} setFilter={setFilter}>
        <button type="button" className="crm-icon crm-scroll" aria-label="Etapa anterior" onClick={() => scroll(-1)}><ChevronLeft size={17} /></button>
        <button type="button" className="crm-icon crm-scroll" aria-label="Próxima etapa" onClick={() => scroll(1)}><ChevronRight size={17} /></button>
        <button type="button" className="pc-select" onClick={adjust}><Settings2 size={15} /> Etapas</button>
      </FilterBar>
      <Found filter={board} count={shown.length} clear={() => setFilter({ ...board, query: "", attention: false, channels: [], tagIds: [], owners: [] })} />
      <div className="crm-board">
        <div className="board-rail" ref={rail} tabIndex={0} aria-label={funnel === "recorrencia" ? "Funil de recorrência" : "Funil de aquisição"} onDragOver={(event) => {
          if (!drag) return;
          const { left, right } = event.currentTarget.getBoundingClientRect();
          if (event.clientX > right - 55) event.currentTarget.scrollLeft += 18;
          if (event.clientX < left + 55) event.currentTarget.scrollLeft -= 18;
        }}>
          {stages.map((stage) => {
            const items = shown.filter((deal) => deal.stageId === stage.id);
            return (
              <section key={stage.id} className="task-lane" data-look={stage.color} aria-label={stage.name} data-drop={target === stage.id}
                onDragOver={(event) => { if (drag && drag.stageId !== stage.id) { event.preventDefault(); setTarget(stage.id); } }}
                onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(""); }}
                onDrop={(event) => { event.preventDefault(); if (drag && drag.stageId !== stage.id) move(drag, stage.id); end(); }}>
                <header>
                  <div><StagePill stage={stage} /><b>{items.length}</b><button type="button" className="crm-icon" aria-label={`Novo em ${stage.name}`} title={funnel === "recorrencia" ? "Adicionar cliente aqui" : "Novo lead aqui"} onClick={() => register({ stageId: stage.id })}><Plus size={15} /></button></div>
                  <small>{worth(sum(items)) || "Sem valor ainda"}<span title={funnel === "recorrencia" ? "Chance de recompra nesta etapa" : "Chance de fechar nesta etapa"}>{stage.chance}%</span></small>
                </header>
                {!items.length ? <small>{isFiltered(board) ? "Nenhum com esse filtro" : funnel === "recorrencia" ? "Arraste um cliente para cá" : "Arraste um lead para cá"}</small> : null}
                {items.map((deal) => <Card key={deal.id} deal={deal} why={why(deal)} move={move} current={current === deal.id} dragging={drag?.id === deal.id} start={() => setDrag(deal)} end={end} />)}
              </section>
            );
          })}
        </div>
        {drag ? (
          <div className="crm-drop">
            {(funnel === "recorrencia"
              ? [["ganho", "Nova venda → Pós-venda", Trophy, win], ["perdido", "Perdeu cliente → Reativação", ThumbsDown, lose]] as const
              : [["ganho", "Vendeu → Recorrência", Trophy, win], ["perdido", "Não fechou", ThumbsDown, lose]] as const
            ).map(([id, label, Icon, run]) => (
              <div key={id} data-kind={id} data-drop={target === id} onDragOver={(event) => { event.preventDefault(); setTarget(id); }} onDragLeave={() => setTarget("")} onDrop={(event) => { event.preventDefault(); const deal = drag; end(); run(deal); }}><Icon size={18} /> {label}</div>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Card({ deal, why, move, current, dragging, start, end }: { deal: CrmDeal; why: ReturnType<typeof attention>; move: (deal: CrmDeal, stageId: string) => void; current: boolean; dragging: boolean; start: () => void; end: () => void }) {
  const { data, today, peek, talkTo } = useCrm();
  const value = dealWorth(deal);
  return (
    <article className="board-item crm-card" draggable data-moving={dragging} data-new={why === "novo"} data-current={current} onDragStart={(event) => { event.dataTransfer.setData("text/plain", deal.id); event.dataTransfer.effectAllowed = "move"; start(); }} onDragEnd={end}>
      <button type="button" className="board-open" aria-current={current || undefined} onClick={() => peek(deal.id)}>
        <span className="board-client"><ChannelTag id={deal.channel} /></span>
        <span className="crm-who"><LeadPhoto deal={deal} size={36} /><span><strong>{contactTitle(deal.contact)}</strong><small>{[deal.contact.business ? deal.contact.name : "", place(deal)].filter(Boolean).join(" · ")}</small></span></span>
        <span className="crm-value"><b data-empty={!value}>{value || "Sem valor"}</b><time title="Quando chegou">{ago(deal.createdAt)}</time>{deal.service ? <small>{deal.service}</small> : null}</span>
        {deal.tagIds.length ? <span className="crm-tags"><TagChips ids={deal.tagIds} tags={data.tags} max={3} /></span> : null}
        <span className="board-info"><StepLine deal={deal} why={why} today={today} /><HeatDot deal={deal} /><Owner id={deal.ownerId} /></span>
      </button>
      <span className="crm-cardacts">
        {deal.contact.phone ? <button type="button" className="crm-icon" aria-label={`Conversar com ${deal.contact.name}`} title="Conversar" data-unread={Boolean(deal.chat?.unread)} onClick={() => talkTo(deal)}><WhatsappGlyph size={15} />{deal.chat?.unread ? <b>{deal.chat.unread}</b> : null}</button> : null}
        <StageChoice funnel={deal.funnel} value={deal.stageId} choose={(stageId) => move(deal, stageId)} buttonClass="crm-icon"><ArrowRightLeft size={14} /><span className="sr-only">Mover {deal.contact.name}</span></StageChoice>
      </span>
    </article>
  );
}
