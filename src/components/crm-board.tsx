"use client";
import { ChevronLeft, ChevronRight, Columns3, Download, List, Search, Settings2, ThumbsDown, Trophy, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { leadText, ManyChoice, StepLine, TagChips, dealWorth, worth, ago } from "@/components/crm-parts";
import { foldText } from "@/components/task-options";
import { shortDate } from "@/lib/contract-summary";
import { isoDateInSaoPaulo, todayIso } from "@/lib/dates";
import { attention, contactTitle, nextStep, sum, toCsv } from "@/lib/crm/figures";
import { channelInfo } from "@/lib/crm/origin";
import { showPhone } from "@/lib/crm/phone";
import type { CrmData, CrmDeal, DealStatus } from "@/lib/crm/types";

export type BoardFilter = { status: DealStatus; attention: boolean };
const STATUS: { id: DealStatus; label: string }[] = [{ id: "aberto", label: "Em aberto" }, { id: "ganho", label: "Ganhos" }, { id: "perdido", label: "Perdidos" }];

function exportCsv(deals: CrmDeal[], data: CrmData) {
  const rows = deals.map((deal) => {
    const { contact, origin } = deal;
    return [contact.name, contact.business, showPhone(contact.phone), contact.email, contact.instagram, contact.businessTypes.join(", "), contact.city, contact.uf, contact.team, contact.revenue, contact.pains.join(", "),
      data.stages.find((stage) => stage.id === deal.stageId)?.name, STATUS.find((item) => item.id === deal.status)?.label, deal.service, (deal.monthCents / 100).toFixed(2).replace(".", ","), (deal.onceCents / 100).toFixed(2).replace(".", ","), deal.lostReason,
      channelInfo(deal.channel).label, origin.utm_source, origin.utm_medium, origin.utm_campaign, origin.utm_term, origin.utm_content, data.tags.filter((tag) => deal.tagIds.includes(tag.id)).map((tag) => tag.name).join(", "),
      shortDate(isoDateInSaoPaulo(Date.parse(deal.createdAt))), deal.closedAt ? shortDate(isoDateInSaoPaulo(Date.parse(deal.closedAt))) : ""].map((value) => value ?? "");
  });
  const head = ["Nome", "Negócio", "WhatsApp", "E-mail", "Instagram", "Tipo", "Cidade", "UF", "Equipe", "Faturamento", "Problemas", "Etapa", "Situação", "Serviço", "Valor por mês", "Valor avulso", "Motivo da perda", "Origem", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "Etiquetas", "Chegou em", "Fechou em"];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([toCsv([head, ...rows])], { type: "text/csv;charset=utf-8" }));
  link.download = `leads-${todayIso()}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

export function CrmBoard({ data, filter, setFilter, open, move, win, lose, adjust }: {
  data: CrmData; filter: BoardFilter; setFilter: (filter: BoardFilter) => void; open: (id: string) => void;
  move: (deal: CrmDeal, stageId: string) => void; win: (deal: CrmDeal) => void; lose: (deal: CrmDeal) => void; adjust: () => void;
}) {
  const today = todayIso();
  const [query, setQuery] = useState("");
  const [channels, setChannels] = useState<string[]>([]);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [asList, setAsList] = useState(false);
  const [drag, setDrag] = useState<CrmDeal | null>(null);
  const [target, setTarget] = useState("");
  const rail = useRef<HTMLDivElement>(null);
  const stageOf = useMemo(() => new Map(data.stages.map((stage) => [stage.id, stage])), [data.stages]);
  const why = (deal: CrmDeal) => attention(deal, stageOf.get(deal.stageId), today);

  const inStatus = data.deals.filter((deal) => deal.status === filter.status);
  const shown = inStatus
    .filter((deal) => (!filter.attention || why(deal)) && (!channels.length || channels.includes(deal.channel)) && (!tagIds.length || tagIds.some((id) => deal.tagIds.includes(id))) && leadText(deal).includes(foldText(query)))
    .sort((a, b) => (filter.status === "aberto" ? rank(a) - rank(b) || (nextStep(a)?.dueOn ?? "9").localeCompare(nextStep(b)?.dueOn ?? "9") || b.createdAt.localeCompare(a.createdAt) : (b.closedAt ?? "").localeCompare(a.closedAt ?? "")));
  function rank(deal: CrmDeal) { return ["novo", "atrasado", "hoje", "parado", "sem-passo", null].indexOf(why(deal)); }
  const filtered = Boolean(query || channels.length || tagIds.length || filter.attention);
  const clear = () => { setQuery(""); setChannels([]); setTagIds([]); setFilter({ ...filter, attention: false }); };
  const board = filter.status === "aberto" && !asList;
  const used = [...new Set(data.deals.map((deal) => deal.channel))];
  const scroll = (way: number) => rail.current?.scrollBy({ left: way * 290, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

  return (
    <section className="pl-surface crm-work">
      <div className="crm-tools">
        <label className="pl-search">
          <Search size={16} />
          <input type="search" aria-label="Buscar lead" placeholder="Buscar nome, negócio, número…" value={query} onChange={(event) => setQuery(event.target.value)} />
          {query ? <button type="button" aria-label="Limpar busca" onClick={() => setQuery("")}><X size={14} /></button> : null}
        </label>
        <div className="os-segment" role="group" aria-label="Situação">
          {STATUS.map((item) => <button type="button" key={item.id} aria-pressed={filter.status === item.id} onClick={() => setFilter({ status: item.id, attention: false })}>{item.label}</button>)}
        </div>
        <ManyChoice title="Origem" all="Todas as origens" value={channels} change={setChannels} options={used.map((id) => ({ id, label: channelInfo(id).label }))} />
        <ManyChoice title="Etiquetas" all="Todas as etiquetas" value={tagIds} change={setTagIds} options={data.tags.map((tag) => ({ id: tag.id, label: tag.name }))} />
        <span className="crm-toolend">
          {filter.status === "aberto" ? (
            <span className="os-segment" role="group" aria-label="Modo de ver">
              <button type="button" aria-label="Quadro" title="Quadro" aria-pressed={!asList} onClick={() => setAsList(false)}><Columns3 size={16} /></button>
              <button type="button" aria-label="Lista" title="Lista" aria-pressed={asList} onClick={() => setAsList(true)}><List size={16} /></button>
            </span>
          ) : null}
          <button type="button" className="crm-icon" aria-label="Baixar planilha" title="Baixar planilha" disabled={!shown.length} onClick={() => exportCsv(shown, data)}><Download size={17} /></button>
          <button type="button" className="crm-icon" aria-label="Ajustar funil" title="Ajustar funil" onClick={adjust}><Settings2 size={17} /></button>
        </span>
      </div>
      {filtered ? <p className="crm-found">{shown.length === 1 ? "1 lead" : `${shown.length} leads`}{filter.attention ? " precisando de você" : " com esse filtro"} <button type="button" className="pl-text" onClick={clear}>Limpar</button></p> : null}

      {board ? (
        <div className="crm-board">
          <button type="button" className="crm-scroll" aria-label="Etapa anterior" onClick={() => scroll(-1)}><ChevronLeft size={17} /></button>
          <button type="button" className="crm-scroll" aria-label="Próxima etapa" onClick={() => scroll(1)}><ChevronRight size={17} /></button>
          <div className="board-rail" ref={rail} tabIndex={0} aria-label="Funil de vendas" onDragOver={(event) => {
            if (!drag) return;
            const { left, right } = event.currentTarget.getBoundingClientRect();
            if (event.clientX > right - 55) event.currentTarget.scrollLeft += 18;
            if (event.clientX < left + 55) event.currentTarget.scrollLeft -= 18;
          }}>
            {data.stages.map((stage) => {
              const items = shown.filter((deal) => deal.stageId === stage.id);
              return (
                <section key={stage.id} className="task-lane" aria-label={stage.name} data-drop={target === stage.id}
                  onDragOver={(event) => { if (drag && drag.stageId !== stage.id) { event.preventDefault(); setTarget(stage.id); } }}
                  onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(""); }}
                  onDrop={(event) => { event.preventDefault(); if (drag && drag.stageId !== stage.id) move(drag, stage.id); setDrag(null); setTarget(""); }}>
                  <header><div><strong>{stage.name}</strong><b>{items.length}</b></div><small>{worth(sum(items)) || "Sem valor ainda"}</small></header>
                  {!items.length ? <small>Nenhum lead aqui</small> : null}
                  {items.map((deal) => <Card key={deal.id} deal={deal} data={data} open={open} today={today} dragging={drag?.id === deal.id} start={() => setDrag(deal)} end={() => { setDrag(null); setTarget(""); }} />)}
                </section>
              );
            })}
          </div>
          {drag ? (
            <div className="crm-drop">
              {([["ganho", "Vendeu", Trophy, win], ["perdido", "Não fechou", ThumbsDown, lose]] as const).map(([id, label, Icon, run]) => (
                <div key={id} data-kind={id} data-drop={target === id} onDragOver={(event) => { event.preventDefault(); setTarget(id); }} onDragLeave={() => setTarget("")} onDrop={(event) => { event.preventDefault(); const deal = drag; setDrag(null); setTarget(""); run(deal); }}><Icon size={18} /> {label}</div>
              ))}
            </div>
          ) : null}
        </div>
      ) : shown.length ? (
        <>
          <div className="pl-grid pl-head crm-grid"><span>Lead</span><span>{filter.status === "aberto" ? "Etapa" : filter.status === "ganho" ? "Vendido em" : "Motivo"}</span><span>Valor</span><span>Origem</span></div>
          {shown.map((deal) => (
            <button type="button" className="pl-grid pl-entry crm-grid" key={deal.id} onClick={() => open(deal.id)}>
              <span className="pl-person"><Avatar name={contactTitle(deal.contact)} size={40} /><span><strong>{contactTitle(deal.contact)}</strong><small>{[deal.contact.business ? deal.contact.name : "", place(deal)].filter(Boolean).join(" · ") || showPhone(deal.contact.phone)}</small></span></span>
              <span className="cm-cell">{filter.status === "aberto" ? <><strong>{stageOf.get(deal.stageId)?.name}</strong><StepLine deal={deal} why={why(deal)} today={today} /></> : filter.status === "ganho" ? <><strong>{shortDate(isoDateInSaoPaulo(Date.parse(deal.closedAt!)))}</strong><small>{deal.projectId ? "Projeto criado" : "Falta criar o projeto"}</small></> : <><strong>{deal.lostReason}</strong><small>{ago(deal.closedAt ?? deal.touchedAt)}</small></>}</span>
              <span className="cm-cell">{dealWorth(deal) ? <><strong>{dealWorth(deal)}</strong><small>{deal.service}</small></> : <small>Sem valor ainda</small>}</span>
              <span className="cm-cell"><strong>{channelInfo(deal.channel).short}</strong><small>{deal.origin.utm_campaign ?? (deal.paid ? deal.origin.utm_content : null)}</small></span>
            </button>
          ))}
        </>
      ) : (
        <div className="pl-empty">{filtered ? <>Nenhum lead com esse filtro.<button type="button" className="pl-text" onClick={clear}>Ver todos</button></> : filter.status === "ganho" ? "As vendas aparecem aqui assim que você marcar a primeira." : filter.status === "perdido" ? "Nenhum lead perdido." : "Nenhum lead em aberto."}</div>
      )}
    </section>
  );
}

const place = (deal: CrmDeal) => [deal.contact.city, deal.contact.uf].filter(Boolean).join("/");

function Card({ deal, data, open, today, dragging, start, end }: { deal: CrmDeal; data: CrmData; open: (id: string) => void; today: string; dragging: boolean; start: () => void; end: () => void }) {
  const why = attention(deal, data.stages.find((stage) => stage.id === deal.stageId), today);
  const value = dealWorth(deal);
  return (
    <article className="board-item crm-card" draggable data-moving={dragging} data-new={why === "novo"} onDragStart={(event) => { event.dataTransfer.setData("text/plain", deal.id); event.dataTransfer.effectAllowed = "move"; start(); }} onDragEnd={end}>
      <button type="button" className="board-open" onClick={() => open(deal.id)}>
        <span className="crm-who"><strong>{contactTitle(deal.contact)}</strong><small>{[deal.contact.business ? deal.contact.name : "", place(deal)].filter(Boolean).join(" · ")}</small></span>
        {value ? <span className="crm-value">{value}</span> : null}
        <span className="crm-chips"><span className="crm-from" data-paid={deal.paid}>{channelInfo(deal.channel).short}</span><TagChips ids={deal.tagIds} tags={data.tags} /></span>
        <StepLine deal={deal} why={why} today={today} />
      </button>
    </article>
  );
}
