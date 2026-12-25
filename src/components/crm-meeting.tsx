"use client";
// Os eventos do Google na Agenda do CRM: buscar, abrir um deles e marcar reunião com
// link do Meet e convite.
import { ExternalLink, Trash2, UsersRound, Video } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { TakenHours } from "@/components/crm-busy";
import { useCrm } from "@/components/crm-context";
import { DayPick, HourPick, nextDays, Shell } from "@/components/crm-dialogs";
import { clock, dayWord, Field, LeadPhoto, Picks } from "@/components/crm-parts";
import { CopyButton } from "@/components/copy-button";
import type { AgendaState } from "@/components/google-agenda";
import { SingleChoice } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/whatsapp-parts";
import { daysOf, readGuests, type AgendaAnswer, type AgendaEvent, type Guest } from "@/lib/crm/agenda";
import { contactTitle } from "@/lib/crm/figures";
import { addDays } from "@/lib/plan-schedule";
import { responseError } from "@/lib/request-error";
import { jsonBody } from "@/lib/send-request";

const EVENTS = "/api/google/agenda/eventos";
export const CONNECT = "/api/google/connect?para=agenda";
const AGAIN_MS = 120_000;

/** Os eventos do mês. Busca de novo a cada 2 minutos e quando uma reunião do CRM muda (`known`). */
export function useGoogleEvents(month: string, known: string) {
  const { request, reload } = useCrm();
  const [answer, setAnswer] = useState<AgendaAnswer & { month: string }>();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let current = true;
    const load = async () => {
      const response = await request(`${EVENTS}?mes=${month}`).catch(() => null);
      const next: AgendaAnswer | null = response?.ok ? await response.json().catch(() => null) : null;
      if (!current) return;
      // Falhou agora: continua mostrando o que já tinha chegado.
      setAnswer((old) => (next ? { ...next, month } : { ...(old?.month === month ? old : { connected: true, events: [] }), month, failed: true }));
      if (next?.moved) void reload().catch(() => undefined);
    };
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, AGAIN_MS);
    return () => { current = false; window.clearInterval(timer); };
  }, [request, reload, month, known, turn]);
  return { answer: answer?.month === month ? answer : undefined, refresh: useCallback(() => setTurn((count) => count + 1), []) };
}

/** Uma linha só, e só quando tem algo a fazer. */
export function GoogleNotice({ answer }: { answer?: AgendaAnswer }) {
  if (!answer) return null;
  const [text, link] = !answer.connected ? ["Seus compromissos do Google também podem aparecer aqui.", "Conectar Google Agenda"]
    : answer.reconnect ? ["Para mostrar seus compromissos, o Google precisa de uma permissão nova.", "Conectar de novo"]
    : answer.failed ? ["O Google não respondeu agora. Tentamos de novo daqui a pouco.", ""] : ["", ""];
  return text ? <p className="crm-gnotice" role="status">{text}{link ? <a href={CONNECT}>{link}</a> : null}</p> : null;
}

const ANSWERS: Record<Guest["answer"], string> = { sim: "Vai", nao: "Não vai", talvez: "Talvez", espera: "Não respondeu" };
export const eventHours = (event: AgendaEvent) => (event.allDay ? "O dia todo" : `${clock(event.from)} às ${clock(event.to)}`);

/** Os atalhos do evento: entrar na chamada, copiar o link e abrir no Google. */
export function EventLinks({ meet, link }: { meet?: string | null; link?: string }) {
  if (!meet && !link) return null;
  return (
    <div className="pl-actions crm-evlinks">
      {meet ? <><a className="pc-manage" href={meet} target="_blank" rel="noreferrer"><Video size={15} /> Entrar no Meet</a><CopyButton text={() => meet} /></> : null}
      {link ? <a className="pc-manage" href={link} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Abrir no Google</a> : null}
    </div>
  );
}
const GuestList = ({ guests }: { guests: Guest[] }) => (guests.length ? <ul className="crm-guests" aria-label="Convidados">{guests.map((guest) => <li key={guest.email}><span>{guest.email}</span><small data-answer={guest.answer}>{ANSWERS[guest.answer]}</small></li>)}</ul> : null);
/** Apagar pede um segundo clique, no mesmo lugar. */
export function RemoveButton({ label = "Apagar", sure = "Apagar mesmo", remove }: { label?: string; sure?: string; remove: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return <button type="button" className="pl-text" data-danger disabled={busy} onBlur={() => setAsking(false)} onClick={async () => { if (!asking) return setAsking(true); setBusy(true); await remove(); setBusy(false); }}><Trash2 size={15} /> {busy ? "Apagando…" : asking ? sure : label}</button>;
}

type EventProps = { event: AgendaEvent; close: () => void; /** Mudou no Google: buscar de novo. */ changed: () => void };
/** O evento do Google. Quem criou muda tudo daqui; o dos outros só abre para ver. */
export const EventDialog = (props: EventProps) => (props.event.editable ? <EventEditor {...props} /> : <EventView {...props} />);

function EventView({ event, close }: EventProps) {
  const { today } = useCrm();
  const days = daysOf(event);
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog ct-dialog fn-dialog crm-dialog crm-gevent !max-w-[440px]">
        <DialogTitle>{event.title}</DialogTitle>
        <p>{dayWord(days[0], today)}{days.length > 1 ? ` até ${dayWord(days.at(-1)!, today)}` : ""} · {eventHours(event)}</p>
        {event.team ? <p className="crm-gteam"><UsersRound size={15} /> Evento da equipe toda</p> : null}
        <GuestList guests={event.guests} />
        <EventLinks meet={event.meet} link={event.link} />
        {event.mine ? <p className="crm-gnotice">Este evento só muda pelo Google.</p> : null}
      </DialogContent>
    </Dialog>
  );
}
function EventEditor({ event, close, changed }: EventProps) {
  const { full, request, say, today } = useCrm();
  const firstDay = daysOf(event)[0], firstTime = event.allDay ? "" : clock(event.from), length = Math.round((Date.parse(event.to) - Date.parse(event.from)) / 60_000);
  const before = event.guests.map((guest) => guest.email.toLowerCase());
  const [every, setEvery] = useState(false);
  const [title, setTitle] = useState(event.title);
  const [day, setDay] = useState(firstDay);
  const [time, setTime] = useState(firstTime);
  const [minutes, setMinutes] = useState(length);
  const [guests, setGuests] = useState(before.join(", "));
  const [team, setTeam] = useState(event.team);
  const target = every ? event.series : event.id;
  async function send(body: Record<string, unknown>, action: string) {
    const response = await request(EVENTS, jsonBody("POST", { ...body, eventId: target })).catch(() => null);
    return !response ? "Sem conexão. Nada mudou no Google." : response.ok ? "" : responseError(response, action);
  }
  async function submit() {
    if (!title.trim()) return "Escreva o nome do evento.";
    if (!event.allDay && !time) return "Escolha o horário.";
    const wrong = wrongGuest(guests);
    if (wrong) return wrong;
    const list = readGuests(guests).guests, moved = (!every && day !== firstDay) || time !== firstTime || minutes !== length;
    const edit = {
      ...(title.trim() === event.title ? {} : { title: title.trim() }), ...(moved ? { when: { ...(every ? {} : { day }), time, minutes } } : {}),
      ...([...list].sort().join() === [...before].sort().join() ? {} : { guests: list, before }), ...(team === event.team ? {} : { team, series: event.series }),
    };
    if (!Object.keys(edit).length) { close(); return; }
    const error = await send({ action: "mudar", ...edit }, "mudar o evento");
    if (error) return error;
    say(edit.team === undefined || Object.keys(edit).length > 2 ? "Evento atualizado" : team ? "Agora a equipe toda vê" : "Só você vê");
    changed();
    close();
  }
  async function remove() {
    const error = await send({ action: "apagar" }, "apagar o evento");
    if (error) return say(error);
    say("Evento apagado");
    changed();
    close();
  }
  return (
    <Shell title="Evento" action="Salvar" close={close} submit={submit} size={720} foot={<RemoveButton label={every ? "Apagar todas" : "Apagar"} sure={before.length ? "Apagar e avisar os convidados" : "Apagar mesmo"} remove={remove} />}>
      <EventLinks meet={event.meet} link={event.link} />
      <div className="ct-cells">
        {event.series ? <Field label="Este evento se repete" wide hint={every ? "O dia da semana só muda pelo Google." : undefined}>{() => <Picks label="O que mudar" value={every ? "todas" : "esta"} choose={(value) => setEvery(value === "todas")} options={[{ id: "esta", label: "Mudar só este dia" }, { id: "todas", label: "Mudar todas as vezes" }]} />}</Field> : null}
        <Field label="Nome" wide>{(id) => <input id={id} className="vz-input" maxLength={160} value={title} onChange={(change) => setTitle(change.target.value)} />}</Field>
        {every ? null : <Field label={event.allDay ? "Começa no dia" : "Dia"} wide>{() => <DayPick title="Dia" value={day} choose={setDay} days={nextDays(today)} />}</Field>}
        {event.allDay ? null : <Field label="Horário" wide>{() => <><HourPick value={time} choose={setTime} />{every ? null : <TakenHours day={day} time={time} kind="reuniao" minutes={minutes} except={event.id} />}</>}</Field>}
        <MeetingFields minutes={event.allDay ? undefined : minutes} setMinutes={setMinutes} guests={guests} setGuests={setGuests} can client={false}>
          {event.guests.length ? <div data-wide><GuestList guests={event.guests} /></div> : null}
          {full ? <SwitchLine label="Toda a equipe vê" hint={event.series ? "Vale para todas as vezes." : "Aparece na Agenda do CRM de todos."} checked={team} change={setTeam} /> : null}
        </MeetingFields>
      </div>
    </Shell>
  );
}

export function SwitchLine({ label, hint, ...rest }: { label: string; hint?: ReactNode; checked: boolean; change: (on: boolean) => void; disabled?: boolean }) {
  return <div className="crm-switchline" data-wide><Switch label={label} {...rest} /><span>{label}{hint ? <small>{hint}</small> : null}</span></div>;
}

/** A agenda de quem está usando deixa criar evento? Vazio enquanto não se sabe. */
export function useMeetings(on = true): boolean | undefined {
  const { request } = useCrm();
  const [can, setCan] = useState<boolean>();
  useEffect(() => {
    if (!on) return;
    let current = true;
    void request("/api/google/agenda").then(async (response) => {
      const state: AgendaState | null = response.ok ? await response.json().catch(() => null) : null;
      if (current) setCan(Boolean(state?.meetings));
    }).catch(() => { if (current) setCan(false); });
    return () => { current = false; };
  }, [request, on]);
  return can;
}

const LENGTHS: [number, string][] = [[30, "30 min"], [45, "45 min"], [60, "1 hora"], [90, "1h30"]];
const lengthLabel = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h${minutes % 60 ? String(minutes % 60).padStart(2, "0") : ""}`);
type Fields = { /** Vazio no evento de dia inteiro. */ minutes: number | undefined; setMinutes: (minutes: number) => void; guests: string; setGuests: (text: string) => void; can: boolean | undefined; client: boolean; children?: ReactNode };
/** Quanto dura e quem é convidado: igual no próximo passo e na reunião nova. */
export function MeetingFields({ minutes, setMinutes, guests, setGuests, can, client, children }: Fields) {
  // A duração que veio do Google continua na lista, mesmo depois de escolher outra.
  const [first] = useState(minutes);
  const lengths = !first || LENGTHS.some(([value]) => value === first) ? LENGTHS : [...LENGTHS, [first, lengthLabel(first)] as [number, string]].sort(([a], [b]) => a - b);
  return (
    <>
      {minutes === undefined ? null : <Field label="Duração" wide>{() => <Picks label="Duração" value={String(minutes)} choose={(value) => setMinutes(Number(value))} options={lengths.map(([value, label]) => ({ id: String(value), label }))} />}</Field>}
      <Field label={client ? "E-mail do cliente" : "E-mail dos convidados"} wide hint="Para mais de um, separe por vírgula.">{(id) => <input id={id} className="vz-input" inputMode="email" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="nome@exemplo.com.br" value={guests} onChange={(event) => setGuests(event.target.value)} />}</Field>
      {can === false ? <p className="crm-gnotice" data-wide>Para gerar o link do Meet e mandar o convite, <a href={CONNECT} target="_blank" rel="noreferrer">conecte seu Google Agenda</a>.</p> : children}
    </>
  );
}
/** Link do Meet e convite. Sem horário, o Google não tem o que marcar. */
export const InviteSwitch = ({ time, guests, checked, change, made }: { time: string; guests: string; checked: boolean; change: (on: boolean) => void; /** Já está no Google. */ made?: boolean }) => time && made
  ? <SwitchLine label="No Google Agenda, com link do Meet" hint={checked ? "O que mudar aqui muda lá. Os convidados são avisados." : "Ao salvar, o evento sai do Google e os convidados são avisados."} checked={checked} change={change} />
  : time ? <SwitchLine label={guests.trim() ? "Criar link do Meet e mandar o convite" : "Criar link do Meet"} hint={guests.trim() ? "O Google manda o convite por e-mail." : "Entra na sua agenda do Google."} checked={checked} change={change} />
  : <p className="crm-gnotice" data-wide>Escolha o horário para gerar o link do Meet.</p>;
export const wrongGuest = (text: string) => { const { wrong } = readGuests(text); return wrong ? `Confira o e-mail ${wrong}.` : ""; };

const LEAD_MEETINGS = ["Reunião de apresentação", "Reunião de proposta"];
const TEAM_MEETINGS = ["Café com visão", "Alinhamento orgânico", "Alinhamento de tráfego"];
/** Reunião nova, com um lead ou só da equipe. */
export function MeetingDialog({ day: startDay, close, done }: { day?: string; close: () => void; done: () => void }) {
  const { act, data, full, request, say, today } = useCrm();
  const can = useMeetings();
  const [dealId, setDealId] = useState("");
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(startDay ?? addDays(today, 1));
  const [time, setTime] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [guests, setGuests] = useState("");
  const [invite, setInvite] = useState(true);
  const [weekly, setWeekly] = useState(false);
  const [team, setTeam] = useState(false);
  const deals = data.deals.filter((deal) => deal.status === "aberto");
  const deal = deals.find((item) => item.id === dealId);
  const ideas = deal ? LEAD_MEETINGS : TEAM_MEETINGS;
  function pickDeal(id: string) {
    const next = deals.find((item) => item.id === id);
    // Troca o e-mail do lead anterior, sem apagar o que a pessoa escreveu.
    if (!guests.trim() || guests === deal?.contact.email) setGuests(next?.contact.email ?? "");
    // Com lead já vem o nome mais comum: falta só o horário.
    if (!deal !== !next) setTitle(next ? LEAD_MEETINGS[0] : "");
    setDealId(id);
  }
  function pickTitle(next: string) {
    setTitle(next);
    if (!deal && TEAM_MEETINGS.includes(next)) { setWeekly(true); setTeam(full); }
  }
  async function submit() {
    if (!title.trim()) return "Escreva o nome da reunião.";
    if (!time) return "Escolha o horário.";
    const wrong = wrongGuest(guests);
    if (wrong) return wrong;
    if (!deal && !can) return "Sem um lead, a reunião fica no seu Google Agenda. Conecte ele primeiro.";
    const list = readGuests(guests).guests;
    if (deal) {
      const { error } = await act({ action: "atividade", dealId: deal.id, kind: "reuniao", title: title.trim(), dueOn: day, dueTime: time, meeting: { minutes, guests: list, invite: Boolean(can) && invite, ...(full && can && invite ? { team } : {}) } });
      if (error) return error;
    } else {
      const response = await request(EVENTS, jsonBody("POST", { action: "criar", title: title.trim(), day, time, minutes, guests: list, weekly, team: full && team })).catch(() => null);
      if (!response) return "Sem conexão. A reunião não foi marcada.";
      if (!response.ok) return responseError(response, "marcar a reunião");
    }
    say(list.length && can && (!deal || invite) ? "Reunião marcada e convite enviado" : "Reunião marcada");
    done();
  }
  return (
    <Shell title="Nova reunião" action={guests.trim() && can && (!deal || invite) ? "Marcar e convidar" : "Marcar"} busyLabel="Marcando…" close={close} submit={submit} size={720}>
      <div className="ct-cells">
        <Field label="Com quem" wide>{() => (
          <SingleChoice title="Lead" value={dealId} choose={pickDeal} buttonClass="pc-select" options={() => [{ id: "", label: "Sem lead", hint: "Equipe, parceiro ou outra pessoa", icon: <i><UsersRound size={16} /></i> }, ...deals.map((item) => ({ id: item.id, label: contactTitle(item.contact), hint: data.stages.find((stage) => stage.id === item.stageId)?.name, icon: <LeadPhoto deal={item} size={28} /> }))]}>
            {deal ? <><LeadPhoto deal={deal} size={24} /><span>{contactTitle(deal.contact)}</span></> : <><UsersRound size={16} /><span>Sem lead</span></>}
          </SingleChoice>
        )}</Field>
        <Field label="Reunião" wide>{(id) => <><Picks label="Sugestões" value={title} choose={pickTitle} options={ideas.map((item) => ({ id: item, label: item }))} /><input id={id} className="vz-input" maxLength={120} placeholder="Ou escreva outro nome" value={title} onChange={(event) => setTitle(event.target.value)} /></>}</Field>
        <Field label="Dia" wide>{() => <DayPick title="Dia" value={day} choose={setDay} days={nextDays(today)} />}</Field>
        <Field label="Horário" wide>{() => <><HourPick value={time} choose={setTime} /><TakenHours deal={deal} day={day} time={time} kind="reuniao" minutes={minutes} /></>}</Field>
        <MeetingFields minutes={minutes} setMinutes={setMinutes} guests={guests} setGuests={setGuests} can={can} client={Boolean(deal)}>
          {deal ? <InviteSwitch time={time} guests={guests} checked={invite} change={setInvite} /> : <SwitchLine label="Toda semana" hint="No mesmo dia e horário." checked={weekly} change={setWeekly} />}
          {full && (!deal || (invite && time)) ? <SwitchLine label="Toda a equipe vê" hint="Aparece na Agenda do CRM de todos." checked={team} change={setTeam} /> : null}
        </MeetingFields>
      </div>
    </Shell>
  );
}
