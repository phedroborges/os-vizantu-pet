"use client";
// As peças pequenas que todas as telas do CRM dividem.
import { podeVer } from "@/lib/permissions";
import { CalendarDays, Check, ChevronLeft, Clock, Flame, Info, MessageCircle, Pencil, Plus, Search, Snowflake, Sparkles, Tag, Thermometer, Trash2, UserRound, type LucideIcon } from "lucide-react";
import { CompletionMark } from "@/components/project-controls";
import { useId, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { useCrm } from "@/components/crm-context";
import { ChannelMark, KindIcon, StageIcon, TagIcon, TagPill } from "@/components/crm-icons";
import { reais } from "@/components/finance-month";
import { ChoiceList, foldText, MenuTitle, SingleChoice, type TaskOption } from "@/components/task-options";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CONTRACT_TEMPLATES } from "@/lib/contract-templates";
import { isoDateInSaoPaulo } from "@/lib/dates";
import { centsFrom, contactTitle, daysSince, funnelLabel, funnelStages, heat, HEAT_LEVELS, HEAT_RULES, HEAT_STAGE, lastContact, nextStep, type Attention } from "@/lib/crm/figures";
import { COLORS, TAG_ICONS, TAG_IDEAS, type LookColor, type TagIconId } from "@/lib/crm/looks";
import { CHANNELS, channelInfo } from "@/lib/crm/origin";
import { showPhone } from "@/lib/crm/phone";
import type { CrmActivity, CrmDeal, CrmFunnel, CrmStage, CrmTag } from "@/lib/crm/types";
export type { Act } from "@/components/crm-context";

export const SERVICES = CONTRACT_TEMPLATES.filter((item) => item.id !== "branco").map((item) => ({ label: item.label, group: item.grupo, month: item.temPagamentoMensal ? item.padroes?.valor_mensal : undefined, months: item.temPagamentoMensal ? item.padroes?.vigencia_meses : undefined }));
export const servicePrice = (label: string | null) => Number(SERVICES.find((item) => item.label === label)?.month ?? 0) * 100;

export const moneyText = (cents: number) => (cents ? reais(cents).replace(/^R\$\s*/, "") : "");
/** "R$ 1.990 por mês + R$ 500 avulso". */
export function worth({ month, once }: { month: number; once: number }): string {
  return [month ? `${reais(month)} por mês` : "", once ? `${reais(once)} avulso` : ""].filter(Boolean).join(" + ");
}
export const dealWorth = (deal: Pick<CrmDeal, "monthCents" | "onceCents">) => worth({ month: deal.monthCents, once: deal.onceCents });
export const place = (deal: CrmDeal) => [deal.contact.city, deal.contact.uf].filter(Boolean).join("/");

const WEEK = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** "hoje", "amanhã", "sexta" ou "12/01". */
export function dayWord(day: string, today: string): string {
  const gap = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (gap === 0) return "hoje";
  if (gap === 1) return "amanhã";
  if (gap === -1) return "ontem";
  if (gap > 1 && gap < 7) return WEEK[new Date(`${day}T12:00:00Z`).getUTCDay()];
  return day.slice(8, 10) + "/" + day.slice(5, 7) + (day.slice(0, 4) === today.slice(0, 4) ? "" : "/" + day.slice(0, 4));
}
export const clock = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
/** Quando aconteceu, no tamanho que a conversa pede: hora hoje, dia depois. */
export function moment(iso: string, today: string): string {
  const day = isoDateInSaoPaulo(Date.parse(iso));
  return day === today ? clock(iso) : dayWord(day, today);
}
/** "amanhã, 09:00". */
export const momentFull = (iso: string, today: string) => `${dayWord(isoDateInSaoPaulo(Date.parse(iso)), today)}, ${clock(iso)}`;
export function ago(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 1440) return `há ${Math.floor(minutes / 60)} h`;
  const days = daysSince(iso);
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}
export const stepWhen = (step: CrmActivity, today: string) => dayWord(step.dueOn, today) + (step.dueTime ? `, ${step.dueTime}` : "");
export const leadText = (deal: CrmDeal) => foldText([contactTitle(deal.contact), deal.contact.name, deal.contact.phone, showPhone(deal.contact.phone), deal.contact.email, deal.contact.city, deal.contact.instagram, deal.service, deal.origin.utm_campaign].join(" "));

/** A foto do WhatsApp quando existe conversa; senão, as iniciais. */
export function LeadPhoto({ deal, size }: { deal: CrmDeal; size: number }) {
  const { files } = useCrm();
  return <Avatar name={contactTitle(deal.contact)} imageUrl={deal.chat ? files.photo(deal.chat.id) : null} size={size} />;
}
export function Owner({ id, size = 24 }: { id: string | null; size?: number }) {
  const owner = useCrm().members.find((member) => member.id === id);
  return owner ? <span className="crm-owner" title={`Responsável: ${owner.name}`}><Avatar name={owner.name} imageUrl={owner.avatarUrl} size={size} /><span className="sr-only">Responsável: {owner.name}</span></span> : <span className="crm-owner" data-empty title="Sem responsável" style={{ width: size, height: size }}><UserRound size={Math.round(size * 0.6)} /><span className="sr-only">Sem responsável</span></span>;
}

/** A linha que diz o que fazer com o lead. */
/** No cartão do funil, só o tempo: a tarefa não cabe ali e fica no ícone ao lado do WhatsApp. */
export function QuietLine({ deal, stalled }: { deal: CrmDeal; stalled: number }) {
  const last = lastContact(deal);
  const [tone, Icon, text] = !deal.seenAt ? ["violet", Sparkles, deal.form?.state === "parcial" ? `Parou na etapa ${deal.form.step} de ${deal.form.total}` : `Novo, entrou ${ago(deal.createdAt)}`] as const
    : deal.chat?.unread ? ["green", MessageCircle, "Esperando resposta"] as const
    : stalled ? ["red", Clock, `Parado há ${stalled} ${stalled === 1 ? "dia" : "dias"}`] as const
    : last ? [undefined, Clock, ago(last) === "agora" ? "Em contato agora" : `Sem contato ${ago(last)}`] as const
    : [undefined, Clock, `Entrou ${ago(deal.createdAt)}`] as const;
  return <span className="crm-step" data-tone={tone} title={`Entrou ${ago(deal.createdAt)}${last ? `. Último contato ${ago(last)}` : ". Sem nenhum contato ainda"}`}><Icon size={13} /><b>{text}</b></span>;
}
export function StepLine({ deal, why, today }: { deal: CrmDeal; why: Attention | null; today: string }) {
  const step = nextStep(deal);
  if (why === "novo") return <span className="crm-step" data-tone="violet"><Sparkles size={13} /><b>{deal.form?.state === "parcial" ? `Parou na etapa ${deal.form.step} de ${deal.form.total}` : "Novo, ninguém viu"}</b></span>;
  if (why === "responder") return <span className="crm-step" data-tone="green"><MessageCircle size={13} /><b>Esperando resposta</b></span>;
  if (step) return <span className="crm-step" data-tone={why === "atrasado" ? "red" : why === "hoje" ? "amber" : undefined}><KindIcon kind={step.kind} size={13} /><b title={step.title}>{step.title}</b><em>{stepWhen(step, today)}</em></span>;
  if (why === "parado") return <span className="crm-step" data-tone="red"><Clock size={13} /><b>Parado {ago(deal.touchedAt)}</b></span>;
  return <span className="crm-step"><CalendarDays size={13} /><b>{deal.status === "aberto" ? "Sem próximo passo" : `Fechado ${ago(deal.closedAt ?? deal.touchedAt)}`}</b></span>;
}

const HEAT: Record<ReturnType<typeof heat>["level"], [string, LookColor, LucideIcon]> = { quente: ["Quente", "red", Flame], morno: ["Morno", "amber", Thermometer], frio: ["Frio", "blue", Snowflake] };
export function HeatDot({ deal }: { deal: CrmDeal }) {
  const [label, color, Icon] = HEAT[heat(deal).level];
  return <span className="crm-heat" data-look={color} title={label}><Icon size={13} /><span className="sr-only">{label}</span></span>;
}
const signed = (points: number) => (points > 0 ? `+${points}` : String(points).replace("-", "−"));
/** A temperatura e a conta que levou a ela: passe o mouse, ou toque no celular. */
export function HeatPill({ deal }: { deal: CrmDeal }) {
  const { data: { stages } } = useCrm();
  const { level, points, reasons } = heat(deal);
  const [label, color, Icon] = HEAT[level];
  const far = funnelStages(stages, deal.funnel).find((stage) => stage.position === HEAT_STAGE[deal.funnel]);
  const rest = HEAT_RULES.filter((rule) => !reasons.some((item) => item.rule === rule.id));
  const scale = [["frio", `até ${HEAT_LEVELS.morno - 1}`], ["morno", `${HEAT_LEVELS.morno} a ${HEAT_LEVELS.quente - 1}`], ["quente", `${HEAT_LEVELS.quente} ou mais`]] as const;
  return (
    <Popover>
      <PopoverTrigger openOnHover delay={120} closeDelay={120} className="crm-pill crm-heatpill" data-look={color}><Icon size={13} /><span>{label}</span><Info size={12} aria-hidden /><span className="sr-only">, como é calculado</span></PopoverTrigger>
      <PopoverContent align="start" sideOffset={7} className="choice-popup crm-why !p-0 !gap-0">
        <header><strong>{label}, com {points} {Math.abs(points) === 1 ? "ponto" : "pontos"}</strong><p>O sistema soma pontos pelo que acontece com o lead e atualiza sozinho.</p></header>
        <ol>{scale.map(([id, range]) => <li key={id} data-look={HEAT[id][1]} aria-current={id === level ? "true" : undefined}><b>{HEAT[id][0]}</b><small>{range}</small></li>)}</ol>
        <h4>Contou para este lead</h4>
        {reasons.length ? <ul>{reasons.map((item) => <li key={item.rule} data-sign={Math.sign(item.points)}><b>{signed(item.points)}</b>{item.text}</li>)}</ul> : <p>Nada ainda.</p>}
        {rest.length ? <><h4>O que ainda pode mudar</h4><ul data-rest>{rest.map((rule) => <li key={rule.id}><b>{rule.points.replace("-", "−")}</b>{rule.id === "avanco" && far ? `Chegou em ${far.name}` : rule.text}</li>)}</ul></> : null}
      </PopoverContent>
    </Popover>
  );
}

// ---------- Etiquetas ----------

export const TagChips = ({ ids, tags, max = 99 }: { ids: string[]; tags: CrmTag[]; max?: number }) => {
  const mine = tags.filter((tag) => ids.includes(tag.id));
  return <>{mine.slice(0, max).map((tag) => <TagPill tag={tag} key={tag.id} />)}{mine.length > max ? <span className="crm-pill crm-tag" data-look="gray" title={mine.slice(max).map((tag) => tag.name).join(", ")}>+{mine.length - max}</span> : null}</>;
};
export function ColorPick({ value, choose, label = "Cor" }: { value: LookColor; choose: (color: LookColor) => void; label?: string }) {
  return <div className="crm-dots" role="group" aria-label={label}>{COLORS.map(([id, name]) => <button type="button" key={id} className="crm-dot" data-look={id} aria-label={name} title={name} aria-pressed={value === id} onClick={() => choose(id)}>{value === id ? <Check size={13} strokeWidth={3} /> : null}</button>)}</div>;
}
export function IconPick<T extends string>({ value, options, choose, draw, color }: { value: T; options: readonly (readonly [T, string])[]; choose: (icon: T) => void; draw: (icon: T) => ReactNode; color: LookColor }) {
  return <div className="crm-symbols" role="group" aria-label="Símbolo" data-look={color}>{options.map(([id, name]) => <button type="button" key={id} aria-label={name} title={name} aria-pressed={value === id} onClick={() => choose(id)}>{draw(id)}</button>)}</div>;
}
type TagDraft = { tagId?: string; name: string; color: LookColor; icon: TagIconId };
/** Marca, cria, muda e apaga etiquetas sem sair do lugar. */
export function TagMenu({ selected, toggle, children, className = "crm-tagadd" }: { selected: string[]; toggle: (tagId: string, on: boolean) => unknown; children?: ReactNode; className?: string }) {
  const { data: { tags }, act, full } = useCrm();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<TagDraft | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const has = (name: string) => tags.some((tag) => foldText(tag.name) === foldText(name));
  const shown = tags.filter((tag) => foldText(tag.name).includes(foldText(query)));
  const ideas = TAG_IDEAS.filter((idea) => !has(idea.name) && foldText(idea.name).includes(foldText(query)));
  const back = () => { setDraft(null); setAsking(false); setProblem(""); };
  async function save(tag: TagDraft) {
    if (busy) return;
    setBusy(true);
    const made = await act({ action: "salvarEtiqueta", ...tag });
    if (!made.error && !tag.tagId) await toggle(String(made.id), true);
    setBusy(false);
    if (made.error) return setProblem(made.error);
    setQuery("");
    back();
  }
  async function remove() {
    if (!asking) return setAsking(true);
    const { error } = await act({ action: "apagarEtiqueta", tagId: draft!.tagId });
    if (error) return setProblem(error);
    back();
  }
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) { back(); setQuery(""); } }}>
      <PopoverTrigger className={className} title="Etiquetas">{children ?? <><Plus size={13} /> Etiqueta</>}</PopoverTrigger>
      <PopoverContent align="start" sideOffset={7} className="choice-popup crm-tagpop !p-0 !gap-0">
        {draft ? (
          <form onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); void save(draft); }}>
            <header className="choice-head"><button type="button" aria-label="Voltar" onClick={back}><ChevronLeft size={17} /></button><strong>{draft.tagId ? "Mudar etiqueta" : "Nova etiqueta"}</strong><TagPill tag={{ ...draft, name: draft.name || "Etiqueta" }} /></header>
            <div className="crm-tagform">
              <input className="vz-input" aria-label="Nome da etiqueta" placeholder="Nome" maxLength={30} autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              <ColorPick value={draft.color} choose={(color) => setDraft({ ...draft, color })} />
              <IconPick value={draft.icon} options={TAG_ICONS} color={draft.color} choose={(icon) => setDraft({ ...draft, icon })} draw={(icon) => <TagIcon icon={icon} size={16} />} />
              {asking ? <p role="alert">Ela sai de todos os leads. Clique de novo para apagar.</p> : problem ? <p role="alert">{problem}</p> : null}
              <footer>{draft.tagId ? <button type="button" className="pl-text" data-danger onClick={() => void remove()}><Trash2 size={14} /> {asking ? "Apagar mesmo" : "Apagar"}</button> : null}<button type="submit" className="os-new" disabled={busy || !draft.name.trim()}>Salvar</button></footer>
            </div>
          </form>
        ) : (
          <>
            <MenuTitle title="Etiquetas" close={() => setOpen(false)} />
            <label className="crm-tagsearch"><Search size={15} /><input type="search" aria-label="Buscar ou criar etiqueta" placeholder="Buscar ou criar" maxLength={30} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key !== "Enter") return; event.preventDefault(); if (shown.length === 1) void toggle(shown[0].id, !selected.includes(shown[0].id)); else if (query.trim() && !shown.length) setDraft({ name: query.trim(), color: "violet", icon: "etiqueta" }); }} /></label>
            {shown.length ? (
              <ul>
                {shown.map((tag) => {
                  const on = selected.includes(tag.id);
                  return <li key={tag.id}><button type="button" aria-pressed={on} onClick={() => void toggle(tag.id, !on)}><CompletionMark done={on} filled /><TagPill tag={tag} /></button>{full ? <button type="button" className="crm-icon" aria-label={`Mudar a etiqueta ${tag.name}`} title="Mudar" onClick={() => setDraft({ tagId: tag.id, name: tag.name, color: tag.color, icon: tag.icon })}><Pencil size={14} /></button> : null}</li>;
                })}
              </ul>
            ) : null}
            {query.trim() && !has(query) ? <button type="button" className="crm-tagnew" onClick={() => setDraft({ name: query.trim(), color: "violet", icon: "etiqueta" })}><Plus size={15} /> Criar “{query.trim()}”</button> : null}
            {ideas.length ? <div className="crm-ideas"><small>Prontas para usar</small><div>{ideas.map((idea) => <button type="button" key={idea.name} disabled={busy} title={`Criar ${idea.name}`} onClick={() => void save(idea)}><TagPill tag={idea} /></button>)}</div></div> : null}
            {problem ? <p className="crm-popproblem" role="alert">{problem}</p> : null}
            {!query ? <button type="button" className="crm-tagnew" onClick={() => setDraft({ name: "", color: "violet", icon: "etiqueta" })}><Plus size={15} /> Nova etiqueta</button> : null}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
/** As etiquetas do lead, com o botão de mudar. */
export function DealTags({ deal, max }: { deal: CrmDeal; max?: number }) {
  const { data, act, say } = useCrm();
  return <div className="crm-tags"><TagChips ids={deal.tagIds} tags={data.tags} max={max} /><TagMenu selected={deal.tagIds} toggle={async (tagId, on) => { const { error } = await act({ action: "etiquetar", dealId: deal.id, tagId, on }); if (error) say(error); }}>{deal.tagIds.length ? <><Tag size={13} /><span className="sr-only">Mudar etiquetas</span></> : undefined}</TagMenu></div>;
}

// ---------- Escolhas ----------

const ownerOptions = (members: ReturnType<typeof useCrm>["members"], value?: string | null): TaskOption[] => [
  { id: "", label: "Sem responsável", icon: <i><UserRound size={16} /></i> },
  ...members.filter((member) => (member.active && podeVer(member.role, "crm")) || member.id === value).map((member) => ({ id: member.id, label: member.name, icon: <Avatar name={member.name} imageUrl={member.avatarUrl} size={30} /> })),
];
export function OwnerChoice({ value, choose, buttonClass = "pc-select", children }: { value: string | null; choose: (id: string | null) => void; buttonClass?: string; children?: ReactNode }) {
  const { members } = useCrm();
  const owner = members.find((member) => member.id === value);
  return (
    <SingleChoice title="Responsável" value={value ?? ""} choose={(id) => choose(id || null)} buttonClass={buttonClass} search={members.length > 7} options={() => ownerOptions(members, value)}>
      {children ?? <><Owner id={value} size={22} /><span>{owner?.name ?? "Sem responsável"}</span></>}
    </SingleChoice>
  );
}
export function DealOwner({ deal, buttonClass, children }: { deal: CrmDeal; buttonClass?: string; children?: ReactNode }) {
  const { act, say, full } = useCrm();
  // Quem atende é o dono que decide.
  if (!full) return <span className={buttonClass}>{children}</span>;
  return <OwnerChoice value={deal.ownerId} buttonClass={buttonClass} choose={async (ownerId) => { const { error } = await act({ action: "responsavel", dealId: deal.id, ownerId }); if (error) say(error); }}>{children}</OwnerChoice>;
}
export const channelOptions = (ids: string[] = Object.keys(CHANNELS)): TaskOption[] => ids.map((id) => ({ id, label: channelInfo(id).label, group: channelInfo(id).paid ? "Anúncio" : "Sem anúncio", icon: <ChannelMark id={id} size={28} /> })).sort((a, b) => a.group.localeCompare(b.group));
export function ChannelChoice({ value, choose, buttonClass = "pc-select", children }: { value: string; choose: (id: string) => void; buttonClass?: string; children?: ReactNode }) {
  return <SingleChoice title="De onde veio" value={value} choose={choose} buttonClass={buttonClass} options={() => channelOptions()}>{children ?? <><ChannelMark id={value} size={22} /><span>{channelInfo(value).label}</span></>}</SingleChoice>;
}
export function ServiceChoice({ value, choose, buttonClass = "pc-select", children }: { value: string; choose: (label: string) => void; buttonClass?: string; children?: ReactNode }) {
  const options = SERVICES.map((item) => ({ id: item.label, label: item.label, group: item.group, hint: item.month ? `${reais(Number(item.month) * 100)} por mês` : undefined }));
  return (
    <SingleChoice title="Serviço" value={value} choose={choose} buttonClass={buttonClass} options={() => [{ id: "", label: "Ainda não sei" }, ...options, ...(value && !options.some((item) => item.id === value) ? [{ id: value, label: value }] : [])]}>
      {children ?? <span>{value || "Ainda não sei"}</span>}
    </SingleChoice>
  );
}
export const stageOptions = (stages: CrmStage[], funnel?: CrmFunnel): TaskOption[] => {
  const list = funnel ? funnelStages(stages, funnel) : stages;
  const both = !funnel && new Set(list.map((stage) => stage.funnel)).size > 1;
  return list.map((stage) => ({
    id: stage.id,
    label: stage.name,
    ...(both ? { group: funnelLabel(stage.funnel) } : {}),
    hint: stage.funnel === "recorrencia" ? `${stage.chance}% de chance de recompra` : `${stage.chance}% de chance de fechar`,
    icon: <span className="crm-mark" data-look={stage.color} style={{ width: 28, height: 28 }}><StageIcon icon={stage.icon} size={15} /></span>,
  }));
};
export function StageChoice({ value, choose, funnel, buttonClass = "pc-select", children }: { value: string; choose: (id: string) => void; funnel?: CrmFunnel; buttonClass?: string; children?: ReactNode }) {
  const { data: { stages } } = useCrm();
  const stage = stages.find((item) => item.id === value);
  const shown = funnel ? funnelStages(stages, funnel) : stages;
  return (
    <SingleChoice title="Etapa" value={value} choose={choose} buttonClass={buttonClass} search={shown.length > 7} options={() => stageOptions(stages, funnel)}>
      {children ?? <>{stage ? <span className="crm-mark" data-look={stage.color} style={{ width: 22, height: 22 }}><StageIcon icon={stage.icon} size={13} /></span> : null}<span>{stage?.name ?? "Etapa"}</span></>}
    </SingleChoice>
  );
}
/** Várias escolhas em um menu. Vazio = todas. */
export function ManyChoice({ title, all, value, change, options, icon, align = "start", buttonClass = "pc-select", children }: { title: string; all: string; value: string[]; change: (ids: string[]) => void; options: TaskOption[]; icon?: ReactNode; align?: "start" | "end"; buttonClass?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={"task-choice " + buttonClass} data-on={value.length > 0} disabled={!options.length}>
        {children ?? <>{icon}<span>{value.length === 1 ? options.find((item) => item.id === value[0])?.label ?? all : value.length ? `${title} · ${value.length}` : all}</span></>}
      </PopoverTrigger>
      <PopoverContent align={align} sideOffset={7} className="choice-popup !p-0 !gap-0">
        <MenuTitle title={title} close={() => setOpen(false)} />
        <ChoiceList many title={title} options={options} selected={value} choose={(id) => change(value.includes(id) ? value.filter((item) => item !== id) : [...value, id])} search={options.length > 7} />
        {value.length ? <div className="choice-foot"><button type="button" onClick={() => { change([]); setOpen(false); }}>Limpar</button></div> : null}
      </PopoverContent>
    </Popover>
  );
}
/** Botões de escolha à vista: para quando as opções são poucas. */
export function Picks<T extends string>({ label, value, options, choose }: { label: string; value: T | null; options: readonly { id: T; label: string; icon?: ReactNode; look?: LookColor }[]; choose: (id: T) => void }) {
  return <div className="crm-picks" role="group" aria-label={label}>{options.map((item) => <button type="button" key={item.id} data-look={item.look} aria-pressed={value === item.id} onClick={() => choose(item.id)}>{item.icon}{item.label}</button>)}</div>;
}

// ---------- Campos ----------

export function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="ct-cell" data-wide={wide}><label className="vz-label" htmlFor={id}>{label}</label>{children(id)}{hint ? <small className="vz-hint">{hint}</small> : null}</div>;
}
export function MoneyInput({ id, value, change, blur }: { id: string; value: string; change: (value: string) => void; blur?: () => void }) {
  return (
    <span className="ct-money"><i>R$</i>
      <input id={id} className="vz-input" inputMode="decimal" autoComplete="off" placeholder="0" value={value} aria-invalid={centsFrom(value) === null} onChange={(event) => change(event.target.value)} onBlur={blur} />
    </span>
  );
}
/** Símbolo, nome e valor em uma linha da ficha. */
export const FactLine = ({ icon: Icon, label, value, empty = "Escolher" }: { icon: LucideIcon; label: string; value: ReactNode; empty?: string }) => <><Icon size={16} /><small>{label}</small><b data-empty={!value}>{value || empty}</b></>;
type Plain = { value: string; label: string; empty?: string; lines?: boolean; save: (value: string) => Promise<string | undefined> } & Pick<React.ComponentProps<"textarea">, "inputMode" | "maxLength">;
/** Texto que se muda clicando nele: sem caixa e sem troca de tela. Guarda ao sair, e só se mudou. */
export function PlainText({ value, label, empty = "Escrever", lines, save, inputMode, maxLength }: Plain) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const giveUp = useRef(false);
  const text = draft ?? value;
  const leave = () => { giveUp.current = false; setDraft(null); setProblem(""); };
  async function commit() {
    if (giveUp.current || draft === null || draft.trim() === value) return leave();
    const error = await save(draft.trim());
    if (error) return setProblem(error);
    leave();
  }
  return (
    <span className="crm-text" data-value={(text || empty) + "\u200b"}>
      <textarea className="mg-writing" rows={1} cols={1} spellCheck={false} autoComplete="off" aria-label={label} aria-invalid={Boolean(problem)} placeholder={empty} inputMode={inputMode} maxLength={maxLength} value={text}
        onChange={(event) => setDraft(lines ? event.target.value : event.target.value.replace(/\n+/g, " "))} onBlur={() => void commit()}
        onKeyDown={(event) => { if (event.key === "Enter" && !(lines && event.shiftKey) && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.blur(); } if (event.key === "Escape") { event.stopPropagation(); giveUp.current = true; event.currentTarget.blur(); } }} />
      {problem ? <span role="alert">{problem}</span> : null}
    </span>
  );
}
/** A mesma escrita direta, em uma linha da ficha. */
export const TextFact = ({ icon: Icon, ...text }: { icon: LucideIcon } & Plain) => <label className="crm-fact"><Icon size={16} /><small>{text.label}</small><PlainText {...text} /></label>;
export function MoneyFact({ icon, label, cents, save }: { icon: LucideIcon; label: string; cents: number; save: (cents: number) => Promise<string | undefined> }) {
  return <TextFact icon={icon} label={label} value={cents ? reais(cents) : ""} empty="Informar" inputMode="decimal" save={async (text) => { const next = centsFrom(text); return next === null ? "Confira o valor." : next === cents ? undefined : save(next); }} />;
}
export function PickFact({ icon, label, value, options, save }: { icon: LucideIcon; label: string; value: string | null; options: string[]; save: (value: string | null) => unknown }) {
  return (
    <SingleChoice title={label} value={value ?? ""} choose={(next) => void save(next || null)} buttonClass="crm-fact" search={options.length > 8} options={() => [...options.map((item) => ({ id: item, label: item })), ...(value ? [{ id: "", label: "Limpar" }] : [])]}>
      <FactLine icon={icon} label={label} value={value} />
    </SingleChoice>
  );
}
export function ManyFact({ icon, label, value, options, save }: { icon: LucideIcon; label: string; value: string[]; options: string[]; save: (value: string[]) => unknown }) {
  return <ManyChoice title={label} all="" value={value} change={(next) => void save(next)} buttonClass="crm-fact" options={options.map((item) => ({ id: item, label: item }))}><FactLine icon={icon} label={label} value={value.join(", ")} /></ManyChoice>;
}
