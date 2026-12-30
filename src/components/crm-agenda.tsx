"use client";
// A agenda do CRM no mesmo calendário das tarefas e dos planos: próximos passos,
// mensagens agendadas, vendas que devem fechar e os eventos do Google de cada um.
import { CalendarClock, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, ChevronUp, HandCoins, Plus, UsersRound } from "lucide-react";
import { CompletionMark } from "@/components/project-controls";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clashAfterMove } from "@/components/crm-busy";
import { useCrm } from "@/components/crm-context";
import { ActivityDialog } from "@/components/crm-dialogs";
import { KindIcon, KindMark, kindLabel } from "@/components/crm-icons";
import { EventDialog, eventHours, GoogleNotice, MeetingDialog, useGoogleEvents } from "@/components/crm-meeting";
import { clock, dealWorth, LeadPhoto, Owner, stepWhen } from "@/components/crm-parts";
import { calendarDates, showToday } from "@/components/plan-calendar";
import { ChoiceList, MenuTitle } from "@/components/task-options";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button, Count, IconButton } from "@/components/vz";
import { daysOf, type AgendaEvent } from "@/lib/crm/agenda";
import { fitDay } from "@/lib/crm/agenda-day";
import { stepMinutes } from "@/lib/crm/busy";
import { contactTitle, openActivities } from "@/lib/crm/figures";
import type { ActivityKind, CrmActivity, CrmDeal, CrmScheduled } from "@/lib/crm/types";
import { currentMonthKey, isoDateInSaoPaulo, monthLabel, moveMonth } from "@/lib/dates";
import { responseError } from "@/lib/request-error";
import { jsonBody } from "@/lib/send-request";

type Item = { id: string; day: string; time: string; title: string; label: string; icon: ReactNode; tone: string; deal?: CrmDeal; who: string; late: boolean; /** A que horas a reunião termina, e se a equipe toda vê. */ until?: string; team?: boolean } & ({ type: "passo"; step: CrmActivity } | { type: "mensagem"; message: CrmScheduled } | { type: "venda" } | { type: "google"; event: AgendaEvent });
const TONES: Record<ActivityKind, string> = { whatsapp: "green", ligacao: "blue", reuniao: "violet", email: "amber", tarefa: "slate" };
const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const VIEWS = [{ id: "tudo", label: "Tudo" }, { id: "passo", label: "Próximos passos" }, { id: "mensagem", label: "Mensagens" }, { id: "venda", label: "Vendas previstas" }, { id: "google", label: "Google Agenda" }] as const;

/** Só a reunião tem hora de terminar. */
const stepEnd = ({ kind, dueOn, dueTime, minutes }: CrmActivity) => (kind === "reuniao" && dueTime ? clock(new Date(Date.parse(`${dueOn}T${dueTime}:00-03:00`) + stepMinutes(kind, minutes) * 60_000).toISOString()) : undefined);
const gone = (date: Date) => date.getTime() < Date.now();

export function CrmAgenda() {
  const { data, today, me, full, members, act, say, peek, talk, schedule, request, reload } = useCrm();
  const [month, setMonth] = useState(currentMonthKey());
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("tudo");
  const [mine, setMine] = useState(false);
  const [drag, setDrag] = useState<Item | null>(null);
  const [drop, setDrop] = useState("");
  const [dayOpen, setDayOpen] = useState("");
  const [adding, setAdding] = useState("");
  const [todayClick, goToday] = useState(0);
  /** No celular a agenda começa em hoje; os dias que passaram ficam a um toque. */
  const [older, setOlder] = useState(false);
  const [event, setEvent] = useState<AgendaEvent | null>(null);
  const [opened, setOpened] = useState<{ deal: CrmDeal; step: CrmActivity } | null>(null);
  const [meeting, setMeeting] = useState<{ day?: string } | null>(null);
  // As reuniões que o CRM já mostra: o evento delas no Google não aparece duas vezes.
  const known = useMemo(() => data.deals.flatMap((deal) => deal.activities.flatMap((step) => step.googleEventId ?? [])).sort().join(" "), [data.deals]);
  const { answer, refresh } = useGoogleEvents(month, known);
  const box = useRef<HTMLDivElement>(null);
  const open = data.deals.filter((deal) => deal.status === "aberto" && (!mine || deal.ownerId === me));
  const items = useMemo(() => {
    const deals = data.deals.filter((deal) => !mine || deal.ownerId === me);
    const shared = new Set(answer?.events.flatMap((item) => (item.team ? item.id : [])));
    const list: Item[] = deals.flatMap((deal) => openActivities(deal).map((step): Item => ({ type: "passo", id: step.id, step, day: step.dueOn, time: step.dueTime ?? "", title: step.title, label: kindLabel(step.kind), icon: <KindIcon kind={step.kind} size={10} />, tone: TONES[step.kind], deal, who: contactTitle(deal.contact), late: step.dueOn < today, until: stepEnd(step), team: Boolean(step.googleEventId && shared.has(step.googleEventId)) })));
    for (const message of data.scheduled) {
      const deal = data.deals.find((item) => item.chat?.id === message.chatId);
      if (mine && deal?.ownerId !== me) continue;
      list.push({ type: "mensagem", id: message.id, message, day: isoDateInSaoPaulo(Date.parse(message.sendAt)), time: clock(message.sendAt), title: message.text, label: message.state === "falhou" ? "Não saiu" : "Mensagem agendada", icon: <CalendarClock size={10} />, tone: message.state === "falhou" ? "red" : "green", deal, who: deal ? contactTitle(deal.contact) : "Conversa", late: message.state === "falhou" });
    }
    for (const deal of deals) if (deal.status === "aberto" && deal.expectedOn) list.push({ type: "venda", id: `venda-${deal.id}`, day: deal.expectedOn, time: "", title: `Fechar${dealWorth(deal) ? ` ${dealWorth(deal)}` : " a venda"}`, label: "Venda prevista", icon: <HandCoins size={10} />, tone: "amber", deal, who: contactTitle(deal.contact), late: deal.expectedOn < today });
    // Só some o que já está no cartão ao lado. Reunião concluída continua como evento.
    const shown = new Set(view === "google" ? [] : list.map((item) => item.type === "passo" && item.step.googleEventId));
    for (const found of answer?.events ?? []) if (!shown.has(found.id)) for (const day of daysOf(found)) list.push({ type: "google", id: `${found.id} ${day}`, event: found, day, time: found.allDay ? "00" : clock(found.from), title: found.title, label: "Google Agenda", icon: null, tone: "slate", who: "", late: false });
    return list.filter((item) => view === "tudo" || item.type === view).sort((a, b) => (a.day + (a.time || "99")).localeCompare(b.day + (b.time || "99")));
  }, [data.deals, data.scheduled, answer, mine, me, today, view]);
  const late = items.filter((item) => item.late && item.type === "passo");
  const inMonth = items.filter((item) => item.day.startsWith(month));
  const folded = !older && month === currentMonthKey();
  useLayoutEffect(() => {
    if (todayClick) showToday(box.current);
  }, [todayClick]);

  // Clicar abre o próprio compromisso, para mudar. O lead fica a um clique, dentro dele.
  function showEvent(found: AgendaEvent) {
    for (const deal of data.deals) for (const step of openActivities(deal)) if (step.googleEventId === found.id) return setOpened({ deal, step });
    setEvent(found);
  }
  const show = (item: Item) => (item.type === "google" ? showEvent(item.event) : item.type === "passo" ? setOpened({ deal: item.deal!, step: item.step }) : item.type === "mensagem" ? talk(item.message.chatId) : item.deal && peek(item.deal.id));
  async function move(item: Item, day: string) {
    if (item.day === day || item.type === "google") return;
    if (item.type === "mensagem") {
      const sendAt = new Date(`${day}T${item.time}:00-03:00`);
      if (gone(sendAt)) return say("Esse horário já passou. Escolha outro dia.");
      const response = await request(`/api/crm/conversas/${item.message.chatId}`, jsonBody("POST", { action: "agendar", scheduledId: item.message.id, text: item.message.text, sendAt: sendAt.toISOString(), unlessReply: item.message.unlessReply })).catch(() => null);
      say(!response ? "Sem conexão. A mensagem ficou no dia de antes." : response.ok ? "Mensagem mudou de dia" : await responseError(response, "mudar o dia"));
      return void reload().catch(() => undefined);
    }
    const { error, warning } = item.type === "venda" ? await act({ action: "editarNegocio", dealId: item.deal!.id, patch: { expectedOn: day } })
      : await act({ action: "atividade", activityId: item.step.id, dealId: item.deal!.id, kind: item.step.kind, title: item.step.title, dueOn: day, dueTime: item.step.dueTime });
    say(error ?? `${item.title} mudou de dia`);
    if (error || warning || item.type !== "passo") return;
    const clash = await clashAfterMove({ data, me, members, request }, item.deal!, item.step, day);
    if (clash) say(`${item.title} mudou de dia. ${clash}`);
  }
  const endDrag = () => { setDrag(null); setDrop(""); setDayOpen(""); };
  const grab = (item: Item) => ({ draggable: true, onDragStart: (event: React.DragEvent) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.id); setDrag(item); }, onDragEnd: endDrag });
  // No menu do dia, o navegador fotografa a linha antes de o menu sair da frente.
  const pull = (item: Item) => ({ ...grab(item), title: "Arraste para mudar o dia", onDragStart: (event: React.DragEvent) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.id); setTimeout(() => setDrag(item)); } });

  return (
    <div className="os-tasks crm-agenda">
      <div className="crm-tools">
        <div className="os-segment" role="group" aria-label="Mostrar">{VIEWS.map((item) => <button type="button" key={item.id} aria-pressed={view === item.id} onClick={() => setView(item.id)}>{item.label}</button>)}</div>
        {full ? <button type="button" className="pc-select crm-mine" aria-pressed={mine} data-on={mine} onClick={() => setMine(!mine)}>Só os meus</button> : null}
        <button type="button" className="pc-manage crm-newmeet" onClick={() => setMeeting({})}><CalendarPlus size={16} /> Nova reunião</button>
      </div>
      <GoogleNotice answer={answer} />
      {late.length ? (
        <section className="crm-late" aria-label="Atrasados">
          <h2>{late.length === 1 ? "1 passo atrasado" : `${late.length} passos atrasados`}<small>Conclua, ou arraste para um dia</small></h2>
          <ul>{late.map((item) => item.type === "passo" ? (
            <li key={item.id} {...grab(item)}>
              <button type="button" className="crm-check" aria-label={`Concluir ${item.title}`} title="Feito" onClick={async () => { const { error } = await act({ action: "concluir", activityId: item.id }); say(error ?? "Feito", error ? undefined : () => void act({ action: "concluir", activityId: item.id, done: false })); }}><CompletionMark done={false} filled /></button>
              <button type="button" onClick={() => show(item)}><LeadPhoto deal={item.deal!} size={28} /><span><strong>{item.title}</strong><small>{item.who} · {stepWhen(item.step, today)}</small></span></button>
            </li>
          ) : null)}</ul>
        </section>
      ) : null}
      <section className="vz-cal task-calendar" aria-label={`Agenda de ${monthLabel(month)}`}>
        <div className="vz-cal__head">
          <div className="calendar-month-title"><strong className="vz-cal__month">{monthLabel(month)}</strong><Count>{inMonth.length === 1 ? "1 compromisso" : `${inMonth.length} compromissos`}</Count></div>
          <div className="vz-cal__nav">
            <IconButton size="sm" aria-label="Mês anterior" onClick={() => setMonth(moveMonth(month, -1))}><ChevronLeft size={14} /></IconButton>
            <Button variant="ghost" size="sm" onClick={() => { setMonth(currentMonthKey()); goToday((count) => count + 1); }}>Hoje</Button>
            <IconButton size="sm" aria-label="Próximo mês" onClick={() => setMonth(moveMonth(month, 1))}><ChevronRight size={14} /></IconButton>
          </div>
        </div>
        <div className="calendar-scroll" ref={box}>
          <div className="vz-cal__weekdays">{["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((day) => <span key={day}>{day}</span>)}</div>
          {inMonth.some((item) => !folded || item.day >= today) ? null : <div className="calendar-mobile-empty">{inMonth.length ? "Nada marcado de hoje em diante." : "Nada marcado neste mês."}</div>}
          {folded && inMonth.some((item) => item.day < today) ? <button type="button" className="crm-pastdays" onClick={() => setOlder(true)}><ChevronUp size={15} /> Dias que já passaram</button> : null}
          <div className="vz-cal__grid" data-from-today={folded}>
            {calendarDates(month).map((cell) => {
              const list = cell.outside ? [] : items.filter((item) => item.day === cell.iso);
              const date = new Date(`${cell.iso}T12:00:00`);
              const name = date.toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
              const past = cell.iso < today;
              const { shown, more } = fitDay(list, (item) => (item.type !== "google" ? "crm" : item.event.team ? "equipe" : "pessoal"));
              return (
                <div key={cell.iso} className={`vz-cal__day${cell.outside ? " vz-cal__day--out" : ""}${list.length ? " vz-cal__day--has-tasks" : ""}${cell.iso === today ? " vz-cal__day--today" : past ? " vz-cal__day--past" : ""}${drop === cell.iso ? " vz-cal__day--drop" : ""}`}
                  onDragOver={(event) => { if (drag && !cell.outside && !past) { event.preventDefault(); setDrop(cell.iso); } }} onDragLeave={() => setDrop((now) => (now === cell.iso ? "" : now))} onDrop={(event) => { event.preventDefault(); if (drag && !cell.outside && !past) void move(drag, cell.iso); endDrag(); }}>
                  <span className="vz-cal__daynum">{cell.day}<small>{WEEK[date.getDay()]}</small></span>
                  {cell.outside || past ? null : (
                    <Popover open={adding === cell.iso} onOpenChange={(next) => setAdding(next ? cell.iso : "")}>
                      <PopoverTrigger className="task-cal-add" title={`Marcar em ${name}`} aria-label={`Marcar em ${name}`}><Plus size={14} /></PopoverTrigger>
                      <PopoverContent align="center" className="choice-popup !p-0 !gap-0"><MenuTitle title={`Marcar em ${name} com`} close={() => setAdding("")} /><ChoiceList title="Lead" options={[{ id: "", label: "Nova reunião", hint: "Com link do Meet e convite", icon: <i><CalendarPlus size={16} /></i> }, ...open.map((deal) => ({ id: deal.id, label: contactTitle(deal.contact), hint: data.stages.find((stage) => stage.id === deal.stageId)?.name, icon: <LeadPhoto deal={deal} size={28} /> }))]} selected={[]} choose={(id) => { setAdding(""); if (!id) return setMeeting({ day: cell.iso }); schedule(open.find((deal) => deal.id === id)!, cell.iso); }} /></PopoverContent>
                    </Popover>
                  )}
                  {shown.map((item) => item.type === "google" ? (
                    <button type="button" key={item.id} className="crm-gline" data-team={item.event.team} title={`${item.title} · ${eventHours(item.event)}${item.event.team ? " · toda a equipe" : ""}`} onClick={() => show(item)}>
                      {item.event.team ? <UsersRound size={12} aria-label="Toda a equipe" /> : <i aria-hidden />}{item.event.allDay ? null : <time>{item.time}</time>}<b>{item.title}</b>
                    </button>
                  ) : (
                    <button type="button" key={item.id} className={`vz-cal-card vz-cal-card--${item.tone}`} title={`${item.title} · ${item.who}`} data-late={item.late} {...grab(item)} onClick={() => show(item)}>
                      <span className="task-cal-project">{item.deal ? <LeadPhoto deal={item.deal} size={18} /> : null}<b>{item.who}</b>{item.deal?.ownerId ? <span className="calendar-card-avatar"><Owner id={item.deal.ownerId} size={19} /></span> : null}</span>
                      {item.late ? <span className="calendar-late-mark" title="Em atraso">Em atraso</span> : null}
                      <span className="vz-cal-card__title">{item.title}</span>
                      <div className="calendar-badges"><span className={`vz-minitag vz-minitag--${item.tone}`}>{item.icon}{item.label}</span>{item.time ? <span className="vz-minitag vz-minitag--outline">{item.time}{item.until ? <span className="crm-until">–{item.until}</span> : null}</span> : null}{item.team ? <UsersRound size={13} aria-label="Toda a equipe vê" /> : null}</div>
                    </button>
                  ))}
                  {more ? (
                    <Popover open={dayOpen === cell.iso} onOpenChange={(next) => setDayOpen(next ? cell.iso : "")}>
                      <PopoverTrigger className="task-cal-more">+ {more}</PopoverTrigger>
                      <PopoverContent align="center" data-away={!!drag} className="choice-popup day-options !p-0 !gap-0"><MenuTitle title={name} close={() => setDayOpen("")} /><ChoiceList title="Compromisso" search={list.length > 6} options={list.map((item) => ({ id: item.id, label: item.title, drag: item.type === "google" ? undefined : pull(item), hint: item.type === "google" ? eventHours(item.event) : [item.who, item.time].filter(Boolean).join(" · "), icon: item.type === "google" ? <i>{item.event.team ? <UsersRound size={16} /> : <CalendarDays size={16} />}</i> : item.type === "passo" ? <KindMark kind={item.step.kind} size={27} /> : <i>{item.type === "venda" ? <HandCoins size={16} /> : <CalendarClock size={16} />}</i> }))} selected={[]} choose={(id) => { setDayOpen(""); show(list.find((item) => item.id === id)!); }} /></PopoverContent>
                    </Popover>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
        <div className="vz-cal__legend">{[["green", "WhatsApp"], ["blue", "Ligação"], ["violet", "Reunião"], ["amber", "E-mail e venda prevista"], ["slate", "Tarefa"]].map(([tone, label]) => <span key={tone}><i className={`vz-dot vz-dot--${tone}`} />{label}</span>)}{answer?.connected ? <span><i className="crm-gring" />Seu Google</span> : null}<span className="crm-gteam"><UsersRound size={13} />Toda a equipe</span></div>
      </section>
      {event ? <EventDialog key={event.id} event={event} close={() => setEvent(null)} changed={refresh} /> : null}
      {opened ? <ActivityDialog key={opened.step.id} deal={opened.deal} activity={opened.step} event={answer?.events.find((item) => item.id === opened.step.googleEventId)} close={() => setOpened(null)} changed={refresh} visit={() => { setOpened(null); peek(opened.deal.id); }} /> : null}
      {meeting ? <MeetingDialog day={meeting.day} close={() => setMeeting(null)} done={() => { setMeeting(null); refresh(); }} /> : null}
    </div>
  );
}
