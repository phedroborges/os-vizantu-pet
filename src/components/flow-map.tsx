"use client";
// O caminho de quem chega: de qual canal veio, por qual porta entrou e no que deu.
// Usado nos canais do CRM e no atendimento de cada cliente.
import { CalendarCheck2, ThumbsDown, Trophy, type LucideIcon } from "lucide-react";
import { ChannelMark, DoorMark, doorLabel } from "@/components/crm-icons";
import { plural, reais } from "@/components/finance-month";
import type { Door, Flow } from "@/lib/crm/figures";
import { channelInfo } from "@/lib/crm/origin";
import type { DealStatus } from "@/lib/crm/types";

export const Legend = ({ items }: { items: [string, string][] }) => <ul className="crm-legend">{items.map(([id, label]) => <li key={id}><i data-paint={id} />{label}</li>)}</ul>;

const DOORS: Door[] = ["site", "whatsapp", "manual"];
export type FlowEnd = { id: DealStatus; label: string; Icon: LucideIcon; look: string };
const ENDS: FlowEnd[] = [{ id: "ganho", label: "Venderam", Icon: Trophy, look: "green" }, { id: "aberto", label: "Em aberto", Icon: CalendarCheck2, look: "violet" }, { id: "perdido", label: "Não fecharam", Icon: ThumbsDown, look: "red" }];
/** Conversão e ticket de um caminho. O ticket divide só pelas vendas que têm valor. */
export function rates(list: Flow[]) {
  const won = list.filter((flow) => flow.status === "ganho");
  const sum = (key: "cents" | "priced") => won.reduce((all, flow) => all + flow[key], 0);
  const [arrived, sales, cents, priced] = [total(list), total(won), sum("cents"), sum("priced")];
  return { arrived, sales, cents, priced, conversion: arrived ? sales / arrived : 0, ticket: priced ? Math.round(cents / priced) : null };
}
const share = (part: number) => `${(part * 100).toLocaleString("pt-BR", { maximumFractionDigits: part && part < 0.1 ? 1 : 0 })}%`;
const total = (list: Flow[]) => list.reduce((sum, flow) => sum + flow.count, 0);
const GAP = 12;
const LEAST = 70;

/** `showLeads` abre a lista do CRM. Sem ela, o mapa só destaca o caminho de cada canal. */
export function FlowMap({ list, focus, setFocus, showLeads, ends: known = ENDS, unit: [one, many] = ["lead", "leads"] }: { list: Flow[]; focus: string; setFocus: (id: string) => void; showLeads?: (patch: { channels?: string[]; status?: DealStatus }) => void; ends?: FlowEnd[]; unit?: [string, string] }) {
  const all = total(list);
  // No atendimento cada linha conta pessoas, e a mesma pessoa pode comprar mais de uma vez.
  const sold = known === ENDS ? "Vendas" : "Compraram";
  const unit = Math.min(26, 300 / Math.max(1,all));
  const channels = [...new Set(list.map((flow) => flow.channel))].sort((a, b) => Number(channelInfo(b).paid) - Number(channelInfo(a).paid) || total(list.filter((flow) => flow.channel === b)) - total(list.filter((flow) => flow.channel === a)));
  const doors = DOORS.filter((door) => list.some((flow) => flow.door === door));
  const ends = known.filter((end) => list.some((flow) => flow.status === end.id));
  const count = (match: Partial<Flow>) => total(list.filter((flow) => Object.entries(match).every(([key, value]) => flow[key as keyof Flow] === value)));
  // Cada coluna é centralizada na altura da maior. O nó tem o tamanho do que passa por ele.
  const stack = (sizes: number[]) => sizes.reduce((sum, size) => sum + Math.max(LEAST, size * unit), 0) + GAP * (sizes.length - 1);
  const height = Math.max(stack(channels.map((channel) => count({ channel }))), stack(doors.map((door) => count({ door }))), stack(ends.map((end) => count({ status: end.id }))));
  const lay = (sizes: number[]) => { let y = (height - stack(sizes)) / 2; return sizes.map((size) => { const box = { y, h: Math.max(LEAST, size * unit), start: 0 }; box.start = y + (box.h - size * unit) / 2; y += box.h + GAP; return box; }); };
  const [a, b, c] = [lay(channels.map((channel) => count({ channel }))), lay(doors.map((door) => count({ door }))), lay(ends.map((end) => count({ status: end.id })))];
  const ribbon = (y0: number, y1: number, size: number) => `M0 ${y0}C50 ${y0} 50 ${y1} 100 ${y1}V${y1 + size}C50 ${y1 + size} 50 ${y0 + size} 0 ${y0 + size}Z`;
  const left: { key: string; d: string; channel: string; door: Door; n: number }[] = [];
  const intoDoor = b.map((box) => box.start);
  channels.forEach((channel, i) => { let y = a[i].start; doors.forEach((door, j) => { const n = count({ channel, door }); if (!n) return; left.push({ key: channel + door, d: ribbon(y, intoDoor[j], n * unit), channel, door, n }); y += n * unit; intoDoor[j] += n * unit; }); });
  const right: { key: string; d: string; part: string; status: DealStatus; door: Door; n: number }[] = [];
  const intoEnd = c.map((box) => box.start);
  doors.forEach((door, j) => { let y = b[j].start; ends.forEach((end, k) => { const n = count({ door, status: end.id }); if (!n) return; const some = channels.includes(focus) ? count({ door, status: end.id, channel: focus }) : 0; right.push({ key: door + end.id, d: ribbon(y, intoEnd[k], n * unit), part: some ? ribbon(y, intoEnd[k], some * unit) : "", status: end.id, door, n }); y += n * unit; intoEnd[k] += n * unit; }); });
  const on = focus && channels.includes(focus) ? focus : "";
  const mine = on ? list.filter((flow) => flow.channel === on) : [];
  return (
    <>
      <div className="crm-flow" style={{ height }} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus("");}} onKeyDown={e=>{if(e.key==="Escape")setFocus("");}} data-focus={Boolean(on)} onMouseLeave={() => setFocus("")}>
        <div className="crm-nodes" data-side="de">{channels.map((channel, i) => { const n = count({ channel }); return <button type="button" key={channel} data-on={on === channel} data-paint={channelInfo(channel).paid ? "pago" : "livre"} style={{ top: a[i].y, height: a[i].h }} title={showLeads && `Ver os ${n} leads de ${channelInfo(channel).label}`} onMouseEnter={() => setFocus(channel)} onFocus={() => setFocus(channel)} onClick={() => (showLeads ? showLeads({ channels: [channel] }) : setFocus(channel))}><ChannelMark id={channel} size={32} /><span>{channelInfo(channel).short}<small>{share(rates(list.filter((flow) => flow.channel === channel)).conversion)} de conversão</small></span><b>{n}</b></button>; })}</div>
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">{left.map((item) => <path key={item.key} d={item.d} data-paint={channelInfo(item.channel).paid ? "pago" : "livre"} data-off={Boolean(on) && on !== item.channel} onMouseEnter={() => setFocus(item.channel)}><title>{`${channelInfo(item.channel).short}, ${doorLabel(item.door).toLowerCase()}: ${item.n}`}</title></path>)}</svg>
        <div className="crm-nodes" data-side="por">{doors.map((door, j) => <div key={door} style={{ top: b[j].y, height: b[j].h }}><DoorMark id={door} size={32} /><span>{doorLabel(door)}</span><b>{on ? total(mine.filter((flow) => flow.door === door)) : count({ door })}</b></div>)}</div>
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">{right.map((item) => <g key={item.key} data-status={item.status}><path d={item.d} data-off={Boolean(on)}><title>{`${doorLabel(item.door)}, ${ends.find((end) => end.id === item.status)!.label.toLowerCase()}: ${item.n}`}</title></path>{item.part ? <path d={item.part} /> : null}</g>)}</svg>
        <div className="crm-nodes" data-side="para">{ends.map(({ id, label, Icon, look }, k) => {
          const place = { top: c[k].y, height: c[k].h };
          const inside = <><span className="crm-mark" data-look={look} style={{ width: 32, height: 32 }}><Icon size={17} /></span><span>{label}</span><b>{on ? total(mine.filter((flow) => flow.status === id)) : count({ status: id })}</b></>;
          return showLeads ? <button type="button" key={id} style={place} title={`Ver ${label.toLowerCase()}`} onClick={() => showLeads({ status: id, channels: on ? [on] : [] })}>{inside}</button> : <div key={id} style={place}>{inside}</div>;
        })}</div>
      </div>
      <p className="crm-flownote" aria-live="polite">{on ? <><b>{channelInfo(on).label}</b>: {plural(total(mine), one, many)}, {total(mine.filter((flow) => flow.status === "ganho"))} {total(mine.filter((flow) => flow.status === "ganho")) === 1 ? "venda" : "vendas"}</> : `Passe por um canal para seguir o caminho dele.${showLeads ? " Clique para ver os leads." : ""}`}</p>
      <table className="crm-rates">
        <thead><tr><th>Canal</th><th>{many[0].toUpperCase() + many.slice(1)}</th><th>{sold}</th><th>Conversão</th><th>Ticket médio</th><th>Vendido</th></tr></thead>
        <tbody>{[...channels, ""].map((channel) => {
          const row = rates(channel ? list.filter((flow) => flow.channel === channel) : list);
          return (
            <tr key={channel || "todos"} data-all={!channel} data-on={Boolean(channel) && on === channel} onMouseEnter={() => setFocus(channel)} onMouseLeave={() => setFocus("")}>
              <th scope="row"><span>{channel ? <><ChannelMark id={channel} size={24} />{channelInfo(channel).short}</> : "Todos os canais"}</span></th>
              <td data-label={many[0].toUpperCase() + many.slice(1)}>{row.arrived.toLocaleString("pt-BR")}</td>
              <td data-label={sold}>{row.sales.toLocaleString("pt-BR")}</td>
              <td data-label="Conversão"><b>{share(row.conversion)}</b></td>
              <td data-label="Ticket médio"><b>{row.ticket === null ? "–" : reais(row.ticket)}</b></td>
              <td data-label="Vendido">{row.cents ? reais(row.cents) : "–"}{known === ENDS ? row.priced > 0 && row.priced < row.sales && <small>valor em {row.priced} de {row.sales}</small> : row.priced > 0 && <small>em {plural(row.priced, "venda", "vendas")} com valor</small>}</td>
            </tr>
          );
        })}</tbody>
      </table>
      <p className="crm-ratesnote">Conversão é quantos compraram de cada 100 que chegaram. Ticket médio é o valor vendido dividido pelas vendas que têm valor.{rates(list).sales > 0 && !rates(list).priced ? " Nenhuma venda deste período tem valor registrado ainda." : ""}</p>
    </>
  );
}
