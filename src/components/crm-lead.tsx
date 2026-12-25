"use client";
// A ficha do lead: etapa, conversa, histórico, dados e de onde ele veio.
import { ArrowLeft, Check, ExternalLink, Folder, Pencil, Plus, RotateCcw, Trash2, Trophy } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { LeadChat } from "@/components/crm-chat";
import { ActivityDialog } from "@/components/crm-dialogs";
import { ago, ChannelChoice, dealWorth, Field, KindIcon, SavedInput, SavedMoney, ServiceChoice, stepWhen, TagChips, TagPicker, worth, type Act } from "@/components/crm-parts";
import { InlineNotes } from "@/components/project-controls";
import { TaskDatePicker } from "@/components/task-options";
import { VzLoading } from "@/components/vz/loading";
import { shortDate } from "@/lib/contract-summary";
import { formatDateTime, isoDateInSaoPaulo, todayIso } from "@/lib/dates";
import { ACTIVITIES, contactTitle, openActivities, stalledDays } from "@/lib/crm/figures";
import { channelInfo, originLines } from "@/lib/crm/origin";
import { showPhone } from "@/lib/crm/phone";
import type { CrmActivity, CrmData, CrmDeal, CrmDetail, CrmEvent, CrmForm, WhatsappLink } from "@/lib/crm/types";
import { networkError, responseError } from "@/lib/request-error";
import type { SendRequest } from "@/lib/send-request";

const VERSION: Record<string, string> = { completa: "página completa", simples: "página simples" };
const FORM_STATE: Record<string, string> = { completo: "Respondeu tudo", parcial: "Parou no meio", desistiu: "Disse que não era para ele" };
function eventText({ kind, text, data }: CrmEvent): string {
  switch (kind) {
    case "entrou": return `${text ? "Preencheu o formulário de novo" : "Chegou pelo formulário"}${VERSION[String(data.version)] ? ` da ${VERSION[String(data.version)]}` : ""} · ${channelInfo(String(data.channel)).label}`;
    case "formulario": return "Terminou o formulário";
    case "anuncio": return `${data.again ? "Voltou" : "Chamou no WhatsApp"} por um anúncio da Meta${text ? ` · ${text}` : ""}`;
    case "criou": return data.chat ? "Cadastrado pela conversa" : "Cadastrado à mão";
    case "etapa": return `${data.from ? `De ${data.from} para ` : "Foi para "}${text}`;
    case "ganhou": return `Venda fechada: ${worth({ month: Number(data.month) || 0, once: Number(data.once) || 0 })}`;
    case "perdeu": return `Não fechou: ${text}${data.auto ? " (respondeu isso no formulário)" : ""}${data.note ? `. ${data.note}` : ""}`;
    case "reabriu": return "Voltou para o funil";
    case "fez": return `${ACTIVITIES.find((item) => item.id === data.kind)?.label ?? "Tarefa"} feita: ${text}`;
    case "projeto": return `Projeto criado: ${text}`;
    default: return text;
  }
}

const ANSWERS: [string, string][] = [["tipo", "Tipo de negócio"], ["cidade", "Cidade"], ["uf", "Estado"], ["funcionarios", "Equipe"], ["problemas", "O que incomoda"], ["faturamento", "Faturamento"], ["ciente", "Investimento"]];
function Answers({ form }: { form: CrmForm }) {
  const rows = ANSWERS.flatMap(([key, label]) => { const value = form.answers[key]; const text = Array.isArray(value) ? value.join(", ") : value ? String(value) : ""; return text ? [{ label, text }] : []; });
  return (
    <div className="crm-form">
      <p><span className="rl-tag" data-tone={form.state === "completo" ? "green" : form.state === "parcial" ? "amber" : "red"}>{FORM_STATE[form.state]}</span><small>{VERSION[form.version]} · {formatDateTime(form.createdAt)}{form.state === "parcial" ? ` · etapa ${form.step} de ${form.total}` : ""}</small></p>
      {rows.length ? <dl className="ct-facts">{rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.text}</dd></div>)}</dl> : null}
    </div>
  );
}

function Steps({ deal, data, move }: { deal: CrmDeal; data: CrmData; move: (stageId: string) => void }) {
  const current = data.stages.findIndex((stage) => stage.id === deal.stageId);
  const stage = data.stages[current];
  const stalled = stalledDays(deal, stage);
  return (
    <>
      <ol className="crm-steps" data-status={deal.status} aria-label="Etapas do funil">
        {data.stages.map((item, index) => (
          <li key={item.id} data-state={deal.status === "ganho" || index < current ? "done" : index === current ? "now" : ""}>
            <button type="button" aria-current={index === current ? "step" : undefined} disabled={deal.status !== "aberto"} title={deal.status === "aberto" && index !== current ? `Mover para ${item.name}` : undefined} onClick={() => index !== current && move(item.id)}>{index < current || deal.status === "ganho" ? <Check size={14} /> : null}<span>{item.name}</span></button>
          </li>
        ))}
      </ol>
      {deal.status === "aberto" ? <p className="crm-since">Nesta etapa {ago(deal.stageSince).replace("agora", "desde agora")}{stalled ? <b> · parado há {stalled} {stalled === 1 ? "dia" : "dias"}</b> : null}</p> : null}
    </>
  );
}

export function CrmLead({ dealId, data, act, request, link, back, open, base, win, lose, members }: {
  dealId: string; data: CrmData; act: Act; request: SendRequest; link: WhatsappLink | null; back: () => void; open: (id: string) => void; base: string;
  win: (deal: CrmDeal) => void; lose: (deal: CrmDeal) => void; members: Map<string, string>;
}) {
  const [detail, setDetail] = useState<CrmDetail | null>(null);
  const [problem, setProblem] = useState("");
  const [tab, setTab] = useState<"historico" | "conversa" | "formulario">("historico");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<CrmActivity | "nova" | null>(null);
  const [extra, setExtra] = useState(0);
  const { confirm, ConfirmDialog } = useConfirm();
  const today = todayIso();
  // O quadro é recarregado a cada mudança; a ficha acompanha.
  const load = useCallback(async () => {
    try {
      const response = await request(`/api/crm/${dealId}`);
      if (!response.ok) return setProblem(await responseError(response, "abrir o lead"));
      setDetail(await response.json());
      setProblem("");
    } catch { setProblem(networkError("abrir o lead")); }
  }, [request, dealId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca a ficha ao abrir e quando o CRM muda
  useEffect(() => { void load(); }, [load, data, extra]);
  const deal = data.deals.find((item) => item.id === dealId) ?? detail?.deal;
  const seen = useRef("");
  useEffect(() => {
    if (!deal || deal.seenAt || seen.current === deal.id) return;
    seen.current = deal.id;
    void act({ action: "visto", dealId: deal.id });
  }, [deal, act]);

  if (!deal) return <><button type="button" className="pc-back" onClick={back}><ArrowLeft size={16} /> CRM</button>{problem ? <div className="rl-alert" role="alert"><span>{problem}</span></div> : <VzLoading label="Abrindo lead…" />}</>;
  const { contact } = deal;
  const run = async (body: Record<string, unknown>) => { const { error } = await act(body); setProblem(error ?? ""); return error; };
  const saveContact = (patch: Record<string, unknown>) => run({ action: "editarContato", contactId: contact.id, patch }).then((error) => { if (error) setProblem(""); return error; });
  const saveDeal = (patch: Record<string, unknown>) => run({ action: "editarNegocio", dealId: deal.id, patch });
  const steps = openActivities(deal);
  const form = detail?.forms.at(-1);
  const consent = detail?.consents[0];
  const other = form && detail!.forms.length > 1 && form.channel !== deal.channel ? form : null;
  async function addNote() {
    if (!note.trim()) return;
    setBusy(true);
    if (!(await run({ action: "nota", dealId: deal!.id, text: note }))) setNote("");
    setBusy(false);
  }
  async function remove() {
    if (!(await confirm({ title: `Apagar ${contactTitle(contact)}?`, message: "Somem a ficha, as anotações e os próximos passos. A conversa do WhatsApp e o registro da autorização continuam guardados. Se só não fechou, use Não fechou.", confirmLabel: "Apagar lead", danger: true }))) return;
    if (!(await run({ action: "apagar", dealId: deal!.id }))) back();
  }

  return (
    <>
      <button type="button" className="pc-back" onClick={back}><ArrowLeft size={16} /> CRM</button>
      <header className="sv-head crm-head">
        <Avatar name={contactTitle(contact)} size={56} />
        <div>
          <h1>{contactTitle(contact)}</h1>
          <p>
            {deal.status !== "aberto" ? <span className="rl-tag" data-tone={deal.status === "ganho" ? "green" : "red"}>{deal.status === "ganho" ? "Vendido" : "Perdido"}{deal.closedAt ? ` em ${shortDate(isoDateInSaoPaulo(Date.parse(deal.closedAt)))}` : ""}</span> : null}
            {contact.business ? <span>{contact.name}</span> : null}
            {contact.phone ? <a href={`https://wa.me/${contact.phone}`} target="_blank" rel="noopener noreferrer">{showPhone(contact.phone)} <ExternalLink size={12} /></a> : null}
            <span>{dealWorth(deal) || "Sem valor ainda"}</span>
          </p>
        </div>
        <div className="pl-actions">
          {deal.status === "aberto" ? <><button type="button" className="pc-manage" onClick={() => lose(deal)}>Não fechou</button><button type="button" className="os-new" onClick={() => win(deal)}><Trophy size={16} /> Vendeu</button></> : null}
          {deal.status !== "aberto" ? <button type="button" className="pc-manage" onClick={() => void run({ action: "reabrir", dealId: deal.id })}><RotateCcw size={15} /> Voltar para o funil</button> : null}
          {deal.status === "ganho" && !deal.projectId ? <button type="button" className="os-new" disabled={busy} onClick={async () => { setBusy(true); await run({ action: "projeto", dealId: deal.id }); setBusy(false); }}><Folder size={16} /> Criar projeto</button> : null}
          {deal.projectId ? <Link className="os-new" href={`${base}/projetos/${deal.projectId}`}><Folder size={16} /> Abrir projeto</Link> : null}
        </div>
      </header>
      {problem ? <div className="rl-alert" role="alert"><span>{problem}</span></div> : null}
      {deal.status === "perdido" ? <div className="rl-alert"><span>Motivo: {deal.lostReason}{deal.lostNote ? `. ${deal.lostNote}` : ""}</span></div> : null}
      <Steps deal={deal} data={data} move={(stageId) => void run({ action: "mover", dealId: deal.id, stageId })} />

      <div className="ct-layout crm-layout">
        <div className="ct-side">
          <section className="pl-surface ct-block">
            <h2>Próximo passo</h2>
            {steps.length ? (
              <ul className="crm-todo">
                {steps.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="crm-check" aria-label={`Concluir ${item.title}`} title="Concluir" onClick={() => void run({ action: "concluir", activityId: item.id })}><Check size={14} /></button>
                    <span><strong>{item.title}</strong><small data-late={item.dueOn < today}><KindIcon kind={item.kind} size={13} /> {stepWhen(item, today)}</small></span>
                    <button type="button" className="crm-icon" aria-label={`Mudar ${item.title}`} onClick={() => setStep(item)}><Pencil size={15} /></button>
                    <button type="button" className="crm-icon" aria-label={`Apagar ${item.title}`} onClick={() => void run({ action: "apagarAtividade", activityId: item.id })}><Trash2 size={15} /></button>
                  </li>
                ))}
              </ul>
            ) : <p>Nada marcado. Lead sem próximo passo esfria.</p>}
            <button type="button" className="pl-text" onClick={() => setStep("nova")}><Plus size={15} /> Marcar próximo passo</button>
          </section>

          <section className="pl-surface ct-block">
            <h2>Negócio</h2>
            <div className="ct-cells">
              <Field label="Serviço" wide>{() => <ServiceChoice value={deal.service ?? ""} choose={(service) => void saveDeal({ service })} />}</Field>
              <SavedMoney label="Valor por mês" cents={deal.monthCents} save={(monthCents) => saveDeal({ monthCents })} />
              <SavedMoney label="Valor avulso" cents={deal.onceCents} save={(onceCents) => saveDeal({ onceCents })} />
              <SavedInput label="Meses de contrato" inputMode="numeric" value={deal.months ? String(deal.months) : ""} save={(value) => saveDeal({ months: value ? Number(value) : null })} />
              <Field label="Deve fechar em">{() => <TaskDatePicker title="Deve fechar em" placeholder="Sem data" value={deal.expectedOn ?? ""} onChange={(expectedOn) => void saveDeal({ expectedOn: expectedOn || null })} />}</Field>
            </div>
            <div className="crm-taglist"><TagChips ids={deal.tagIds} tags={data.tags} /><TagPicker deal={deal} tags={data.tags} act={act} /></div>
          </section>

          <section className="pl-surface ct-block">
            <h2>De onde veio</h2>
            <div className="ct-cells"><Field label="Origem" wide>{() => <ChannelChoice value={deal.channel} choose={(channel) => void saveDeal({ channel })} />}</Field></div>
            {originLines(deal.origin, deal.paid).length ? <dl className="ct-facts crm-origin">{originLines(deal.origin, deal.paid).map((line) => <div key={line.label}><dt>{line.label}</dt><dd>{line.value}</dd></div>)}</dl> : null}
            {other ? <p>Voltou depois por {channelInfo(other.channel).label}{other.origin.utm_campaign ? `, campanha ${other.origin.utm_campaign}` : ""}.</p> : null}
          </section>

          <section className="pl-surface ct-block">
            <h2>Contato</h2>
            <div className="ct-cells">
              <SavedInput label="Nome" wide value={contact.name} maxLength={120} save={(name) => saveContact({ name })} />
              <SavedInput label="Negócio" wide value={contact.business ?? ""} maxLength={120} save={(business) => saveContact({ business })} />
              <SavedInput label="WhatsApp" inputMode="tel" value={showPhone(contact.phone)} save={(phone) => saveContact({ phone })} />
              <SavedInput label="Instagram" value={contact.instagram ? "@" + contact.instagram : ""} save={(instagram) => saveContact({ instagram })} />
              <SavedInput label="E-mail" wide type="email" value={contact.email ?? ""} save={(email) => saveContact({ email })} />
              <SavedInput label="Cidade" value={contact.city ?? ""} save={(city) => saveContact({ city })} />
              <SavedInput label="Estado" maxLength={2} value={contact.uf ?? ""} save={(uf) => saveContact({ uf })} />
              <SavedInput label="Tipo de negócio" wide value={contact.businessTypes.join(", ")} placeholder="Pet shop, clínica…" save={(value) => saveContact({ businessTypes: value.split(",") })} />
              <SavedInput label="Equipe" value={contact.team ?? ""} save={(team) => saveContact({ team })} />
              <SavedInput label="Faturamento" value={contact.revenue ?? ""} save={(revenue) => saveContact({ revenue })} />
            </div>
          </section>
          <button type="button" className="pl-text" data-danger onClick={() => void remove()}><Trash2 size={15} /> Apagar lead</button>
        </div>

        <section className="pl-surface crm-main">
          <nav className="os-tabs" aria-label="Ficha do lead">
            {([["historico", "Histórico"], ["conversa", "Conversa"], ["formulario", "Formulário"]] as const).map(([id, label]) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>{label}</button>)}
          </nav>
          {tab === "historico" ? (
            <div className="crm-history">
              <div className="crm-note">
                <InlineNotes aria-label="Anotação" placeholder="Escreva uma anotação" maxLength={4000} value={note} onChange={(event) => setNote(event.target.value)} />
                <button type="button" className="os-new" disabled={busy || !note.trim()} onClick={() => void addNote()}>Anotar</button>
              </div>
              {detail ? (
                <ol>
                  {detail.events.map((event) => (
                    <li key={event.id} data-kind={event.kind}>
                      <div><p>{eventText(event)}</p><small>{formatDateTime(event.createdAt)}{event.memberId && members.get(event.memberId) ? ` · ${members.get(event.memberId)}` : ""}</small></div>
                      {event.kind === "nota" ? <button type="button" className="crm-icon" aria-label="Apagar anotação" onClick={async () => { if (await confirm({ title: "Apagar anotação?", message: event.text.slice(0, 160), confirmLabel: "Apagar", danger: true })) await run({ action: "apagarNota", eventId: event.id }); }}><Trash2 size={15} /></button> : null}
                    </li>
                  ))}
                </ol>
              ) : <VzLoading label="Abrindo histórico…" />}
              {detail?.others.length ? <div className="crm-others"><h3>Outros negócios com {contact.name}</h3>{detail.others.map((item) => <button type="button" className="pl-text" key={item.id} onClick={() => open(item.id)}>{item.service || "Sem serviço"} · {item.status === "ganho" ? "vendido" : item.status === "perdido" ? "perdido" : "em aberto"} · {shortDate(isoDateInSaoPaulo(Date.parse(item.createdAt)))}</button>)}</div> : null}
            </div>
          ) : tab === "conversa" ? (
            detail ? <LeadChat deal={deal} chatId={detail.chatId} link={link} request={request} members={members} opened={() => setExtra((count) => count + 1)} /> : <VzLoading label="Abrindo conversa…" />
          ) : (
            <div className="crm-history">
              {form ? [...detail!.forms].reverse().map((item) => <Answers form={item} key={item.id} />) : <p className="crm-nothing">Este lead não passou pelo formulário do site.</p>}
              {consent ? <div className="crm-consent"><h3>Autorização para contato</h3><p>“{consent.text}”</p><small>Aceita em {formatDateTime(consent.receivedAt)}{consent.page ? `, em ${consent.page.replace(/^https?:\/\//, "").split("?")[0]}` : ""}{consent.policyVersion ? `. Política de ${consent.policyVersion}` : ""}{consent.ip ? `. IP ${consent.ip}` : ""}</small></div> : null}
            </div>
          )}
        </section>
      </div>
      {step ? <ActivityDialog deal={deal} activity={step === "nova" ? undefined : step} act={act} close={() => setStep(null)} /> : null}
      {ConfirmDialog}
    </>
  );
}
