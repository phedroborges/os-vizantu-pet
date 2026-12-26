"use client";
import { CalendarDays, ChevronRight, Clock } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { TakenHours } from "@/components/crm-busy";
import { CompletionMark } from "@/components/project-controls";
import { useCrm } from "@/components/crm-context";
import { EventLinks, InviteSwitch, MeetingFields, RemoveButton, SwitchLine, useMeetings, wrongGuest } from "@/components/crm-meeting";
import { ChannelMark, KindIcon, kindColor, kindLabel } from "@/components/crm-icons";
import { ChannelChoice, dayWord, Field, LeadPhoto, MoneyInput, moneyText, OwnerChoice, Picks, SERVICES, ServiceChoice, StageChoice, TagChips, TagMenu } from "@/components/crm-parts";
import { TaskDatePicker } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { readGuests, type AgendaEvent } from "@/lib/crm/agenda";
import { ACTIVITIES, centsFrom, contactTitle, funnelStages, invitesAhead, suggestions } from "@/lib/crm/figures";
import { MONTHS } from "@/lib/crm/options";
import { channelInfo } from "@/lib/crm/origin";
import { normalizePhone, phoneKey, showPhone } from "@/lib/crm/phone";
import type { CrmActivity, CrmDeal, CrmFunnel } from "@/lib/crm/types";
import { addDays } from "@/lib/plan-schedule";

export function Shell({ title, intro, action, busyLabel = "Salvando…", close, submit, children, size = 520, foot, off }: { title: ReactNode; intro?: ReactNode; action: string; busyLabel?: string; close: () => void; submit: () => Promise<string | undefined>; children: ReactNode; size?: 520 | 720 | 900; foot?: ReactNode; off?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function send(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    setProblem("");
    const error = await submit();
    setBusy(false);
    if (error) setProblem(error);
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className={"os-create pl-dialog rl-dialog ct-dialog fn-dialog crm-dialog " + { 520: "!max-w-[520px]", 720: "!max-w-[720px]", 900: "!max-w-[900px]" }[size]}>
        <DialogTitle>{title}</DialogTitle>
        {intro ? <p>{intro}</p> : null}
        <form onSubmit={send}>
          {children}
          {problem ? <p role="alert">{problem}</p> : null}
          <footer>
            {foot}
            {action === "Pronto" ? null : <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>}
            <button type="submit" className="os-new" disabled={busy || off}>{busy ? busyLabel : action}</button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const QUICK = ["indicacao", "whatsapp", "instagram", "prospeccao", "evento"];
export function NewLead({ stageId: startStage, funnel = "aquisicao", close, done }: { stageId?: string; funnel?: CrmFunnel; close: () => void; done: (dealId: string, contactId?: string) => void }) {
  const { data, act, me, full, peek } = useCrm();
  const list = funnelStages(data.stages, funnel);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [business, setBusiness] = useState("");
  const [channel, setChannel] = useState("indicacao");
  const [stageId, setStageId] = useState(startStage ?? list[0]?.id ?? "");
  const [service, setService] = useState("");
  const [month, setMonth] = useState("");
  const [once, setOnce] = useState("");
  const [note, setNote] = useState("");
  const [ownerId, setOwnerId] = useState<string | null>(data.settings.defaultOwnerId ?? me);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const known = SERVICES.find((item) => item.label === service);
  const number = normalizePhone(phone);
  const twin = number ? data.deals.find((deal) => deal.contact.phone && phoneKey(deal.contact.phone) === phoneKey(number)) : undefined;
  async function submit() {
    const [monthCents, onceCents] = [centsFrom(month), centsFrom(once)];
    if (!name.trim()) return "Escreva o nome.";
    if (phone.trim() && !number) return "Confira o WhatsApp: DDD e número.";
    if (monthCents === null || onceCents === null) return "Confira o valor.";
    const result = await act({ action: "criar", contact: { name, phone, business }, channel, stageId, service, monthCents, onceCents, months: known?.months ? Number(known.months) : null, note, ownerId, tagIds });
    if (result.error) return result.error;
    done(String(result.dealId), number ? String(result.contactId) : undefined);
  }
  return (
    <Shell title="Novo lead" action="Cadastrar" close={close} submit={submit} size={720}>
      <div className="ct-cells">
        <Field label="Nome">{(id) => <input id={id} className="vz-input" autoFocus maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
        <Field label="WhatsApp">{(id) => <input id={id} className="vz-input" inputMode="tel" placeholder="(64) 90000-0000" value={phone} onChange={(event) => setPhone(event.target.value)} onBlur={() => { if (number) setPhone(showPhone(number)); }} />}</Field>
        {twin ? <div className="crm-twin" data-wide role="status"><LeadPhoto deal={twin} size={32} /><span>Este WhatsApp já é de <b>{contactTitle(twin.contact)}</b>. Se estiver em aberto, a ficha dela é que abre.</span><button type="button" className="pl-text" onClick={() => { close(); peek(twin.id); }}>Ver lead</button></div> : null}
        <Field label="Negócio" wide>{(id) => <input id={id} className="vz-input" maxLength={120} placeholder="Nome da clínica, pet shop, hotel…" value={business} onChange={(event) => setBusiness(event.target.value)} />}</Field>
        <Field label="De onde veio" wide>{() => (
          <div className="crm-quick"><Picks label="De onde veio" value={channel} choose={setChannel} options={QUICK.map((id) => ({ id, label: channelInfo(id).short, icon: <ChannelMark id={id} size={20} /> }))} />
            <ChannelChoice value={channel} choose={setChannel} buttonClass={QUICK.includes(channel) ? "crm-other" : "crm-other is-on"}>{QUICK.includes(channel) ? <span>Outra</span> : <><ChannelMark id={channel} size={20} /><span>{channelInfo(channel).short}</span></>}</ChannelChoice></div>
        )}</Field>
        <Field label="Etapa">{() => <StageChoice funnel={funnel} value={stageId} choose={setStageId} />}</Field>
        {full ? <Field label="Responsável">{() => <OwnerChoice value={ownerId} choose={setOwnerId} />}</Field> : null}
        <Field label="Serviço de interesse" wide>{() => <ServiceChoice value={service} choose={(next) => { setService(next); const price = SERVICES.find((item) => item.label === next)?.month; if (!month && price) setMonth(moneyText(Number(price) * 100)); }} />}</Field>
        <Field label="Valor por mês">{(id) => <MoneyInput id={id} value={month} change={setMonth} />}</Field>
        <Field label="Valor avulso">{(id) => <MoneyInput id={id} value={once} change={setOnce} />}</Field>
        <Field label="Etiquetas" wide>{() => <div className="crm-tags"><TagChips ids={tagIds} tags={data.tags} /><TagMenu selected={tagIds} toggle={(id, on) => setTagIds((current) => (on ? [...new Set([...current, id])] : current.filter((item) => item !== id)))} /></div>}</Field>
        <Field label="Anotação" wide>{(id) => <textarea id={id} className="mg-writing" rows={2} maxLength={4000} value={note} onChange={(event) => setNote(event.target.value)} />}</Field>
      </div>
    </Shell>
  );
}

export function WinDialog({ deal, close, done }: { deal: CrmDeal; close: () => void; done: (next?: { dealId?: string; funnel?: CrmFunnel; stageName?: string }) => void }) {
  const { act, today } = useCrm();
  const [service, setService] = useState(deal.service ?? "");
  const [month, setMonth] = useState(moneyText(deal.monthCents));
  const [once, setOnce] = useState(moneyText(deal.onceCents));
  const [months, setMonths] = useState(deal.months ? String(deal.months) : "");
  // Quem digita 36 passa pelo 3: o campo não pode virar atalho no meio do caminho.
  const [typing, setTyping] = useState(false);
  const [day, setDay] = useState(today);
  const recompra = deal.funnel === "recorrencia";
  async function submit() {
    const [monthCents, onceCents] = [centsFrom(month), centsFrom(once)];
    if (monthCents === null || onceCents === null) return "Confira o valor.";
    if (!monthCents && !onceCents) return "Informe o valor que foi fechado.";
    const result = await act({ action: "ganhar", dealId: deal.id, service, monthCents, onceCents, months: months ? Number(months) : null, closedOn: day });
    if (result.error) return result.error;
    done({
      dealId: typeof result.nextDealId === "string" ? result.nextDealId : undefined,
      funnel: result.nextFunnel === "recorrencia" || result.nextFunnel === "aquisicao" ? result.nextFunnel : undefined,
      stageName: typeof result.nextStageName === "string" ? result.nextStageName : undefined,
    });
  }
  return (
    <Shell
      title={recompra ? `Nova venda para ${contactTitle(deal.contact)}` : `Vendeu para ${contactTitle(deal.contact)}`}
      intro={recompra ? "Ao confirmar, a recompra entra nos resultados e o cliente volta automaticamente para o Pós-venda." : "Ao confirmar, a venda entra nos resultados e o cliente passa automaticamente para o funil de Recorrência (Pós-venda)."}
      action={recompra ? "Confirmar nova venda" : "Confirmar venda"}
      close={close}
      submit={submit}
    >
      <div className="ct-cells">
        <Field label="Serviço" wide>{() => <ServiceChoice value={service} choose={(next) => { setService(next); const item = SERVICES.find((option) => option.label === next); if (!month && item?.month) setMonth(moneyText(Number(item.month) * 100)); if (!months && item?.months) setMonths(String(item.months)); }} />}</Field>
        <Field label="Valor por mês">{(id) => <MoneyInput id={id} value={month} change={setMonth} />}</Field>
        <Field label="Valor avulso">{(id) => <MoneyInput id={id} value={once} change={setOnce} />}</Field>
        <Field label="Meses de contrato" wide>{(id) => <div className="crm-quick"><Picks label="Meses de contrato" value={typing ? "" : months} choose={(next) => { setTyping(false); setMonths(next); }} options={MONTHS.map((item) => ({ id: String(item), label: `${item} meses` }))} /><input id={id} className="vz-input crm-short" inputMode="numeric" maxLength={3} placeholder="Outro" value={!typing && MONTHS.includes(Number(months)) ? "" : months} onChange={(event) => { setTyping(true); setMonths(event.target.value.replace(/\D/g, "")); }} /></div>}</Field>
        <Field label="Dia da venda" wide>{() => <DayPick value={day} choose={setDay} days={[[today, "Hoje"], [addDays(today, -1), "Ontem"]]} title="Dia da venda" />}</Field>
      </div>
    </Shell>
  );
}

const CHURN_REASONS = ["Encerrou contrato", "Cortou orçamento", "Fechou com outra agência", "Insatisfação com resultado", "Pausou operação", "Vai fazer por conta própria"];
export function LoseDialog({ deal, close, done }: { deal: CrmDeal; close: () => void; done: (next?: { dealId?: string; funnel?: CrmFunnel; stageName?: string }) => void }) {
  const { act, today, data: { settings: { lostReasons } } } = useCrm();
  const invites = invitesAhead(deal, today).length;
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const fromRecurrence = deal.funnel === "recorrencia";
  const options = fromRecurrence ? [...new Set([...CHURN_REASONS, ...lostReasons])] : lostReasons;
  async function submit() {
    if (!reason) return "Escolha o motivo.";
    const result = await act({ action: "perder", dealId: deal.id, reason, note });
    if (result.error) return result.error;
    done({
      dealId: typeof result.nextDealId === "string" ? result.nextDealId : undefined,
      funnel: result.nextFunnel === "recorrencia" || result.nextFunnel === "aquisicao" ? result.nextFunnel : undefined,
      stageName: typeof result.nextStageName === "string" ? result.nextStageName : undefined,
    });
  }
  return (
    <Shell
      title={fromRecurrence ? `Por que ${contactTitle(deal.contact)} saiu da recorrência?` : `Por que não fechou com ${contactTitle(deal.contact)}?`}
      intro={fromRecurrence ? "O cliente sai da Recorrência e volta automaticamente para Reativação no funil de Aquisição." : undefined}
      action={fromRecurrence ? "Registrar perda" : "Marcar como perdido"}
      close={close}
      submit={submit}
    >
      <Picks label="Motivo" value={reason} choose={setReason} options={options.map((item) => ({ id: item, label: item }))} />
      <Field label="Quer contar mais? (opcional)">{(id) => <textarea id={id} className="mg-writing" rows={2} maxLength={600} value={note} onChange={(event) => setNote(event.target.value)} />}</Field>
      {invites ? <p>{invites === 1 ? "A reunião marcada será cancelada" : `As ${invites} reuniões marcadas serão canceladas`} e os convidados recebem o aviso do Google.</p> : null}
    </Shell>
  );
}

/** Dias à mão, e o calendário para o resto. */
export function DayPick({ value, choose, days, title }: { value: string; choose: (day: string) => void; days: [string, string][]; title: string }) {
  const { today } = useCrm();
  const other = !days.some(([day]) => day === value);
  return (
    <div className="crm-quick">
      <Picks label={title} value={value} choose={choose} options={days.map(([id, label]) => ({ id, label }))} />
      <TaskDatePicker title={title} value={value} onChange={(next) => next && choose(next)} className={other ? "crm-other is-on" : "crm-other"}><CalendarDays size={15} /><span>{other ? dayWord(value, today) : "Outro dia"}</span></TaskDatePicker>
    </div>
  );
}
/** Hoje, amanhã, depois e a próxima segunda. */
export function nextDays(today: string): [string, string][] {
  const monday = Array.from({ length: 7 }, (_, index) => addDays(today, index + 1)).find((day) => new Date(`${day}T12:00:00Z`).getUTCDay() === 1)!;
  const list: [string, string][] = [[today, "Hoje"], [addDays(today, 1), "Amanhã"], [addDays(today, 2), dayWord(addDays(today, 2), today).replace(/^./, (letter) => letter.toUpperCase())]];
  return list.some(([day]) => day === monday) ? list : [...list, [monday, "Segunda"]];
}
export const HOURS = ["09:00", "11:00", "14:00", "16:00", "18:00"];
export function HourPick({ value, choose, empty }: { value: string; choose: (time: string) => void; empty?: string }) {
  return (
    <div className="crm-quick">
      <Picks label="Horário" value={value} choose={choose} options={[...(empty ? [{ id: "", label: empty }] : []), ...HOURS.map((id) => ({ id, label: id }))]} />
      <label className="crm-other" data-on={Boolean(value) && !HOURS.includes(value)}><Clock size={15} /><span className="sr-only">Outro horário</span><input type="time" value={value} onChange={(event) => choose(event.target.value)} /></label>
    </div>
  );
}

const PLAIN: Record<CrmActivity["kind"], string> = { whatsapp: "Mandar mensagem", ligacao: "Ligar", reuniao: "Reunião", email: "Mandar e-mail", tarefa: "" };
type StepProps = { deal: CrmDeal; activity?: CrmActivity; day?: string; title?: string; close: () => void; /** Aberto pela Agenda: o evento dele no Google. */ event?: AgendaEvent; changed?: () => void; /** Ir para o lead. Na barra do próprio lead não aparece. */ visit?: () => void };
export function ActivityDialog({ deal, activity, day: startDay, title: startTitle, close, event, changed, visit }: StepProps) {
  const { act, today, data, full, say } = useCrm();
  const [kind, setKind] = useState(activity?.kind ?? (startTitle ? "tarefa" : "whatsapp"));
  const [title, setTitle] = useState(activity?.title ?? startTitle ?? "");
  const [day, setDay] = useState(activity?.dueOn ?? startDay ?? addDays(today, 1));
  const [time, setTime] = useState(activity?.dueTime ?? "");
  const meeting = kind === "reuniao", inGoogle = Boolean(activity?.googleEventId);
  const can = useMeetings(meeting);
  const [minutes, setMinutes] = useState(activity?.minutes || 60);
  const [guests, setGuests] = useState(activity?.guests?.length ? activity.guests.join(", ") : inGoogle ? "" : deal.contact.email ?? "");
  // Quem já tinha salvo com horário e sem o link escolheu assim: não convida sem pedir.
  const [invite, setInvite] = useState(inGoogle || !activity?.dueTime);
  // Sem poder mexer no Google daqui, a reunião que já está lá continua lá.
  const invites = meeting && Boolean(time) && (can ? invite : inGoogle);
  // Vazio enquanto ninguém mexeu: o evento pode chegar do Google com a janela já aberta.
  const [team, setTeam] = useState<boolean>();
  const shares = full && can === true && invites && (!inGoogle || Boolean(event?.editable));
  const stage = data.stages.find((item) => item.id === deal.stageId);
  const ideas = [...suggestions(stage), { kind: "whatsapp" as const, title: "Retomar a conversa" }, { kind: "reuniao" as const, title: "Reunião de apresentação" }, { kind: "ligacao" as const, title: "Ligar" }];
  const fits = [...new Set(ideas.filter((item) => item.kind === kind).map((item) => item.title))];
  async function submit() {
    if (!title.trim() && !PLAIN[kind]) return "Escreva o que precisa ser feito.";
    const wrong = meeting && wrongGuest(guests);
    if (wrong) return wrong;
    const list = readGuests(guests).guests;
    const result = await act({ action: "atividade", activityId: activity?.id, dealId: deal.id, kind, title: title.trim() || PLAIN[kind], dueOn: day, dueTime: time || null, ...(meeting ? { meeting: { minutes, guests: list, invite: invites, ...(shares && team !== undefined && team !== Boolean(event?.team) ? { team } : {}) } } : {}) });
    if (result.error) return result.error;
    changed?.();
    if (invites && !inGoogle) say(list.length ? "Reunião marcada e convite enviado" : "Reunião marcada com link do Meet");
    close();
  }
  async function finish(body: Record<string, unknown>, done: string, undo?: () => void) {
    const { error } = await act(body);
    if (error) return say(error);
    say(done, undo);
    changed?.();
    close();
  }
  return (
    <Shell title={!activity ? "Próximo passo" : visit ? kindLabel(activity.kind) : "Mudar próximo passo"} intro={visit ? undefined : contactTitle(deal.contact)} action={invites && !inGoogle && guests.trim() ? "Salvar e convidar" : "Salvar"} close={close} submit={submit} size={720}
      foot={activity ? <div className="crm-stepfoot"><RemoveButton sure={inGoogle && activity.guests?.length ? "Apagar e avisar os convidados" : "Apagar mesmo"} remove={() => finish({ action: "apagarAtividade", activityId: activity.id }, "Apagado")} /><button type="button" className="pl-text" onClick={() => void finish({ action: "concluir", activityId: activity.id }, "Feito", () => void act({ action: "concluir", activityId: activity.id, done: false }))}><CompletionMark done={false} filled /> Concluir</button></div> : null}>
      {visit ? <button type="button" className="crm-evlead" onClick={visit}><LeadPhoto deal={deal} size={36} /><span className="crm-evname"><strong>{contactTitle(deal.contact)}</strong><small>{stage?.name}</small></span><b>Ver lead</b><ChevronRight size={16} /></button> : null}
      <EventLinks meet={activity?.meetUrl} link={event?.link} />
      <div className="ct-cells">
        <Field label="Tipo" wide>{() => <Picks label="Tipo" value={kind} choose={(next) => { if (fits.includes(title)) setTitle(""); setKind(next); }} options={ACTIVITIES.map((item) => ({ ...item, icon: <KindIcon kind={item.id} size={15} />, look: kindColor(item.id) }))} />}</Field>
        <Field label="O que fazer" wide>{(id) => <>{fits.length ? <Picks label="Sugestões" value={title} choose={setTitle} options={fits.map((item) => ({ id: item, label: item }))} /> : null}<input id={id} className="vz-input" maxLength={160} placeholder={PLAIN[kind] ? "Ou escreva outro" : "Ex.: preparar a proposta"} value={title} onChange={(event) => setTitle(event.target.value)} /></>}</Field>
        <Field label="Dia" wide>{() => <DayPick title="Dia" value={day} choose={setDay} days={nextDays(today)} />}</Field>
        <Field label="Horário" wide>{() => <><HourPick value={time} choose={setTime} empty="Sem hora" /><TakenHours deal={deal} day={day} time={time} kind={kind} step={activity} minutes={minutes} /></>}</Field>
        {meeting ? <MeetingFields minutes={minutes} setMinutes={setMinutes} guests={guests} setGuests={setGuests} can={can} client>{can ? <InviteSwitch time={time} guests={guests} checked={invite} change={setInvite} made={inGoogle} /> : null}{shares ? <SwitchLine label="Toda a equipe vê" hint="Aparece na Agenda do CRM de todos." checked={team ?? Boolean(event?.team)} change={setTeam} /> : null}</MeetingFields> : null}
      </div>
    </Shell>
  );
}
