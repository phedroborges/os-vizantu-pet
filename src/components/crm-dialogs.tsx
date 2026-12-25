"use client";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { ChannelChoice, Field, MoneyInput, moneyText, SERVICES, ServiceChoice, StageChoice, type Act } from "@/components/crm-parts";
import { TaskDatePicker } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { daysAdd } from "@/lib/finance/calculations";
import { todayIso } from "@/lib/dates";
import { ACTIVITIES, centsFrom, contactTitle } from "@/lib/crm/figures";
import { showPhone, normalizePhone } from "@/lib/crm/phone";
import type { CrmActivity, CrmChat, CrmData, CrmDeal } from "@/lib/crm/types";

function Shell({ title, intro, action, busyLabel = "Salvando…", close, submit, children, wide }: { title: string; intro?: string; action: string; busyLabel?: string; close: () => void; submit: () => Promise<string | undefined>; children: ReactNode; wide?: boolean }) {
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
      <DialogContent className={"os-create pl-dialog rl-dialog ct-dialog fn-dialog crm-dialog " + (wide ? "!max-w-[720px]" : "!max-w-[520px]")}>
        <DialogTitle>{title}</DialogTitle>
        {intro ? <p>{intro}</p> : null}
        <form onSubmit={send}>
          {children}
          {problem ? <p role="alert">{problem}</p> : null}
          <footer>
            <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
            <button type="submit" className="os-new" disabled={busy}>{busy ? busyLabel : action}</button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NewLead({ data, chat, act, close, done }: { data: CrmData; chat?: CrmChat; act: Act; close: () => void; done: (dealId: string) => void }) {
  const [name, setName] = useState(chat?.name ?? "");
  const [phone, setPhone] = useState(showPhone(chat?.phone));
  const [business, setBusiness] = useState("");
  const [channel, setChannel] = useState(chat?.ad ? "meta_ads" : chat ? "whatsapp" : "indicacao");
  const [stageId, setStageId] = useState(data.stages[chat ? 1 : 0]?.id ?? data.stages[0]?.id ?? "");
  const [service, setService] = useState("");
  const [month, setMonth] = useState("");
  const [once, setOnce] = useState("");
  const [note, setNote] = useState("");
  const known = SERVICES.find((item) => item.label === service);
  async function submit() {
    const [monthCents, onceCents] = [centsFrom(month), centsFrom(once)];
    if (!name.trim()) return "Escreva o nome.";
    if (phone.trim() && !normalizePhone(phone)) return "Confira o WhatsApp: DDD e número.";
    if (monthCents === null || onceCents === null) return "Confira o valor.";
    const result = await act({ action: "criar", chatId: chat?.id, contact: { name, phone, business }, channel, stageId, service, monthCents, onceCents, months: known?.months ? Number(known.months) : null, note });
    if (result.error) return result.error;
    done(String(result.dealId));
  }
  return (
    <Shell title={chat ? "Cadastrar lead" : "Novo lead"} intro={chat ? "A conversa fica ligada a ele." : undefined} action="Cadastrar" close={close} submit={submit} wide>
      <div className="ct-cells">
        <Field label="Nome">{(id) => <input id={id} className="vz-input" autoFocus maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
        <Field label="WhatsApp">{(id) => <input id={id} className="vz-input" inputMode="tel" placeholder="(64) 90000-0000" value={phone} onChange={(event) => setPhone(event.target.value)} onBlur={() => { const next = phone.trim() && normalizePhone(phone); if (next) setPhone(showPhone(next)); }} />}</Field>
        <Field label="Negócio" wide>{(id) => <input id={id} className="vz-input" maxLength={120} placeholder="Nome da clínica, pet shop, hotel…" value={business} onChange={(event) => setBusiness(event.target.value)} />}</Field>
        <Field label="De onde veio">{() => <ChannelChoice value={channel} choose={setChannel} />}</Field>
        <Field label="Etapa">{() => <StageChoice stages={data.stages} value={stageId} choose={setStageId} />}</Field>
        <Field label="Serviço de interesse" wide>{() => <ServiceChoice value={service} choose={(next) => { setService(next); const price = SERVICES.find((item) => item.label === next)?.month; if (!month && price) setMonth(moneyText(Number(price) * 100)); }} />}</Field>
        <Field label="Valor por mês">{(id) => <MoneyInput id={id} value={month} change={setMonth} />}</Field>
        <Field label="Valor avulso">{(id) => <MoneyInput id={id} value={once} change={setOnce} />}</Field>
        <Field label="Anotação" wide>{(id) => <textarea id={id} className="mg-writing" rows={2} maxLength={4000} value={note} onChange={(event) => setNote(event.target.value)} />}</Field>
      </div>
    </Shell>
  );
}

export function WinDialog({ deal, act, close, done }: { deal: CrmDeal; act: Act; close: () => void; done: () => void }) {
  const [service, setService] = useState(deal.service ?? "");
  const [month, setMonth] = useState(moneyText(deal.monthCents));
  const [once, setOnce] = useState(moneyText(deal.onceCents));
  const [months, setMonths] = useState(deal.months ? String(deal.months) : "");
  const [day, setDay] = useState(todayIso());
  async function submit() {
    const [monthCents, onceCents] = [centsFrom(month), centsFrom(once)];
    if (monthCents === null || onceCents === null) return "Confira o valor.";
    if (!monthCents && !onceCents) return "Informe o valor que foi fechado.";
    const result = await act({ action: "ganhar", dealId: deal.id, service, monthCents, onceCents, months: months ? Number(months) : null, closedOn: day });
    if (result.error) return result.error;
    done();
  }
  return (
    <Shell title={`Vendeu para ${contactTitle(deal.contact)}`} intro="Confira o que foi fechado. É este valor que entra nos resultados." action="Confirmar venda" close={close} submit={submit}>
      <div className="ct-cells">
        <Field label="Serviço" wide>{() => <ServiceChoice value={service} choose={(next) => { setService(next); const item = SERVICES.find((option) => option.label === next); if (!month && item?.month) setMonth(moneyText(Number(item.month) * 100)); if (!months && item?.months) setMonths(item.months); }} />}</Field>
        <Field label="Valor por mês">{(id) => <MoneyInput id={id} value={month} change={setMonth} />}</Field>
        <Field label="Meses de contrato">{(id) => <input id={id} className="vz-input" inputMode="numeric" maxLength={3} value={months} onChange={(event) => setMonths(event.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Valor avulso">{(id) => <MoneyInput id={id} value={once} change={setOnce} />}</Field>
        <Field label="Dia da venda">{() => <TaskDatePicker title="Dia da venda" value={day} onChange={(next) => next && setDay(next)} />}</Field>
      </div>
    </Shell>
  );
}

export function LoseDialog({ deal, reasons, act, close, done }: { deal: CrmDeal; reasons: string[]; act: Act; close: () => void; done: () => void }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  async function submit() {
    if (!reason) return "Escolha o motivo.";
    const result = await act({ action: "perder", dealId: deal.id, reason, note });
    if (result.error) return result.error;
    done();
  }
  return (
    <Shell title={`Por que não fechou com ${contactTitle(deal.contact)}?`} action="Marcar como perdido" close={close} submit={submit}>
      <div className="crm-reasons" role="group" aria-label="Motivo">
        {reasons.map((item) => <button type="button" key={item} aria-pressed={reason === item} onClick={() => setReason(item)}>{item}</button>)}
      </div>
      <Field label="Quer contar mais? (opcional)">{(id) => <textarea id={id} className="mg-writing" rows={2} maxLength={600} value={note} onChange={(event) => setNote(event.target.value)} />}</Field>
    </Shell>
  );
}

export function ActivityDialog({ deal, activity, act, close }: { deal: CrmDeal; activity?: CrmActivity; act: Act; close: () => void }) {
  const today = todayIso();
  const [kind, setKind] = useState(activity?.kind ?? "whatsapp");
  const [title, setTitle] = useState(activity?.title ?? "");
  const [day, setDay] = useState(activity?.dueOn ?? daysAdd(today, 1));
  const [time, setTime] = useState(activity?.dueTime ?? "");
  const suggestion = { whatsapp: "Mandar mensagem", ligacao: "Ligar", reuniao: "Reunião", email: "Mandar e-mail", tarefa: "" }[kind];
  async function submit() {
    if (!title.trim() && !suggestion) return "Escreva o que precisa ser feito.";
    const result = await act({ action: "atividade", activityId: activity?.id, dealId: deal.id, kind, title: title.trim() || suggestion, dueOn: day, dueTime: time || null });
    if (result.error) return result.error;
    close();
  }
  return (
    <Shell title={activity ? "Mudar próximo passo" : "Próximo passo"} intro={contactTitle(deal.contact)} action="Salvar" close={close} submit={submit}>
      <div className="crm-reasons" role="group" aria-label="Tipo">
        {ACTIVITIES.map((item) => <button type="button" key={item.id} aria-pressed={kind === item.id} onClick={() => setKind(item.id)}>{item.label}</button>)}
      </div>
      <div className="ct-cells">
        <Field label="O que fazer" wide>{(id) => <input id={id} className="vz-input" autoFocus maxLength={160} placeholder={suggestion || "Ex.: preparar a proposta"} value={title} onChange={(event) => setTitle(event.target.value)} />}</Field>
        <Field label="Dia">{() => <TaskDatePicker title="Dia" value={day} onChange={(next) => next && setDay(next)} />}</Field>
        <Field label="Horário (opcional)">{(id) => <input id={id} className="vz-input" type="time" value={time} onChange={(event) => setTime(event.target.value)} />}</Field>
      </div>
    </Shell>
  );
}

type Draft = { key: string; id?: string; name: string; chance: string; stale: string };
export function FunnelDialog({ data, act, close }: { data: CrmData; act: Act; close: () => void }) {
  const [stages, setStages] = useState<Draft[]>(data.stages.map((stage) => ({ key: stage.id, id: stage.id, name: stage.name, chance: String(stage.chance), stale: stage.staleDays ? String(stage.staleDays) : "" })));
  const [reasons, setReasons] = useState(data.settings.lostReasons.join("\n"));
  const [goal, setGoal] = useState(moneyText(data.settings.goalCents));
  const patch = (key: string, next: Partial<Draft>) => setStages((current) => current.map((item) => (item.key === key ? { ...item, ...next } : item)));
  const move = (index: number, to: number) => setStages((current) => { const next = [...current]; next.splice(to, 0, ...next.splice(index, 1)); return next; });
  const leads = (id?: string) => data.deals.filter((deal) => deal.stageId === id && deal.status === "aberto").length;
  async function submit() {
    const goalCents = centsFrom(goal);
    if (goalCents === null) return "Confira a meta do mês.";
    const result = await act({ action: "funil", stages: stages.map((item) => ({ id: item.id, name: item.name, chance: Number(item.chance || 0), staleDays: item.stale ? Number(item.stale) : null })), lostReasons: reasons.split("\n"), goalCents });
    if (result.error) return result.error;
    close();
  }
  const gone = data.stages.filter((stage) => !stages.some((item) => item.id === stage.id) && leads(stage.id));
  return (
    <Shell title="Ajustar funil" intro="A chance entra na previsão de vendas. Os dias dizem quando um lead sem resposta passa a contar como parado." action="Salvar funil" close={close} submit={submit} wide>
      <div className="crm-stages">
        <div aria-hidden="true"><span>Etapa</span><span>Chance</span><span>Parado após</span></div>
        {stages.map((stage, index) => (
          <div key={stage.key}>
            <input className="vz-input" aria-label={`Nome da etapa ${index + 1}`} maxLength={40} value={stage.name} onChange={(event) => patch(stage.key, { name: event.target.value })} />
            <label><input className="vz-input" aria-label={`Chance de ${stage.name}`} inputMode="numeric" maxLength={3} value={stage.chance} onChange={(event) => patch(stage.key, { chance: event.target.value.replace(/\D/g, "") })} /><i>%</i></label>
            <label><input className="vz-input" aria-label={`Dias parado em ${stage.name}`} inputMode="numeric" maxLength={3} value={stage.stale} onChange={(event) => patch(stage.key, { stale: event.target.value.replace(/\D/g, "") })} /><i>dias</i></label>
            <span>
              <button type="button" aria-label={`Subir ${stage.name}`} disabled={!index} onClick={() => move(index, index - 1)}><ArrowUp size={15} /></button>
              <button type="button" aria-label={`Descer ${stage.name}`} disabled={index === stages.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={15} /></button>
              <button type="button" aria-label={`Tirar ${stage.name}`} disabled={stages.length <= 2} onClick={() => setStages((current) => current.filter((item) => item.key !== stage.key))}><Trash2 size={15} /></button>
            </span>
          </div>
        ))}
        {stages.length < 12 ? <button type="button" className="pl-text" onClick={() => setStages((current) => [...current, { key: crypto.randomUUID(), name: "", chance: "50", stale: "5" }])}><Plus size={15} /> Nova etapa</button> : null}
      </div>
      {gone.length ? <p>{gone.map((stage) => stage.name).join(" e ")}: os leads que estão ali vão para a etapa que ficar no lugar.</p> : null}
      <div className="ct-cells">
        <Field label="Meta de vendas novas no mês" hint="Soma o valor mensal e o avulso do que fechar.">{(id) => <MoneyInput id={id} value={goal} change={setGoal} />}</Field>
        <Field label="Motivos de perda" hint="Um por linha." wide>{(id) => <textarea id={id} className="mg-writing" rows={6} value={reasons} onChange={(event) => setReasons(event.target.value)} />}</Field>
      </div>
    </Shell>
  );
}
