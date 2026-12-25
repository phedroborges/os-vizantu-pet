"use client";
// A busca e os filtros de lead. Funil, lista e exportação usam os mesmos.
import { Search, Tag, UserRound, Waypoints, X } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { useCrm, type CrmMember } from "@/components/crm-context";
import { TagIcon } from "@/components/crm-icons";
import { channelOptions, leadText, ManyChoice } from "@/components/crm-parts";
import { foldText, type TaskOption } from "@/components/task-options";
import { attention } from "@/lib/crm/figures";
import type { CrmData, CrmDeal, CrmFunnel, CrmTag, DealStatus } from "@/lib/crm/types";

export type LeadFilter = { query: string; status: DealStatus | "todos"; funnel: CrmFunnel | "todos"; attention: boolean; stageIds: string[]; channels: string[]; tagIds: string[]; owners: string[] };
export const EMPTY_FILTER: LeadFilter = { query: "", status: "aberto", funnel: "todos", attention: false, stageIds: [], channels: [], tagIds: [], owners: [] };
export const NOBODY = "ninguem";

export function pickDeals(data: CrmData, filter: LeadFilter, today: string): CrmDeal[] {
  const stageOf = new Map(data.stages.map((stage) => [stage.id, stage]));
  const words = foldText(filter.query);
  const any = (wanted: string[], has: (id: string) => boolean) => !wanted.length || wanted.some(has);
  return data.deals.filter((deal) => (filter.status === "todos" || deal.status === filter.status)
    && (filter.funnel === "todos" || deal.funnel === filter.funnel)
    && any(filter.stageIds, (id) => deal.stageId === id) && any(filter.channels, (id) => deal.channel === id) && any(filter.tagIds, (id) => deal.tagIds.includes(id)) && any(filter.owners, (id) => (deal.ownerId ?? NOBODY) === id)
    && (!filter.attention || attention(deal, stageOf.get(deal.stageId), today)) && (!words || leadText(deal).includes(words)));
}
export const isFiltered = (filter: LeadFilter) => Boolean(filter.query || filter.attention || filter.channels.length || filter.tagIds.length || filter.owners.length || filter.stageIds.length);

export const tagOptions = (tags: CrmTag[]): TaskOption[] => tags.map((tag) => ({ id: tag.id, label: tag.name, icon: <span className="crm-mark" data-look={tag.color} style={{ width: 28, height: 28 }}><TagIcon icon={tag.icon} size={14} /></span> }));
export const ownerFilterOptions = (members: CrmMember[]): TaskOption[] => [...members.filter((member) => member.active).map((member) => ({ id: member.id, label: member.name, icon: <Avatar name={member.name} imageUrl={member.avatarUrl} size={28} /> })), { id: NOBODY, label: "Sem responsável", icon: <i><UserRound size={16} /></i> }];

export function SearchBox({ value, change, label, placeholder }: { value: string; change: (value: string) => void; label: string; placeholder: string }) {
  return <label className="pl-search"><Search size={16} /><input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(event) => change(event.target.value)} />{value ? <button type="button" aria-label="Limpar busca" onClick={() => change("")}><X size={14} /></button> : null}</label>;
}
export function FilterBar({ filter, setFilter, before, children }: { filter: LeadFilter; setFilter: (filter: LeadFilter) => void; before?: ReactNode; children?: ReactNode }) {
  const { data, members, me, full } = useCrm();
  const patch = (next: Partial<LeadFilter>) => setFilter({ ...filter, ...next });
  const mine = filter.owners.length === 1 && filter.owners[0] === me;
  return (
    <div className="crm-tools">
      <SearchBox value={filter.query} change={(query) => patch({ query })} label="Buscar lead" placeholder="Buscar nome, negócio, número…" />
      {before}
      {full ? <button type="button" className="pc-select crm-mine" aria-pressed={mine} data-on={mine} onClick={() => patch({ owners: mine ? [] : [me] })}>Só os meus</button> : null}
      {full ? <ManyChoice title="Responsável" all="Responsável" icon={<UserRound size={15} />} value={filter.owners} change={(owners) => patch({ owners })} options={ownerFilterOptions(members)} /> : null}
      <ManyChoice title="Etiquetas" all="Etiqueta" icon={<Tag size={15} />} value={filter.tagIds} change={(tagIds) => patch({ tagIds })} options={tagOptions(data.tags)} />
      <ManyChoice title="Origem" all="Origem" icon={<Waypoints size={15} />} value={filter.channels} change={(channels) => patch({ channels })} options={channelOptions([...new Set(data.deals.map((deal) => deal.channel))])} />
      <span className="crm-toolend">{children}</span>
    </div>
  );
}
export function Found({ filter, count, clear }: { filter: LeadFilter; count: number; clear: () => void }) {
  if (!isFiltered(filter)) return null;
  return <p className="crm-found" role="status">{count === 1 ? "1 lead" : `${count} leads`}{filter.attention ? " precisando de você" : " com esse filtro"} <button type="button" className="pl-text" onClick={clear}>Limpar</button></p>;
}
