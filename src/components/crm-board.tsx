"use client";
// O funil no mesmo quadro das tarefas: uma coluna por etapa, arrasta para mover.
import { Banknote, ChevronLeft, ChevronRight, Plus, Settings2, SquareCheck, ThumbsDown, Trophy } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import { useCrm } from "@/components/crm-context";
import { FilterBar, Found, isFiltered, pickDeals, type LeadFilter } from "@/components/crm-filters";
import { ChannelMini, WhatsappGlyph } from "@/components/crm-icons";
import { HeatDot, LeadPhoto, Owner, place, QuietLine, TagChips, worth } from "@/components/crm-parts";
import { attention, contactTitle, funnelStages, nextStep, openActivities, stalledDays, sum } from "@/lib/crm/figures";
import type { CrmDeal, CrmFunnel } from "@/lib/crm/types";

const ORDER = ["novo", "responder", "atrasado", "hoje", "parado", "sem-passo", null];
export function CrmBoard({ funnel, filter, setFilter, move, current }: { funnel: CrmFunnel; filter: LeadFilter; setFilter: (filter: LeadFilter) => void; move: (deal: CrmDeal, stageId: string) => void; current: string }) {
  const { data, today, win, lose, adjust, register, full } = useCrm();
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
        {full ? <button type="button" className="pc-select" onClick={adjust}><Settings2 size={15} /> Etapas</button> : null}
      </FilterBar>
      <Found filter={board} count={shown.length} clear={() => setFilter({ ...board, query: "", attention: false, channels: [], tagIds: [], owners: [] })} />
      <div className="crm-board">
        <div className="crm-rail" ref={rail} tabIndex={0} aria-label={funnel === "recorrencia" ? "Funil de recorrência" : "Funil de aquisição"} onDragOver={(event) => {
          if (!drag) return;
          const { left, right } = event.currentTarget.getBoundingClientRect();
          if (event.clientX > right - 55) event.currentTarget.scrollLeft += 18;
          if (event.clientX < left + 55) event.currentTarget.scrollLeft -= 18;
        }}>
          {stages.map((stage, index) => {
            const items = shown.filter((deal) => deal.stageId === stage.id);
            return (
              <section key={stage.id} className="crm-lane" aria-label={stage.name} data-drop={target === stage.id} data-aim={Boolean(drag && drag.stageId !== stage.id)}
                onDragOver={(event) => { if (drag && drag.stageId !== stage.id) { event.preventDefault(); setTarget(stage.id); } }}
                onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(""); }}
                onDrop={(event) => { event.preventDefault(); if (drag && drag.stageId !== stage.id) move(drag, stage.id); end(); }}>
                <header style={{ zIndex: stages.length - index + 1 }}>
                  <div className="crm-arrow" style={{ "--chance": stage.chance } as CSSProperties}><strong title={stage.name}>{stage.name}</strong><b>{items.length}</b></div>
                  <p>
                    <span title={worth(sum(items))}>{perMonth(sum(items)) || "Sem valor"}</span>
                    <em title={funnel === "recorrencia" ? "Chance de recompra nesta etapa" : "Chance de fechar nesta etapa"}>{stage.chance}%</em>
                    <button type="button" className="crm-icon" aria-label={`Novo em ${stage.name}`} title={funnel === "recorrencia" ? "Adicionar cliente aqui" : "Novo lead aqui"} onClick={() => register({ stageId: stage.id })}><Plus size={14} /></button>
                  </p>
                </header>
                {items.map((deal) => <Card key={deal.id} deal={deal} why={why(deal)} stalled={stalledDays(deal, stage, today)} current={current === deal.id} dragging={drag?.id === deal.id} start={() => setDrag(deal)} end={end} />)}
                {!items.length ? <small>{drag ? "Solte aqui" : isFiltered(board) ? "Nenhum com esse filtro" : funnel === "recorrencia" ? "Nenhum cliente" : "Nenhum lead"}</small> : null}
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

/** No quadro o espaço é curto: "R$ 1.990/mês". */
const perMonth = (total: { month: number; once: number }) => worth(total).replace(" por mês", "/mês").split(" + ").map((part) => part.replace(/ /g, "\u00a0")).join(" + ");

function Card({ deal, why, stalled, current, dragging, start, end }: { deal: CrmDeal; why: ReturnType<typeof attention>; stalled: number; current: boolean; dragging: boolean; start: () => void; end: () => void }) {
  const { data, today, peek, tasks, talkTo } = useCrm();
  const value = perMonth({ month: deal.monthCents, once: deal.onceCents });
  const unread = deal.chat?.unread ?? 0;
  const todo = openActivities(deal);
  const late = todo.filter((item) => item.dueOn < today).length;
  const todoText = todo.length ? `${todo.length} ${todo.length === 1 ? "tarefa pendente" : "tarefas pendentes"}${late ? `, ${late} ${late === 1 ? "atrasada" : "atrasadas"}` : ""}` : "Nenhuma tarefa pendente";
  return (
    <article className="crm-card" draggable data-moving={dragging} data-new={why === "novo"} data-current={current} data-chat={Boolean(deal.contact.phone)} onDragStart={(event) => { event.dataTransfer.setData("text/plain", deal.id); event.dataTransfer.effectAllowed = "move"; start(); }} onDragEnd={end}>
      <button type="button" className="crm-open" aria-current={current || undefined} onClick={() => peek(deal.id)}>
        {why === "atrasado" || why === "parado" ? <i className="crm-latebar" title={why === "parado" ? "Parado" : "Em atraso"} /> : null}
        <span className="crm-from"><LeadPhoto deal={deal} size={20} /><span>{(deal.contact.business ? deal.contact.name : "") || place(deal) || "Sem negócio"}</span><HeatDot deal={deal} /><Owner id={deal.ownerId} size={20} /></span>
        <strong>{contactTitle(deal.contact)}</strong>
        <span className="crm-price" data-empty={!value}>{value ? <Banknote size={13} aria-hidden /> : null}{value || "Sem valor"}</span>
        <QuietLine deal={deal} stalled={stalled} />
        {deal.tagIds.length ? <span className="crm-minis"><TagChips ids={deal.tagIds} tags={data.tags} max={1} /></span> : null}
        <span className="crm-foot"><ChannelMini id={deal.channel} /></span>
      </button>
      <span className="crm-spots">
        <button type="button" className="crm-spot" aria-label={`${todoText} de ${deal.contact.name}`} title={todoText} data-tasks={late ? "atrasada" : todo.length ? "pendente" : "em-dia"} onClick={() => tasks(deal.id)}><SquareCheck size={15} aria-hidden />{todo.length ? <b>{todo.length}</b> : null}</button>
        {deal.contact.phone ? <button type="button" className="crm-spot" aria-label={`Conversar com ${deal.contact.name}`} title="Conversar" data-unread={unread > 0 || why === "responder"} onClick={() => talkTo(deal)}><WhatsappGlyph size={15} />{unread ? <b>{unread}</b> : null}</button> : null}
      </span>
    </article>
  );
}
