"use client";
// As peças pequenas que todas as telas do CRM dividem.
import { CalendarCheck2, CheckSquare, Mail, MessageCircle, Phone, Plus, Tag, Trash2 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { reais } from "@/components/finance-month";
import { ChoiceList, foldText, MenuTitle, SingleChoice } from "@/components/task-options";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CONTRACT_TEMPLATES } from "@/lib/contract-templates";
import { isoDateInSaoPaulo } from "@/lib/dates";
import { ACTIVITIES, centsFrom, contactTitle, daysSince, nextStep, type Attention } from "@/lib/crm/figures";
import { CHANNELS, channelInfo } from "@/lib/crm/origin";
import { showPhone } from "@/lib/crm/phone";
import type { ActivityKind, CrmActivity, CrmDeal, CrmStage, CrmTag } from "@/lib/crm/types";

/** Manda uma mudança e recarrega. Devolve o que o servidor respondeu, ou o problema em texto. */
export type Act = (body: Record<string, unknown>) => Promise<{ error?: string; [key: string]: unknown }>;

export const SERVICES = CONTRACT_TEMPLATES.filter((item) => item.id !== "branco").map((item) => ({ label: item.label, group: item.grupo, month: item.temPagamentoMensal ? item.padroes?.valor_mensal : undefined, months: item.temPagamentoMensal ? item.padroes?.vigencia_meses : undefined }));

export const moneyText = (cents: number) => (cents ? reais(cents).replace(/^R\$\s*/, "") : "");
/** "R$ 1.990 por mês + R$ 500 avulso". */
export function worth({ month, once }: { month: number; once: number }): string {
  return [month ? `${reais(month)} por mês` : "", once ? `${reais(once)} avulso` : ""].filter(Boolean).join(" + ");
}
export const dealWorth = (deal: Pick<CrmDeal, "monthCents" | "onceCents">) => worth({ month: deal.monthCents, once: deal.onceCents });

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
export function ago(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  if (minutes < 1440) return `há ${Math.floor(minutes / 60)} h`;
  const days = daysSince(iso);
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}

const KIND_ICONS = { whatsapp: MessageCircle, ligacao: Phone, reuniao: CalendarCheck2, email: Mail, tarefa: CheckSquare };
export function KindIcon({ kind, size = 16 }: { kind: ActivityKind; size?: number }) {
  const Icon = KIND_ICONS[kind] ?? CheckSquare;
  return <Icon size={size} aria-label={ACTIVITIES.find((item) => item.id === kind)?.label} />;
}
export const stepWhen = (step: CrmActivity, today: string) => dayWord(step.dueOn, today) + (step.dueTime ? `, ${step.dueTime}` : "");

/** A linha que diz o que fazer com o lead. */
export function StepLine({ deal, why, today }: { deal: CrmDeal; why: Attention | null; today: string }) {
  const step = nextStep(deal);
  if (why === "novo") return <span className="crm-step" data-tone="violet">{deal.form?.state === "parcial" ? `Parou na etapa ${deal.form.step} de ${deal.form.total}` : "Novo, ninguém viu ainda"}</span>;
  if (step) return <span className="crm-step" data-tone={why === "atrasado" ? "red" : why === "hoje" ? "amber" : ""}><KindIcon kind={step.kind} size={13} /><b>{step.title}</b><em>{stepWhen(step, today)}</em></span>;
  if (why === "parado") return <span className="crm-step" data-tone="red">Parado {ago(deal.touchedAt)}</span>;
  return <span className="crm-step">Sem próximo passo</span>;
}

export const TAG_COLORS = [["violet", "Roxo"], ["green", "Verde"], ["amber", "Amarelo"], ["red", "Vermelho"], ["blue", "Azul"], ["gray", "Cinza"]] as const;
export const TagChips = ({ ids, tags }: { ids: string[]; tags: CrmTag[] }) => tags.filter((tag) => ids.includes(tag.id)).map((tag) => <span className="rl-tag crm-tag" data-tone={tag.color} key={tag.id}>{tag.name}</span>);

export function TagPicker({ deal, tags, act }: { deal: CrmDeal; tags: CrmTag[]; act: Act }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>("violet");
  const [problem, setProblem] = useState("");
  const save = async (tagIds: string[]) => setProblem((await act({ action: "etiquetas", dealId: deal.id, tagIds })).error ?? "");
  async function create() {
    const known = tags.find((tag) => foldText(tag.name) === foldText(name));
    const made = known ? { id: known.id } : await act({ action: "criarEtiqueta", name, color });
    if ("error" in made && made.error) return setProblem(String(made.error));
    setName("");
    await save([...new Set([...deal.tagIds, String(made.id)])]);
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="crm-tagadd"><Tag size={13} /> {deal.tagIds.length ? "Mudar" : "Adicionar etiqueta"}</PopoverTrigger>
      <PopoverContent align="start" sideOffset={7} className="choice-popup crm-tagpop !p-0 !gap-0">
        <MenuTitle title="Etiquetas" close={() => setOpen(false)} />
        {tags.length ? (
          <ul>
            {tags.map((tag) => {
              const on = deal.tagIds.includes(tag.id);
              return (
                <li key={tag.id}>
                  <label><input type="checkbox" checked={on} onChange={() => void save(on ? deal.tagIds.filter((id) => id !== tag.id) : [...deal.tagIds, tag.id])} /><span className="rl-tag crm-tag" data-tone={tag.color}>{tag.name}</span></label>
                  <button type="button" aria-label={`Apagar a etiqueta ${tag.name} de todos os leads`} title="Apagar de todos os leads" onClick={() => void act({ action: "apagarEtiqueta", tagId: tag.id })}><Trash2 size={14} /></button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <form onSubmit={(event) => { event.preventDefault(); if (name.trim()) void create(); }}>
          <input className="vz-input" aria-label="Nova etiqueta" placeholder="Nova etiqueta" maxLength={30} value={name} onChange={(event) => setName(event.target.value)} />
          <div role="group" aria-label="Cor da etiqueta">
            {TAG_COLORS.map(([id, label]) => <button type="button" key={id} className="crm-dot" data-tone={id} aria-label={label} title={label} aria-pressed={color === id} onClick={() => setColor(id)} />)}
            <button type="submit" className="pl-text" disabled={!name.trim()}><Plus size={14} /> Criar</button>
          </div>
          {problem ? <p role="alert">{problem}</p> : null}
        </form>
      </PopoverContent>
    </Popover>
  );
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
/** Guarda sozinho ao sair do campo, e só se mudou. */
export function SavedInput({ label, value, save, wide, ...input }: { label: string; value: string; save: (value: string) => Promise<string | undefined>; wide?: boolean } & Pick<React.ComponentProps<"input">, "inputMode" | "type" | "placeholder" | "maxLength">) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  async function commit() {
    if (draft === null || draft.trim() === value) { setDraft(null); return setProblem(""); }
    const error = await save(draft.trim());
    setProblem(error ?? "");
    if (!error) setDraft(null);
  }
  return (
    <Field label={label} wide={wide} hint={problem || undefined}>
      {(id) => <input {...input} id={id} className="vz-input" autoComplete="off" aria-invalid={Boolean(problem)} value={draft ?? value} onChange={(event) => setDraft(event.target.value)} onBlur={() => void commit()} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "Escape") { setDraft(null); setProblem(""); } }} />}
    </Field>
  );
}
export function SavedMoney({ label, cents, save }: { label: string; cents: number; save: (cents: number) => Promise<string | undefined> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  async function commit() {
    if (draft === null) return;
    const next = centsFrom(draft);
    if (next === null) return setProblem("Confira o valor.");
    const error = next === cents ? undefined : await save(next);
    setProblem(error ?? "");
    if (!error) setDraft(null);
  }
  return <Field label={label} hint={problem || undefined}>{(id) => <MoneyInput id={id} value={draft ?? moneyText(cents)} change={setDraft} blur={() => void commit()} />}</Field>;
}

export function ChannelChoice({ value, choose }: { value: string; choose: (id: string) => void }) {
  return (
    <SingleChoice title="De onde veio" value={value} choose={choose} buttonClass="pc-select" options={() => Object.entries(CHANNELS).map(([id, item]) => ({ id, label: item.label, group: item.paid ? "Anúncio" : "Sem anúncio" }))}>
      <span>{channelInfo(value).label}</span>
    </SingleChoice>
  );
}
export function ServiceChoice({ value, choose }: { value: string; choose: (label: string) => void }) {
  const options = SERVICES.map((item) => ({ id: item.label, label: item.label, group: item.group }));
  return (
    <SingleChoice title="Serviço" value={value} choose={choose} buttonClass="pc-select" options={() => [{ id: "", label: "Ainda não sei" }, ...options, ...(value && !options.some((item) => item.id === value) ? [{ id: value, label: value }] : [])]}>
      <span>{value || "Ainda não sei"}</span>
    </SingleChoice>
  );
}
export function StageChoice({ value, choose, stages, buttonClass = "pc-select" }: { value: string; choose: (id: string) => void; stages: CrmStage[]; buttonClass?: string }) {
  return (
    <SingleChoice title="Etapa" value={value} choose={choose} buttonClass={buttonClass} options={() => stages.map((stage) => ({ id: stage.id, label: stage.name, hint: `${stage.chance}% de chance` }))}>
      <span>{stages.find((stage) => stage.id === value)?.name ?? "Etapa"}</span>
    </SingleChoice>
  );
}
/** Filtro com várias escolhas. Vazio = todos. */
export function ManyChoice({ title, all, value, change, options }: { title: string; all: string; value: string[]; change: (ids: string[]) => void; options: { id: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  if (!options.length) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="task-choice pc-select" data-on={value.length > 0}>
        <span>{value.length === 1 ? options.find((item) => item.id === value[0])?.label ?? all : value.length ? `${title} · ${value.length}` : all}</span>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={7} className="choice-popup !p-0 !gap-0">
        <MenuTitle title={title} close={() => setOpen(false)} />
        <ChoiceList title={title} options={options} selected={value} choose={(id) => change(value.includes(id) ? value.filter((item) => item !== id) : [...value, id])} search={options.length > 7} />
        {value.length ? <div className="choice-foot"><button type="button" onClick={() => { change([]); setOpen(false); }}>Limpar</button></div> : null}
      </PopoverContent>
    </Popover>
  );
}

export const leadText = (deal: CrmDeal) => foldText([contactTitle(deal.contact), deal.contact.name, deal.contact.phone, showPhone(deal.contact.phone), deal.contact.email, deal.contact.city, deal.contact.instagram, deal.service, deal.origin.utm_campaign].join(" "));
