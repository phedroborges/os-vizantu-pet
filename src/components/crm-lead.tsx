"use client";
// O lead: a barra lateral que abre por cima de qualquer tela, o painel ao lado
// da conversa e a ficha inteira. As três são montadas com as mesmas peças.
import {
  ArrowLeft, ArrowRight, AtSign, Banknote, Building2, CalendarClock, CalendarPlus, Check, ChevronRight, CircleDollarSign, ClipboardCheck, Clock, FileSignature, Folder, Globe, HeartCrack, Hash, IdCard, Lightbulb, type LucideIcon, Mail, MapPin,
  Maximize2, Megaphone, MessageSquareReply, Package, PawPrint, PhoneCall, Phone, PhoneMissed, Plus, Repeat, RotateCcw, ShieldCheck, StickyNote, ThumbsDown, Trash2, Trophy, UserPlus, UserRound, UsersRound, Video, X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { useCrm } from "@/components/crm-context";
import { ActivityDialog } from "@/components/crm-dialogs";
import { ChannelMark, DoorMark, KindIcon, KindMark, StageIcon, WhatsappGlyph } from "@/components/crm-icons";
import { Glance } from "@/components/crm-message";
import { ago, ChannelChoice, dayWord, DealOwner, DealTags, dealWorth, FactLine, HeatPill, LeadPhoto, ManyFact, MoneyFact, Owner, PickFact, Picks, PlainText, SERVICES, ServiceChoice, servicePrice, stepWhen, TextFact, worth } from "@/components/crm-parts";
import { reais } from "@/components/finance-month";
import { CompletionMark, InlineNotes } from "@/components/project-controls";
import { MenuTitle, TaskDatePicker } from "@/components/task-options";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { VzLoading } from "@/components/vz/loading";
import { shortDate } from "@/lib/contract-summary";
import { contactTitle, funnelLabel, funnelStages, invitesAhead, isReactivation, nextStage, openActivities, stalledDays, suggestions, type Suggestion } from "@/lib/crm/figures";
import { BUSINESS_TYPES, MONTHS, PAINS, REVENUES, TEAMS, UFS, withValue } from "@/lib/crm/options";
import { cameStraight, channelInfo, originLines, siteChannel } from "@/lib/crm/origin";
import { showPhone } from "@/lib/crm/phone";
import type { CrmActivity, CrmDeal, CrmDetail, CrmEvent, CrmForm } from "@/lib/crm/types";
import { formatDateTime, isoDateInSaoPaulo } from "@/lib/dates";
import { addDays } from "@/lib/plan-schedule";
import { networkError, responseError } from "@/lib/request-error";

type Move = (deal: CrmDeal, stageId: string) => void;
const today0 = (iso: string) => shortDate(isoDateInSaoPaulo(Date.parse(iso)));

/** A ficha completa vem do servidor; o resumo já está na tela. */
function useLead(dealId: string) {
  const { data, act, request } = useCrm();
  const [detail, setDetail] = useState<CrmDetail | null>(null);
  const [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    try {
      const response = await request(`/api/crm/${dealId}`);
      if (!response.ok) return setProblem(await responseError(response, "abrir o lead"));
      setDetail(await response.json());
      setProblem("");
    } catch { setProblem(networkError("abrir o lead")); }
  }, [request, dealId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca a ficha ao abrir e quando o CRM muda
  useEffect(() => { void load(); }, [load, data]);
  const deal = data.deals.find((item) => item.id === dealId) ?? detail?.deal;
  const seen = useRef("");
  useEffect(() => {
    if (!deal || deal.seenAt || seen.current === deal.id) return;
    seen.current = deal.id;
    void act({ action: "visto", dealId: deal.id });
  }, [deal, act]);
  return { deal, detail, problem };
}
/** Faz e avisa se der errado. */
function useRun() {
  const { act, say } = useCrm();
  return useCallback(async (body: Record<string, unknown>) => { const { error } = await act(body); if (error) say(error); return error; }, [act, say]);
}

// ---------- Cabeçalho ----------

function Identity({ deal, size, level = 2 }: { deal: CrmDeal; size: number; level?: 1 | 2 }) {
  const Title = level === 1 ? "h1" : "h2";
  const { contact } = deal;
  const { act } = useCrm();
  const edit = (field: "name" | "business" | "phone") => async (value: string) => (await act({ action: "editarContato", contactId: contact.id, patch: { [field]: value } })).error;
  const person = <PlainText key="name" label="Nome da pessoa" empty="Nome da pessoa" maxLength={120} value={contact.name} save={edit("name")} />;
  const business = <PlainText key="business" label="Nome do negócio" empty="Nome do negócio" maxLength={120} value={contact.business ?? ""} save={edit("business")} />;
  return (
    <div className="crm-identity">
      <LeadPhoto deal={deal} size={size} />
      <div>
        <Title>{contact.business ? business : person}</Title>
        <p>{contact.business ? person : business}<i aria-hidden>·</i><PlainText label="WhatsApp" empty="Número do WhatsApp" inputMode="tel" maxLength={30} value={showPhone(contact.phone)} save={edit("phone")} /></p>
        <div className="crm-badges">
          <span className="crm-pill" data-look={deal.funnel === "recorrencia" ? "teal" : "violet"}><Repeat size={12} /><span>{funnelLabel(deal.funnel)}</span></span>
          {deal.status === "aberto" ? <HeatPill deal={deal} /> : <span className="crm-pill" data-look={deal.status === "ganho" ? "green" : "red"}>{deal.status === "ganho" ? <Trophy size={13} /> : <ThumbsDown size={13} />}<span>{deal.status === "ganho" ? "Vendido" : deal.funnel === "recorrencia" ? "Saiu" : "Perdido"}{deal.closedAt ? ` em ${today0(deal.closedAt)}` : ""}</span></span>}
          <DealOwner deal={deal} buttonClass="crm-ownerpill"><Owner id={deal.ownerId} size={20} /><OwnerName id={deal.ownerId} /></DealOwner>
        </div>
      </div>
    </div>
  );
}
function OwnerName({ id }: { id: string | null }) {
  const owner = useCrm().members.find((member) => member.id === id);
  return <span>{owner ? owner.name.split(" ")[0] : "Sem responsável"}</span>;
}

const CALLS = [{ id: "atendeu", label: "Atendeu", icon: <PhoneCall size={15} />, look: "green" }, { id: "nao", label: "Não atendeu", icon: <PhoneMissed size={15} />, look: "red" }, { id: "depois", label: "Pediu para ligar depois", icon: <Clock size={15} />, look: "amber" }] as const;
/** Liga pelo telefone ou pelo WhatsApp e guarda como foi. */
export function CallMenu({ deal, className = "crm-act", children }: { deal: CrmDeal; className?: string; children: ReactNode }) {
  const { today, say, schedule } = useCrm();
  const run = useRun();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { phone, name } = deal.contact;
  async function register(result: (typeof CALLS)[number]["id"]) {
    if (await run({ action: "ligacao", dealId: deal.id, result, note })) return;
    setOpen(false);
    setNote("");
    if (result === "atendeu") return say("Ligação anotada");
    const again = addDays(today, 1);
    if (!(await run({ action: "atividade", dealId: deal.id, kind: "ligacao", title: "Ligar de novo", dueOn: again, dueTime: null }))) say("Ligação anotada. Ficou para ligar de novo amanhã", () => schedule(deal, again));
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={className} disabled={!phone} title={phone ? `Ligar para ${name}` : "Sem número"}>{children}</PopoverTrigger>
      <PopoverContent align="center" sideOffset={7} className="choice-popup crm-call !p-0 !gap-0">
        <MenuTitle title={`Ligar para ${name.split(" ")[0]}`} close={() => setOpen(false)} />
        <div>
          <a href={`tel:+${phone}`}><Phone size={17} /><span>Pelo telefone<small>{showPhone(phone)}</small></span></a>
          <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer"><WhatsappGlyph size={18} /><span>Pelo WhatsApp<small>Abre a conversa, toque no telefone lá</small></span></a>
        </div>
        <footer><strong>Como foi?</strong><textarea className="mg-writing" rows={2} aria-label="O que ficou combinado" placeholder="O que ficou combinado (opcional)" value={note} maxLength={4000} onChange={(event) => setNote(event.target.value)} /><Picks label="Como foi a ligação" value={null} options={CALLS} choose={(id) => void register(id)} /></footer>
      </PopoverContent>
    </Popover>
  );
}
/** Escreve e dá Enter. Sair do campo também guarda, para nada se perder. */
function NoteField({ deal }: { deal: CrmDeal }) {
  const run = useRun();
  const [text, setText] = useState("");
  async function save() {
    if (!text.trim()) return;
    setText("");
    if (await run({ action: "nota", dealId: deal.id, text })) setText((now) => now || text);
  }
  return (
    <InlineNotes aria-label="Nova anotação" placeholder="Escreva uma informação importante e dê Enter" maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} onBlur={() => void save()}
      onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void save(); } if (event.key === "Escape" && text) { event.stopPropagation(); setText(""); } }} />
  );
}
/** Nota guardada: clicar muda o texto, e o X que aparece ao lado apaga. */
function Note({ deal, event }: { deal: CrmDeal; event: CrmEvent }) {
  const { act, say } = useCrm();
  async function remove() {
    const { error } = await act({ action: "apagarNota", eventId: event.id });
    say(error ?? "Anotação apagada", error ? undefined : () => void act({ action: "nota", dealId: deal.id, text: event.text }));
  }
  return (
    <div className="crm-noteline">
      <PlainText label="Anotação" lines maxLength={4000} value={event.text} save={async (text) => (text ? (await act({ action: "editarNota", eventId: event.id, text })).error : undefined)} />
      <button type="button" className="crm-icon" aria-label="Apagar anotação" title="Apagar" onMouseDown={(mouse) => mouse.preventDefault()} onClick={() => void remove()}><X size={15} /></button>
    </div>
  );
}
function Actions({ deal, detail, inChat }: { deal: CrmDeal; detail: CrmDetail | null; inChat?: boolean }) {
  const { talkTo, schedule, win, lose, base, members, full } = useCrm();
  const [noting, setNoting] = useState(false);
  const notes = useRef<HTMLDivElement>(null);
  const notesId = useId();
  const saved = detail?.events.filter((event) => event.kind === "nota").slice(0, 5) ?? [];
  useEffect(() => { if (noting) notes.current?.querySelector("textarea")?.focus({ preventScroll: true }); }, [noting]);
  const run = useRun();
  const [busy, setBusy] = useState(false);
  return (
    <div className="crm-actions">
    <div className="crm-acts">
      {inChat ? null : <button type="button" className="crm-act" data-look="green" disabled={!deal.contact.phone && !deal.chat} onClick={() => talkTo(deal)}><i><WhatsappGlyph size={19} />{deal.chat?.unread ? <b>{deal.chat.unread}</b> : null}</i>Conversar</button>}
      <CallMenu deal={deal}><i><Phone size={18} /></i>Ligar</CallMenu>
      <button type="button" className="crm-act" onClick={() => schedule(deal)}><i><CalendarPlus size={18} /></i>Agendar</button>
      <button type="button" className="crm-act" aria-expanded={noting} aria-controls={notesId} onClick={() => setNoting(!noting)}><i><StickyNote size={18} /></i>Anotar</button>
      {deal.status === "aberto" ? (
        deal.funnel === "recorrencia"
          ? <><button type="button" className="crm-act" data-look="green" onClick={() => win(deal)}><i><Trophy size={18} /></i>Nova venda</button><button type="button" className="crm-act" data-look="red" onClick={() => lose(deal)}><i><ThumbsDown size={18} /></i>Perdeu cliente</button></>
          : <><button type="button" className="crm-act" data-look="green" onClick={() => win(deal)}><i><Trophy size={18} /></i>Vendeu</button><button type="button" className="crm-act" data-look="red" onClick={() => lose(deal)}><i><ThumbsDown size={18} /></i>Não fechou</button></>
      ) : <button type="button" className="crm-act" onClick={() => void run({ action: "reabrir", dealId: deal.id })}><i><RotateCcw size={18} /></i>Reabrir</button>}
      {deal.status !== "ganho" && deal.funnel !== "recorrencia" ? null : deal.projectId ? <Link className="crm-act" data-look="violet" href={`${base}/projetos/${deal.projectId}`}><i><Folder size={18} /></i>Projeto</Link>
        : !full ? null : <button type="button" className="crm-act" data-look="violet" disabled={busy} onClick={async () => { setBusy(true); await run({ action: "projeto", dealId: deal.id }); setBusy(false); }}><i><Folder size={18} /></i>Criar projeto</button>}
    </div>
    <div className="crm-jot" id={notesId} ref={notes} data-open={noting} inert={!noting}>
      <div>
        <div className="crm-note"><NoteField deal={deal} /></div>
        {saved.length ? <ul>{saved.map((event) => { const who = members.find((member) => member.id === event.memberId)?.name.split(" ")[0]; return <li key={event.id}><Note deal={deal} event={event} /><small>{formatDateTime(event.createdAt)}{who ? ` · ${who}` : ""}</small></li>; })}</ul> : null}
      </div>
    </div>
    </div>
  );
}

/** A etapa em uma barra colorida: um clique muda, o botão avança. */
function Stages({ deal, move }: { deal: CrmDeal; move: Move }) {
  const { data } = useCrm();
  const stages = funnelStages(data.stages, deal.funnel).filter((item) => item.id === deal.stageId || !isReactivation(item));
  const at = stages.findIndex((stage) => stage.id === deal.stageId);
  const stage = stages[at];
  const next = stage && nextStage(data.stages, stage);
  if (!stage) return null;
  const stalled = stalledDays(deal, stage);
  return (
    <section className="crm-track" data-status={deal.status} data-look={deal.status === "ganho" ? "green" : deal.status === "perdido" ? "gray" : stage.color} aria-label={`Etapa do funil de ${funnelLabel(deal.funnel)}`}>
      <ol>{stages.map((item, index) => <li key={item.id} data-look={item.color} data-state={deal.status === "ganho" || index < at ? "done" : index === at ? "now" : ""}><button type="button" disabled={deal.status !== "aberto"} aria-current={index === at ? "step" : undefined} aria-label={item.name} title={index === at ? item.name : `Mover para ${item.name}`} onClick={() => move(deal, item.id)}><StageIcon icon={item.icon} size={14} /></button></li>)}</ol>
      <div>
        <p><strong>{deal.status === "ganho" ? "Venda fechada" : deal.status === "perdido" ? deal.lostReason : stage.name}</strong><small>{deal.status === "aberto" ? <>Nesta etapa {ago(deal.stageSince).replace("agora", "desde agora")}{stalled ? <b> · parado há {stalled} {stalled === 1 ? "dia" : "dias"}</b> : null}</> : deal.status === "perdido" ? deal.lostNote || `Parou em ${stage.name}` : dealWorth(deal)}</small></p>
        {deal.status === "aberto" && next ? <button type="button" className="pc-manage" onClick={() => move(deal, next.id)}>{next.name}<ArrowRight size={14} /></button> : null}
      </div>
    </section>
  );
}

/** O que fazer agora: responder, cumprir o que está marcado ou marcar em um clique. */
function Now({ deal }: { deal: CrmDeal }) {
  const { data, today, talkTo, schedule } = useCrm();
  const run = useRun();
  const [editing, setEditing] = useState<CrmActivity | null>(null);
  const [busy, setBusy] = useState("");
  const steps = openActivities(deal);
  const ideas = suggestions(data.stages.find((stage) => stage.id === deal.stageId)).filter((idea) => !steps.some((step) => step.title === idea.title || (idea.kind === "reuniao" && step.kind === "reuniao")));
  async function mark(idea: Suggestion) {
    setBusy(idea.title);
    await run({ action: "atividade", dealId: deal.id, kind: idea.kind, title: idea.title, dueOn: addDays(today, idea.inDays), dueTime: null });
    setBusy("");
  }
  if (deal.status !== "aberto" && !steps.length) return null;
  return (
    <section className="crm-now">
      <h3><Lightbulb size={16} /> O que fazer agora</h3>
      {deal.chat?.unread ? <button type="button" className="crm-answer" onClick={() => talkTo(deal)}><MessageSquareReply size={17} /><span><b>Esperando a sua resposta</b><small><Glance text={deal.chat.lastText ?? ""} /></small></span><ChevronRight size={16} /></button> : null}
      {steps.length ? (
        <ul className="crm-todo">
          {steps.map((item) => (
            <li key={item.id} data-late={item.dueOn < today}>
              <button type="button" className="crm-check" aria-label={`Concluir ${item.title}`} title="Feito" onClick={() => void run({ action: "concluir", activityId: item.id })}><CompletionMark done={false} filled /></button>
              <button type="button" className="crm-todoname" title="Mudar" onClick={() => setEditing(item)}><strong>{item.title}</strong><small><KindIcon kind={item.kind} size={13} />{stepWhen(item, today)}{item.dueOn < today ? " · atrasado" : ""}</small></button>
              {item.meetUrl ? <span className="crm-meetlinks"><a className="crm-icon" href={item.meetUrl} target="_blank" rel="noreferrer" aria-label="Entrar no Meet" title="Entrar no Meet"><Video size={16} /></a><CopyButton text={() => item.meetUrl!} compact /></span> : null}
              <button type="button" className="crm-icon" aria-label={`Apagar ${item.title}`} title="Apagar" onClick={() => void run({ action: "apagarAtividade", activityId: item.id })}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      ) : null}
      {deal.status === "aberto" ? (
        <div className="crm-ideasnow">
          {steps.length ? null : <p>Nada marcado. Escolha o próximo passo:</p>}
          {ideas.slice(0, steps.length ? 2 : 3).map((idea) => <button type="button" key={idea.title} disabled={Boolean(busy)} onClick={() => void mark(idea)}><KindMark kind={idea.kind} size={26} /><span>{idea.title}<small>{dayWord(addDays(today, idea.inDays), today)}</small></span><Plus size={15} /></button>)}
          <button type="button" className="pl-text" onClick={() => schedule(deal)}><CalendarPlus size={15} /> Outro passo</button>
        </div>
      ) : null}
      {editing ? <ActivityDialog deal={deal} activity={editing} close={() => setEditing(null)} /> : null}
    </section>
  );
}

// ---------- Resumo ----------

type Question = { id: string; ask: string; options: string[]; patch: (answer: string) => Record<string, unknown> };
/** Uma pergunta por vez, com a resposta em um clique. Some quando a ficha está completa. */
function Discover({ deal }: { deal: CrmDeal }) {
  const run = useRun();
  const [skipped, setSkipped] = useState<string[]>([]);
  const { contact } = deal;
  const about = (patch: Record<string, unknown>) => ({ action: "editarContato", contactId: contact.id, patch });
  const all: (Question & { known: boolean })[] = [
    { id: "tipo", ask: "Que tipo de negócio é?", options: BUSINESS_TYPES, known: contact.businessTypes.length > 0, patch: (answer) => about({ businessTypes: [answer] }) },
    { id: "dor", ask: "O que mais incomoda hoje?", options: PAINS, known: contact.pains.length > 0, patch: (answer) => about({ pains: [answer] }) },
    { id: "equipe", ask: "Quantas pessoas trabalham lá?", options: TEAMS, known: Boolean(contact.team), patch: (answer) => about({ team: answer }) },
    { id: "faturamento", ask: "Quanto fatura por mês?", options: REVENUES, known: Boolean(contact.revenue), patch: (answer) => about({ revenue: answer }) },
    { id: "servico", ask: "Qual serviço faz mais sentido?", options: SERVICES.slice(0, 6).map((item) => item.label), known: Boolean(deal.service), patch: (service) => ({ action: "editarNegocio", dealId: deal.id, patch: { service, ...(deal.monthCents ? {} : { monthCents: servicePrice(service) }) } }) },
  ];
  const missing = all.filter((item) => !item.known);
  const question = missing.find((item) => !skipped.includes(item.id));
  if (!question || deal.status !== "aberto") return null;
  return (
    <section className="crm-discover">
      <header><strong>{question.ask}</strong><span aria-label={`${all.length - missing.length} de ${all.length} respostas`}>{all.map((item) => <i key={item.id} data-on={item.known} />)}</span></header>
      <Picks label={question.ask} value={null} options={question.options.map((id) => ({ id, label: id.replace(/ \(.*\)$/, "") }))} choose={(answer) => void run(question.patch(answer))} />
      <button type="button" className="pl-text" onClick={() => setSkipped([...skipped, question.id])}>Ainda não sei</button>
    </section>
  );
}
function Facts({ deal, detail }: { deal: CrmDeal; detail: CrmDetail | null }) {
  const { act, today, peek } = useCrm();
  const { contact } = deal;
  const run = useRun();
  const saveContact = async (patch: Record<string, unknown>) => (await act({ action: "editarContato", contactId: contact.id, patch })).error;
  const saveDeal = async (patch: Record<string, unknown>) => (await act({ action: "editarNegocio", dealId: deal.id, patch })).error;
  const contactNow = (patch: Record<string, unknown>) => run({ action: "editarContato", contactId: contact.id, patch });
  const dealNow = (patch: Record<string, unknown>) => run({ action: "editarNegocio", dealId: deal.id, patch });
  return (
    <div className="crm-facts">
      <section>
        <h3>Contato</h3>
        <TextFact icon={IdCard} label="Pessoa" value={contact.name} maxLength={120} save={(name) => saveContact({ name })} />
        <TextFact icon={Phone} label="WhatsApp" inputMode="tel" value={showPhone(contact.phone)} save={(phone) => saveContact({ phone })} />
        <TextFact icon={AtSign} label="Instagram" value={contact.instagram ? "@" + contact.instagram : ""} save={(instagram) => saveContact({ instagram })} />
        <TextFact icon={Mail} label="E-mail" inputMode="email" value={contact.email ?? ""} save={(email) => saveContact({ email })} />
      </section>
      <section>
        <h3>Negócio</h3>
        <ServiceChoice value={deal.service ?? ""} buttonClass="crm-fact" choose={(service) => {
          // O preço acompanha o serviço enquanto ninguém combinou outro valor.
          const follows = !deal.monthCents || deal.monthCents === servicePrice(deal.service);
          void dealNow({ service, ...(follows && servicePrice(service) ? { monthCents: servicePrice(service) } : {}) });
        }}><FactLine icon={Package} label="Serviço" value={deal.service} /></ServiceChoice>
        <MoneyFact icon={Repeat} label="Por mês" cents={deal.monthCents} save={(monthCents) => saveDeal({ monthCents })} />
        <MoneyFact icon={Banknote} label="Avulso" cents={deal.onceCents} save={(onceCents) => saveDeal({ onceCents })} />
        <PickFact icon={FileSignature} label="Contrato" value={deal.months ? `${deal.months} meses` : null} options={withValue(MONTHS.map((item) => `${item} meses`), deal.months ? `${deal.months} meses` : null)} save={(value) => dealNow({ months: value ? parseInt(value) : null })} />
        <TaskDatePicker title="Deve fechar em" value={deal.expectedOn ?? ""} onChange={(expectedOn) => void dealNow({ expectedOn: expectedOn || null })} className="crm-fact"><FactLine icon={CalendarClock} label="Deve fechar" value={deal.expectedOn ? dayWord(deal.expectedOn, today) : ""} /></TaskDatePicker>
      </section>
      <section>
        <h3>Sobre o pet</h3>
        <TextFact icon={Building2} label="Nome" value={contact.business ?? ""} maxLength={120} save={(business) => saveContact({ business })} />
        <ManyFact icon={PawPrint} label="Tipo" value={contact.businessTypes} options={withValue(BUSINESS_TYPES, contact.businessTypes)} save={(businessTypes) => contactNow({ businessTypes })} />
        <PickFact icon={UsersRound} label="Equipe" value={contact.team} options={withValue(TEAMS, contact.team)} save={(team) => contactNow({ team })} />
        <PickFact icon={CircleDollarSign} label="Faturamento" value={contact.revenue} options={withValue(REVENUES, contact.revenue)} save={(revenue) => contactNow({ revenue })} />
        <ManyFact icon={HeartCrack} label="Problemas" value={contact.pains} options={withValue(PAINS, contact.pains)} save={(pains) => contactNow({ pains })} />
        <TextFact icon={MapPin} label="Cidade" value={contact.city ?? ""} maxLength={80} save={(city) => saveContact({ city })} />
        <PickFact icon={Hash} label="Estado" value={contact.uf} options={UFS} save={(uf) => contactNow({ uf })} />
      </section>
      {detail?.others.length ? <section><h3>Outros negócios de {contact.name.split(" ")[0]}</h3>{detail.others.map((item) => <button type="button" className="crm-fact" key={item.id} onClick={() => peek(item.id)}><FactLine icon={item.status === "ganho" ? Trophy : item.status === "perdido" ? ThumbsDown : Package} label={`${funnelLabel(item.funnel)} · ${today0(item.createdAt)}`} value={item.service || (item.status === "ganho" ? "Venda fechada" : item.status === "perdido" ? "Encerrado" : "Em aberto")} /><ChevronRight size={14} /></button>)}</section> : null}
    </div>
  );
}

// ---------- Histórico ----------

const VERSION: Record<string, string> = { completa: "página completa", simples: "página simples" };
const CALL_TEXT: Record<string, string> = { atendeu: "Ligação atendida", nao: "Ligou e não atendeu", depois: "Pediu para ligar depois" };
function eventText({ kind, text, data }: CrmEvent, nameOf: (id: unknown) => string | undefined): string {
  switch (kind) {
    case "entrou": return data.funnel ? (text || `Entrou na ${funnelLabel(data.funnel === "recorrencia" ? "recorrencia" : "aquisicao")}`) : `${text ? "Preencheu o formulário de novo" : "Chegou pelo formulário"}${VERSION[String(data.version)] ? ` da ${VERSION[String(data.version)]}` : ""} · ${channelInfo(siteChannel(String(data.channel))).label}`;
    case "formulario": return "Terminou o formulário";
    case "anuncio": return `${data.again ? "Voltou" : "Chamou no WhatsApp"} por um anúncio da Meta${text ? ` · ${text}` : ""}`;
    case "criou": return data.imported ? "Veio de uma planilha importada" : data.chat ? "Cadastrado pela conversa" : "Cadastrado à mão";
    case "etapa": return `${data.from ? `De ${data.from} para ` : "Foi para "}${text}${data.funnel ? ` (${funnelLabel(data.funnel === "recorrencia" ? "recorrencia" : "aquisicao")})` : ""}`;
    case "ganhou": {
      const money = worth({ month: Number(data.month) || 0, once: Number(data.once) || 0 });
      if (data.recompra) return `Nova venda (recompra)${money ? `: ${money}` : ""}`;
      return money ? `Venda fechada: ${money}` : text || "Venda fechada";
    }
    case "perdeu": return `${data.funnel === "recorrencia" ? "Saiu da recorrência" : "Não fechou"}: ${text}${data.auto ? " (respondeu isso no formulário)" : ""}${data.note ? `. ${data.note}` : ""}`;
    case "reabriu": return "Voltou para o funil";
    case "fez": return `Feito: ${text}`;
    case "projeto": return `Projeto criado: ${text}`;
    case "responsavel": return data.ownerId ? `Passou para ${nameOf(data.ownerId) ?? "outra pessoa"}` : "Ficou sem responsável";
    case "ligacao": return `${CALL_TEXT[String(data.result)] ?? "Ligação"}${text ? `. ${text}` : ""}`;
    default: return text;
  }
}
const EVENT: Record<string, [LucideIcon, string]> = { entrou: [Globe, "violet"], formulario: [ClipboardCheck, "violet"], anuncio: [Megaphone, "blue"], criou: [UserPlus, "violet"], etapa: [ArrowRight, "blue"], ganhou: [Trophy, "green"], perdeu: [ThumbsDown, "red"], reabriu: [RotateCcw, "teal"], fez: [Check, "green"], projeto: [Folder, "violet"], nota: [StickyNote, "amber"], responsavel: [UserRound, "gray"], ligacao: [Phone, "blue"] };

const ANSWERS: [string, string][] = [["nome", "Nome"], ["whatsapp", "WhatsApp"], ["email", "E-mail"], ["negocio", "Negócio"], ["tipo", "Tipo de negócio"], ["cidade", "Cidade"], ["uf", "Estado"], ["funcionarios", "Equipe"], ["problemas", "O que incomoda"], ["faturamento", "Faturamento"], ["ciente", "Assessoria mensal"]];
const FORM_STATE: Record<string, string> = { completo: "Respondeu tudo", parcial: "Parou no meio", desistiu: "Disse que não era para ele" };
/** As respostas entram no histórico, no aviso mais recente daquele formulário. */
function answeredIn(event: CrmEvent, { events, forms }: CrmDetail): CrmForm | undefined {
  if (event.kind !== "formulario" && event.kind !== "entrou") return;
  if (event.kind === "entrou" && events.some((item) => item.kind === "formulario" && item.data.form_id === event.data.form_id)) return;
  return forms.find((item) => item.id === event.data.form_id);
}
function Answers({ form }: { form: CrmForm }) {
  const rows = ANSWERS.flatMap(([key, label]) => { const value = form.answers[key]; const text = Array.isArray(value) ? value.join(", ") : value ? (key === "whatsapp" ? showPhone(String(value)) : String(value)) : ""; return text ? [{ label, text }] : []; });
  return (
    <div className="crm-form">
      <p><span className="rl-tag" data-tone={form.state === "completo" ? "green" : form.state === "parcial" ? "amber" : "red"}>{FORM_STATE[form.state]}</span><small>{form.state === "parcial" ? `Etapa ${form.step} de ${form.total}` : VERSION[form.version]}</small></p>
      {rows.length ? <dl>{rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.text}</dd></div>)}</dl> : null}
    </div>
  );
}
/** Um acontecimento na linha do tempo. No resumo ele vai sem as respostas e sem edição. */
function Happened({ deal, event, detail, brief }: { deal: CrmDeal; event: CrmEvent; detail: CrmDetail; brief?: boolean }) {
  const { members } = useCrm();
  const nameOf = (id: unknown) => members.find((member) => member.id === id)?.name;
  const [Icon, look] = EVENT[event.kind] ?? [Clock, "gray"];
  const form = brief ? undefined : answeredIn(event, detail);
  return (
    <li data-kind={event.kind}>
      <span className="crm-mark" data-look={look} style={{ width: 28, height: 28 }}><Icon size={14} /></span>
      <div>{event.kind === "nota" && !brief ? <Note deal={deal} event={event} /> : <p>{eventText(event, nameOf)}</p>}<small>{formatDateTime(event.createdAt)}{nameOf(event.memberId) ? ` · ${nameOf(event.memberId)}` : ""}</small>{form ? <Answers form={form} /> : null}</div>
    </li>
  );
}
/** De onde veio e o que aconteceu por último, sem sair do resumo. */
function Recent({ deal, detail, show }: { deal: CrmDeal; detail: CrmDetail | null; show: (tab: Tab) => void }) {
  const page = deal.origin.utm_campaign ?? originLines({ pagina_entrada: deal.origin.pagina_entrada }, false)[0]?.value;
  return (
    <section className="crm-history crm-recent">
      <header><h3>Histórico</h3><button type="button" className="pl-text" onClick={() => show("historico")}>Ver tudo <ChevronRight size={14} /></button></header>
      <button type="button" className="crm-cameby" title="Ver a origem" onClick={() => show("origem")}><ChannelMark id={deal.channel} size={28} /><span><small>Veio de</small><strong>{channelInfo(deal.channel).label}</strong>{page ? <small>{page}</small> : null}</span><ChevronRight size={15} /></button>
      {detail ? <ol>{detail.events.slice(0, 3).map((event) => <Happened key={event.id} deal={deal} event={event} detail={detail} brief />)}</ol> : <VzLoading label="Abrindo histórico…" />}
    </section>
  );
}
const VIEWS = [{ id: "tudo", label: "Tudo" }, { id: "nota", label: "Anotações" }, { id: "contato", label: "Contatos" }] as const;
function History({ deal, detail }: { deal: CrmDeal; detail: CrmDetail | null }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("tudo");
  const shown = detail?.events.filter((event) => view === "tudo" || (view === "nota" ? event.kind === "nota" : ["ligacao", "fez", "anuncio", "entrou"].includes(event.kind)));
  return (
    <div className="crm-history">
      <Picks label="Mostrar" value={view} options={VIEWS} choose={setView} />
      {shown ? shown.length ? (
        <ol>
          {shown.map((event) => <Happened key={event.id} deal={deal} event={event} detail={detail!} />)}
        </ol>
      ) : <p className="crm-nothing">Nada aqui ainda.</p> : <VzLoading label="Abrindo histórico…" />}
    </div>
  );
}

// ---------- Origem ----------

/** O caminho da pessoa até aqui: canal, campanha, anúncio, página e formulário. */
function Path({ deal, detail }: { deal: CrmDeal; detail: CrmDetail | null }) {
  const run = useRun();
  const form = detail?.forms.at(-1);
  const lines = originLines(deal.origin, deal.paid);
  if (form && deal.channel === "site" && cameStraight(deal.origin)) lines.unshift({ label: "Como chegou", value: "Digitou o endereço ou abriu um link direto" });
  const consent = detail?.consents[0];
  const other = form && detail!.forms.length > 1 && form.channel !== deal.channel ? form : null;
  const info = channelInfo(deal.channel);
  return (
    <div className="crm-path">
      <ol>
        <li>
          <ChannelMark id={deal.channel} size={34} />
          <div><small>{info.paid ? "Anúncio" : "Sem anúncio"}</small><ChannelChoice value={deal.channel} choose={(channel) => void run({ action: "editarNegocio", dealId: deal.id, patch: { channel } })} buttonClass="crm-inline"><strong>{info.label}</strong></ChannelChoice></div>
        </li>
        {lines.map((line) => <li key={line.label}><span className="crm-node" /><div><small>{line.label}</small><strong>{line.value}</strong></div></li>)}
        {form ? <li><DoorMark id="site" size={34} /><div><small>Formulário do site</small><strong>{FORM_STATE[form.state]}</strong><em>{VERSION[form.version]}, {formatDateTime(form.createdAt)}</em></div></li>
          : deal.chat ? <li><DoorMark id="whatsapp" size={34} /><div><small>Porta de entrada</small><strong>Direto no WhatsApp</strong></div></li>
          : <li><DoorMark id="manual" size={34} /><div><small>Porta de entrada</small><strong>Cadastro da equipe</strong><em>{formatDateTime(deal.createdAt)}</em></div></li>}
      </ol>
      {other ? <p>Voltou depois por {channelInfo(other.channel).label}{other.origin.utm_campaign ? `, campanha ${other.origin.utm_campaign}` : ""}.</p> : null}
      {form ? <Answers form={form} /> : null}
      {consent ? <div className="crm-consent"><ShieldCheck size={18} /><div><strong>Autorizou o contato</strong><p>“{consent.text}”</p><small>{formatDateTime(consent.receivedAt)}{consent.page ? `, em ${consent.page.replace(/^https?:\/\//, "").split("?")[0]}` : ""}{consent.policyVersion ? `. Política de ${consent.policyVersion}` : ""}{consent.ip ? `. IP ${consent.ip}` : ""}</small></div></div> : null}
    </div>
  );
}

// ---------- As três formas ----------

type Tab = "resumo" | "historico" | "origem";
const TABS: Record<Tab, string> = { resumo: "Resumo", historico: "Histórico", origem: "Origem" };
function Tabs({ tabs, tab, choose }: { tabs: Tab[]; tab: Tab; choose: (tab: Tab) => void }) {
  return <nav className="os-tabs" aria-label="Ficha do lead">{tabs.map((id) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => choose(id)}>{TABS[id]}</button>)}</nav>;
}
function Remove({ deal, gone }: { deal: CrmDeal; gone: () => void }) {
  const run = useRun();
  const { confirm, ConfirmDialog } = useConfirm();
  const { full, today } = useCrm();
  if (!full) return null;
  return <><button type="button" className="pl-text crm-remove" data-danger onClick={async () => {
    if (!(await confirm({ title: `Apagar ${contactTitle(deal.contact)}?`, message: `${invitesAhead(deal, today).length ? "A reunião marcada é cancelada e os convidados recebem o aviso. " : ""}Somem a ficha, as anotações e os próximos passos. A conversa do WhatsApp e o registro da autorização continuam guardados. Se só não fechou, use Não fechou.`, confirmLabel: "Apagar lead", danger: true }))) return;
    if (!(await run({ action: "apagar", dealId: deal.id }))) gone();
  }}><Trash2 size={15} /> Apagar lead</button>{ConfirmDialog}</>;
}
/** O miolo da barra lateral e do painel da conversa. */
function Panel({ dealId, move, inChat, aim = 0, gone, tools }: { dealId: string; move: Move; inChat?: boolean; aim?: number; gone: () => void; tools: ReactNode }) {
  const { deal, detail, problem } = useLead(dealId);
  const [tab, setTab] = useState<Tab>("resumo");
  const [aimed, setAimed] = useState(aim);
  if (aimed !== aim) { setAimed(aim); if (aim) setTab("resumo"); }
  const body = useRef<HTMLDivElement>(null);
  // Veio pelo ícone de tarefas: elas ficam no topo da barra.
  useEffect(() => {
    const now = aim ? body.current?.querySelector(".crm-now") : null;
    if (now && body.current) body.current.scrollTop += now.getBoundingClientRect().top - body.current.getBoundingClientRect().top - 14;
  }, [aim]);
  if (!deal) return null;
  return (
    <>
      <header className="crm-panelhead"><Identity deal={deal} size={52} /><div className="crm-paneltools">{tools}</div></header>
      <div className="crm-panelbody" ref={body}>
        <Actions deal={deal} detail={detail} inChat={inChat} />
        {problem ? <div className="rl-alert" role="alert"><span>{problem}</span></div> : null}
        <Stages deal={deal} move={move} />
        <DealTags deal={deal} />
        <Tabs tabs={["resumo", "historico", "origem"]} tab={tab} choose={setTab} />
        {tab === "resumo" ? <><Now deal={deal} /><Recent deal={deal} detail={detail} show={setTab} /><Discover deal={deal} /><Facts deal={deal} detail={detail} /><Remove deal={deal} gone={gone} /></>
          : tab === "historico" ? <History deal={deal} detail={detail} /> : <Path deal={deal} detail={detail} />}
      </div>
    </>
  );
}
const covered = () => Boolean(document.querySelector('[data-slot="dialog-content"], [data-slot="popover-content"], [role="alertdialog"]'));
export function LeadDrawer({ deal, move, aim, leaving, close }: { deal: CrmDeal; move: Move; aim?: number; leaving?: boolean; close: () => void }) {
  const { open } = useCrm();
  const box = useRef<HTMLElement>(null);
  const leave = useRef(close);
  useEffect(() => { leave.current = close; });
  // Trocar de lead mantém a barra: ao fechar, o foco volta para o último cartão clicado.
  const before = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(from)) before.current = from;
    box.current?.focus({ preventScroll: true });
  }, [deal.id]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !covered()) leave.current(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => () => {
    const now = document.activeElement;
    if ((!now || now === document.body || !now.isConnected) && before.current?.isConnected) before.current.focus({ preventScroll: true });
  }, []);
  return (
    <aside className="crm-drawer" ref={box} tabIndex={-1} data-leaving={leaving} inert={leaving} aria-label={`Lead ${contactTitle(deal.contact)}`}>
      <Panel key={deal.id} dealId={deal.id} move={move} aim={aim} gone={close} tools={<><button type="button" className="crm-icon" aria-label="Abrir ficha inteira" title="Abrir ficha inteira" onClick={() => open(deal.id)}><Maximize2 size={16} /></button><button type="button" className="crm-icon" aria-label="Fechar" title="Fechar" onClick={close}><X size={18} /></button></>} />
    </aside>
  );
}
export function LeadSide({ dealId, move, close }: { dealId: string; move: Move; close: () => void }) {
  const { open } = useCrm();
  return <Panel key={dealId} dealId={dealId} move={move} inChat gone={close} tools={<><button type="button" className="crm-icon" aria-label="Abrir ficha inteira" title="Abrir ficha inteira" onClick={() => open(dealId)}><Maximize2 size={16} /></button><button type="button" className="crm-icon" aria-label="Fechar painel" title="Fechar painel" onClick={close}><X size={18} /></button></>} />;
}

export function LeadPage({ dealId, move, back }: { dealId: string; move: Move; back: () => void }) {
  const { data, today } = useCrm();
  const { deal, detail, problem } = useLead(dealId);
  const [tab, setTab] = useState<Tab>("historico");
  const goBack = <button type="button" className="pc-back" onClick={back}><ArrowLeft size={16} /> Voltar</button>;
  if (!deal) return <>{goBack}{problem ? <div className="rl-alert" role="alert"><span>{problem}</span></div> : <VzLoading label="Abrindo lead…" />}</>;
  return (
    <>
      {goBack}
      <section className="pl-surface crm-hero">
        <div><Identity deal={deal} size={72} level={1} /><DealTags deal={deal} /></div>
        <dl>
          <div><dt>Valor</dt><dd>{deal.monthCents ? <>{reais(deal.monthCents)}<small>por mês</small></> : deal.onceCents ? <>{reais(deal.onceCents)}<small>avulso</small></> : "–"}</dd></div>
          <div><dt>Chance</dt><dd>{deal.status === "aberto" ? `${data.stages.find((stage) => stage.id === deal.stageId)?.chance ?? 0}%` : deal.status === "ganho" ? "100%" : "0%"}</dd></div>
          <div><dt>Chegou</dt><dd>{dayWord(isoDateInSaoPaulo(Date.parse(deal.createdAt)), today)}</dd></div>
        </dl>
        <Actions deal={deal} detail={detail} />
      </section>
      {problem ? <div className="rl-alert" role="alert"><span>{problem}</span></div> : null}
      <Stages deal={deal} move={move} />
      <div className="crm-sheet">
        <div><section className="pl-surface"><Now deal={deal} /><Discover deal={deal} /><Facts deal={deal} detail={detail} /><Remove deal={deal} gone={back} /></section></div>
        <section className="pl-surface">
          <Tabs tabs={["historico", "origem"]} tab={tab} choose={setTab} />
          {tab === "historico" ? <History deal={deal} detail={detail} /> : <Path deal={deal} detail={detail} />}
        </section>
      </div>
    </>
  );
}
