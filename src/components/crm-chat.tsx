"use client";
// A conversa do WhatsApp da Vizantu dentro do CRM.
import { Archive, ArchiveRestore, ArrowLeft, ExternalLink, FileText, History, MapPin, MessageCircle, Play, Search, Send, UserPlus, UserRound, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { clock, dayWord, dealWorth, moment, StageChoice, type Act } from "@/components/crm-parts";
import { InlineNotes } from "@/components/project-controls";
import { foldText } from "@/components/task-options";
import { VzLoading } from "@/components/vz/loading";
import { isoDateInSaoPaulo, todayIso } from "@/lib/dates";
import { contactTitle } from "@/lib/crm/figures";
import { KIND_LABEL } from "@/lib/crm/message";
import { channelInfo } from "@/lib/crm/origin";
import { showPhone } from "@/lib/crm/phone";
import type { CrmChat, CrmData, CrmDeal, CrmMessage, WhatsappLink } from "@/lib/crm/types";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, type SendRequest } from "@/lib/send-request";

const EVERY = 7000;
/** Repete enquanto a aba está na frente. */
function usePolling(run: () => void, every: number) {
  useEffect(() => {
    const timer = window.setInterval(() => document.visibilityState === "visible" && run(), every);
    return () => window.clearInterval(timer);
  }, [run, every]);
}

/** Endereço no texto vira link; o resto continua texto puro. */
function Words({ text }: { text: string }) {
  return text.split(/(https?:\/\/[^\s<>"]+)/g).map((part, index) => (index % 2 ? <a key={index} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a> : part));
}

const seconds = (total = 0) => `${Math.floor(total / 60)}:${String(Math.round(total) % 60).padStart(2, "0")}`;
/** Foto e áudio só são buscados quando a pessoa pede: cada um é um pedido ao serviço. */
function Media({ message }: { message: CrmMessage }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = `/api/crm/midia/${message.id}`;
  const { kind, media } = message;
  if (failed) return <span className="crm-media">{KIND_LABEL[kind]}. Não está mais disponível aqui, abra no celular.</span>;
  if (kind === "documento") return <a className="crm-media" href={src} target="_blank" rel="noopener"><FileText size={18} /> {media?.name || "Documento"}</a>;
  if (kind === "local") return <span className="crm-media"><MapPin size={18} /> Localização</span>;
  if (kind === "contato") return <span className="crm-media"><UserRound size={18} /> Contato</span>;
  if (!["imagem", "figurinha", "audio", "video"].includes(kind)) return <span className="crm-media">{KIND_LABEL[kind]}</span>;
  if (!open) return <button type="button" className="crm-media" onClick={() => setOpen(true)}><Play size={16} /> {KIND_LABEL[kind]}{media?.seconds ? ` · ${seconds(media.seconds)}` : ""}</button>;
  if (kind === "audio") return <audio controls autoPlay src={src} onError={() => setFailed(true)} />;
  if (kind === "video") return <video controls autoPlay src={src} onError={() => setFailed(true)} />;
  // eslint-disable-next-line @next/next/no-img-element -- vem do serviço de WhatsApp, sem tamanho conhecido
  return <a href={src} target="_blank" rel="noopener"><img src={src} alt={KIND_LABEL[kind]} data-kind={kind} onError={() => setFailed(true)} /></a>;
}

export function ChatPane({ chatId, request, canSend, changed, members }: { chatId: string; request: SendRequest; canSend: boolean; changed?: () => void; members?: Map<string, string> }) {
  const [messages, setMessages] = useState<CrmMessage[] | null>(null);
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"" | "enviar" | "historico" | "antes">("");
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const url = `/api/crm/conversas/${chatId}`;
  const today = todayIso();

  const load = useCallback(async () => {
    try {
      const response = await request(url);
      if (!response.ok) return setProblem(await responseError(response, "abrir a conversa"));
      const next: { messages: CrmMessage[]; more: boolean } = await response.json();
      setProblem("");
      // As mais antigas que a pessoa já abriu continuam na tela.
      setMessages((current) => {
        const first = next.messages[0]?.sentAt ?? "";
        const older = (current ?? []).filter((item) => item.sentAt < first);
        if (!older.length) setMore(next.more);
        return [...older, ...next.messages];
      });
      void request(url, jsonBody("POST", { action: "lida" }));
    } catch { setProblem(networkError("abrir a conversa")); }
  }, [request, url]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca a conversa ao abrir
  useEffect(() => { void load(); }, [load]);
  usePolling(load, EVERY);
  useLayoutEffect(() => { if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [messages]);

  async function post(body: Record<string, unknown>, action: string) {
    setProblem("");
    try {
      const response = await request(url, jsonBody("POST", body));
      if (response.ok) return await response.json();
      setProblem(await responseError(response, action));
    } catch { setProblem(networkError(action)); }
    return null;
  }
  async function send() {
    const text = draft.trim();
    if (!text || busy || !canSend) return;
    setBusy("enviar");
    stick.current = true;
    if (await post({ action: "enviar", text }, "enviar a mensagem")) { setDraft(""); await load(); changed?.(); }
    setBusy("");
  }
  async function history() {
    setBusy("historico");
    setNote("");
    const result = await post({ action: "historico" }, "trazer as mensagens antigas");
    if (result) { setNote(result.added ? `${result.added} mensagens trazidas.` : "Nada novo para trazer. Se o celular estiver sem internet, tente depois."); await load(); changed?.(); }
    setBusy("");
  }
  async function before() {
    if (!messages?.length) return;
    setBusy("antes");
    stick.current = false;
    const height = box.current?.scrollHeight ?? 0;
    try {
      const response = await request(`${url}?antes=${encodeURIComponent(messages[0].sentAt)}`);
      if (response.ok) {
        const next = await response.json();
        setMessages([...next.messages, ...messages]);
        setMore(next.more);
        requestAnimationFrame(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight - height; });
      }
    } catch { setProblem(networkError("abrir as mensagens antigas")); }
    setBusy("");
  }

  return (
    <div className="crm-chat">
      <div className="crm-messages" ref={box} tabIndex={0} aria-label="Mensagens" onScroll={(event) => { const el = event.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {messages === null && !problem ? <VzLoading label="Abrindo conversa…" /> : null}
        {messages ? (
          <div className="crm-older">
            {more ? <button type="button" className="pl-text" disabled={Boolean(busy)} onClick={() => void before()}>{busy === "antes" ? "Abrindo…" : "Ver mensagens anteriores"}</button> : <button type="button" className="pl-text" disabled={Boolean(busy) || !canSend} onClick={() => void history()}><History size={14} /> {busy === "historico" ? "Buscando no celular…" : "Trazer mensagens antigas"}</button>}
            {note ? <small role="status">{note}</small> : null}
          </div>
        ) : null}
        {messages?.length === 0 ? <p className="crm-nothing">Nenhuma mensagem guardada ainda.</p> : null}
        {messages?.map((message, index) => {
          const day = isoDateInSaoPaulo(Date.parse(message.sentAt));
          const newDay = !index || isoDateInSaoPaulo(Date.parse(messages[index - 1].sentAt)) !== day;
          return (
            <div key={message.id} className="crm-row">
              {newDay ? <small className="crm-day">{dayWord(day, today)}</small> : null}
              <div className="crm-bubble" data-mine={message.mine} data-gone={message.kind === "apagada"}>
                {message.kind === "apagada" ? <p>Mensagem apagada</p> : <>{message.kind !== "texto" ? <Media message={message} /> : null}{message.text ? <p><Words text={message.text} /></p> : null}</>}
                <small>{message.mine && message.memberId && members?.get(message.memberId) ? members.get(message.memberId) + " · " : ""}{clock(message.sentAt)}</small>
              </div>
            </div>
          );
        })}
      </div>
      {problem ? <p className="crm-problem" role="alert">{problem}</p> : null}
      <form className="crm-composer" onSubmit={(event) => { event.preventDefault(); void send(); }}>
        <InlineNotes aria-label="Mensagem" placeholder={canSend ? "Escreva a mensagem" : "O WhatsApp não está ligado"} disabled={!canSend} maxLength={4000} value={draft} onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia("(hover: hover)").matches) { event.preventDefault(); void send(); } }} />
        <button type="submit" className="os-new" aria-label="Enviar" disabled={!draft.trim() || !canSend || Boolean(busy)}><Send size={17} /></button>
      </form>
    </div>
  );
}

/** Se o número está ligado e se as mensagens chegam aqui. */
export function LinkBar({ link, change }: { link: WhatsappLink; change: (body: Record<string, unknown>) => Promise<string | undefined> }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const { confirm, ConfirmDialog } = useConfirm();
  async function connect() {
    if (link.taken && !(await confirm({ title: "Trazer as mensagens para cá?", message: "Outro sistema recebe hoje as mensagens deste número. Ao ligar aqui, ele para de receber.", confirmLabel: "Trazer para cá" }))) return;
    setBusy(true);
    setProblem((await change({ action: "ligar", replace: link.taken })) ?? "");
    setBusy(false);
  }
  const text = !link.configured ? "O WhatsApp da Vizantu não está ligado neste servidor, então aqui não chega nem sai mensagem."
    : link.problem ? "O serviço de WhatsApp não respondeu agora. Tente de novo em alguns minutos."
    : !link.online ? "O número da Vizantu está desconectado. Leia o QR Code no painel da Stevo para voltar."
    : !link.receiving ? (link.taken ? "Outro sistema recebe as mensagens deste número. Você já pode enviar por aqui, mas as respostas não chegam." : `Falta um passo: ligar o recebimento, para as mensagens novas caírem aqui.${link.other ? ` ${link.other} continua recebendo também.` : ""}`) : "";
  if (!text && !problem) return null;
  return (
    <div className="rl-alert" role={problem ? "alert" : undefined}>
      <span>{problem || text}</span>
      {link.configured && link.online && !link.receiving ? <button type="button" disabled={busy} onClick={() => void connect()}>{busy ? "Ligando…" : "Receber aqui"}</button> : null}
      {ConfirmDialog}
    </div>
  );
}

const VIEWS = [{ id: "todas", label: "Todas" }, { id: "nao-lidas", label: "Não lidas" }, { id: "sem-lead", label: "Sem cadastro" }, { id: "arquivadas", label: "Arquivadas" }];
/** O negócio que a conversa representa: o aberto, ou o mais recente. */
export const dealOf = (deals: CrmDeal[], contactId: string | null) => (contactId ? deals.filter((deal) => deal.contactId === contactId).sort((a, b) => Number(b.status === "aberto") - Number(a.status === "aberto") || b.createdAt.localeCompare(a.createdAt))[0] : undefined);

export function CrmChats({ data, link, changeLink, request, act, openId, choose, openLead, register, reload, members }: {
  data: CrmData; link: WhatsappLink | null; changeLink: (body: Record<string, unknown>) => Promise<string | undefined>; request: SendRequest; act: Act; openId: string; choose: (id: string) => void;
  openLead: (id: string) => void; register: (chat: CrmChat) => void; reload: () => Promise<void>; members: Map<string, string>;
}) {
  const [chats, setChats] = useState<CrmChat[] | null>(null);
  const [problem, setProblem] = useState("");
  const [view, setView] = useState("todas");
  const [query, setQuery] = useState("");
  const today = todayIso();
  const load = useCallback(async () => {
    try {
      const response = await request("/api/crm/conversas");
      if (!response.ok) return setProblem(await responseError(response, "abrir as conversas"));
      setChats((await response.json()).chats);
      setProblem("");
    } catch { setProblem(networkError("abrir as conversas")); }
  }, [request]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca a lista ao abrir, e de novo quando o CRM muda
  useEffect(() => { void load(); }, [load, data]);
  usePolling(load, EVERY);
  const contacts = useMemo(() => new Map(data.deals.map((deal) => [deal.contactId, deal.contact])), [data.deals]);
  const nameOf = (chat: CrmChat) => { const contact = contacts.get(chat.contactId ?? ""); return contact ? contactTitle(contact) : chat.name || showPhone(chat.phone) || "Sem nome"; };
  const open = chats?.find((chat) => chat.id === openId);
  const deal = open && dealOf(data.deals, open.contactId);
  const list = (chats ?? []).filter((chat) => (view === "arquivadas") === chat.archived && (view !== "nao-lidas" || chat.unread > 0) && (view !== "sem-lead" || !chat.contactId) && foldText([nameOf(chat), chat.name, contacts.get(chat.contactId ?? "")?.name, chat.phone, showPhone(chat.phone)].join(" ")).includes(foldText(query)));
  async function archive(chat: CrmChat) {
    await request(`/api/crm/conversas/${chat.id}`, jsonBody("POST", { action: "arquivar", archived: !chat.archived }));
    choose("");
    await load();
  }

  return (
    <>
      {link ? <LinkBar link={link} change={changeLink} /> : null}
      {problem ? <div className="rl-alert" role="alert"><span>{problem}</span><button type="button" onClick={() => void load()}>Tentar de novo</button></div> : null}
      <section className="pl-surface crm-talk" data-open={Boolean(open)}>
        <aside>
          <label className="pl-search"><Search size={16} /><input type="search" aria-label="Buscar conversa" placeholder="Buscar nome ou número" value={query} onChange={(event) => setQuery(event.target.value)} />{query ? <button type="button" aria-label="Limpar busca" onClick={() => setQuery("")}><X size={14} /></button> : null}</label>
          <div className="crm-views" role="group" aria-label="Mostrar">{VIEWS.map((item) => <button type="button" key={item.id} aria-pressed={view === item.id} onClick={() => setView(item.id)}>{item.label}</button>)}</div>
          {chats === null && !problem ? <VzLoading label="Abrindo conversas…" /> : null}
          <ul>
            {list.map((chat) => (
              <li key={chat.id}>
                <button type="button" aria-current={chat.id === openId} onClick={() => choose(chat.id)}>
                  <Avatar name={nameOf(chat)} size={42} />
                  <span><strong>{nameOf(chat)}</strong><small>{chat.lastMine ? "Você: " : ""}{chat.lastText}</small></span>
                  <span><time>{chat.lastAt ? moment(chat.lastAt, today) : ""}</time>{chat.unread && chat.id !== openId ? <b>{chat.unread}</b> : !chat.contactId ? <em>Sem cadastro</em> : null}{chat.ad ? <em data-ad>Anúncio Meta</em> : null}</span>
                </button>
              </li>
            ))}
          </ul>
          {chats && !list.length ? <p className="crm-nothing">{chats.length ? "Nenhuma conversa aqui." : link?.receiving ? "As conversas aparecem assim que chegar a primeira mensagem." : "Nenhuma conversa ainda."}</p> : null}
        </aside>
        {open ? (
          <div className="crm-open">
            <header>
              <button type="button" className="crm-back" aria-label="Voltar para as conversas" onClick={() => choose("")}><ArrowLeft size={18} /></button>
              <Avatar name={nameOf(open)} size={42} />
              <div><h2>{nameOf(open)}</h2><small>{[deal?.contact.business ? deal.contact.name : "", showPhone(open.phone)].filter(Boolean).join(" · ")}</small></div>
              <div className="crm-openacts">
                {deal ? <button type="button" className="pc-manage" onClick={() => openLead(deal.id)}>Ver lead</button> : <button type="button" className="os-new" onClick={() => register(open)}><UserPlus size={16} /> Cadastrar lead</button>}
                <button type="button" className="crm-icon" aria-label={open.archived ? "Tirar do arquivo" : "Arquivar conversa"} title={open.archived ? "Tirar do arquivo" : "Arquivar conversa"} onClick={() => void archive(open)}>{open.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}</button>
              </div>
            </header>
            {deal ? <div className="crm-context">{deal.status === "aberto" ? <StageChoice stages={data.stages} value={deal.stageId} buttonClass="crm-stagepick" choose={(stageId) => void act({ action: "mover", dealId: deal.id, stageId })} /> : <span className="rl-tag" data-tone={deal.status === "ganho" ? "green" : "red"}>{deal.status === "ganho" ? "Vendido" : "Perdido"}</span>}<span>{dealWorth(deal) || "Sem valor ainda"}</span><span>{channelInfo(deal.channel).label}</span></div> : open.ad ? <div className="crm-context"><span className="rl-tag" data-tone="violet">Anúncio Meta</span><span>{open.ad.title || open.ad.body}</span></div> : null}
            <ChatPane key={open.id} chatId={open.id} request={request} canSend={Boolean(link?.configured)} members={members} changed={() => { void load(); void reload(); }} />
          </div>
        ) : (
          <div className="crm-pick"><MessageCircle size={30} /><p>Escolha uma conversa.</p></div>
        )}
      </section>
    </>
  );
}

/** A mesma conversa, dentro da ficha do lead. */
export function LeadChat({ deal, chatId, link, request, opened, members }: { deal: CrmDeal; chatId: string | null; link: WhatsappLink | null; request: SendRequest; opened: (chatId: string) => void; members: Map<string, string> }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function start() {
    setBusy(true);
    try {
      const response = await request("/api/crm/conversas", jsonBody("POST", { contactId: deal.contactId }));
      if (response.ok) opened((await response.json()).chatId);
      else setProblem(await responseError(response, "abrir a conversa"));
    } catch { setProblem(networkError("abrir a conversa")); }
    setBusy(false);
  }
  if (chatId) return <ChatPane key={chatId} chatId={chatId} request={request} canSend={Boolean(link?.configured)} members={members} />;
  return (
    <div className="crm-pick">
      <MessageCircle size={30} />
      <p>{deal.contact.phone ? `Ainda não há conversa com ${deal.contact.name} por aqui.` : "Este lead está sem WhatsApp. Complete o número ao lado."}</p>
      {problem ? <p role="alert">{problem}</p> : null}
      {deal.contact.phone ? <div className="pl-actions">{link?.configured ? <button type="button" className="os-new" disabled={busy} onClick={() => void start()}>Começar conversa</button> : null}<a className="pc-manage" href={`https://wa.me/${deal.contact.phone}`} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Abrir no WhatsApp</a></div> : null}
    </div>
  );
}
