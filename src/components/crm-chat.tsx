"use client";
// As conversas do número da Vizantu, no jeito do WhatsApp Web: lista, conversa
// e, ao lado, o lead com quem se está falando.
import Link from "next/link";
import { Archive, ArchiveRestore, ArrowLeft, ChevronDown, Clock, EllipsisVertical, Folder, MailOpen, Megaphone, MessageCircle, MessageSquarePlus, PanelRight, Phone, Pin, PinOff, Tag, UserPlus, UserRound, UsersRound, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { useCrm } from "@/components/crm-context";
import { NOBODY, ownerFilterOptions, SearchBox, tagOptions } from "@/components/crm-filters";
import { ChannelMark, StagePill, TagIcon, WhatsappGlyph } from "@/components/crm-icons";
import { CallMenu, LeadSide } from "@/components/crm-lead";
import { Glance } from "@/components/crm-message";
import { ManyChoice, moment } from "@/components/crm-parts";
import { ChatPane, usePolling } from "@/components/crm-talk";
import { ChoiceList, foldText, MenuTitle } from "@/components/task-options";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { VzLoading } from "@/components/vz/loading";
import { contactTitle } from "@/lib/crm/figures";
import { showPhone } from "@/lib/crm/phone";
import type { CrmChat, CrmDeal, CrmReply, WhatsappLink } from "@/lib/crm/types";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody } from "@/lib/send-request";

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

const VIEWS = [{ id: "todas", label: "Todas" }, { id: "nao-lidas", label: "Não lidas" }, { id: "esperando", label: "Esperando você" }, { id: "fora", label: "Fora do funil" }, { id: "arquivadas", label: "Arquivadas" }] as const;
const GROUP_VIEWS = [{ id: "todas", label: "Todos" }, { id: "nao-lidas", label: "Não lidos" }, { id: "clientes", label: "De clientes" }, { id: "arquivadas", label: "Arquivados" }] as const;
type View = (typeof VIEWS)[number]["id"] | (typeof GROUP_VIEWS)[number]["id"];
/** O negócio que a conversa representa: o aberto, ou o mais recente. */
export const dealOf = (deals: CrmDeal[], contactId: string | null) => (contactId ? deals.filter((deal) => deal.contactId === contactId).sort((a, b) => Number(b.status === "aberto") - Number(a.status === "aberto") || b.createdAt.localeCompare(a.createdAt))[0] : undefined);

export function CrmChats({ changeLink, openId, choose, move }: { changeLink: (body: Record<string, unknown>) => Promise<string | undefined>; openId: string; choose: (id: string) => void; move: (deal: CrmDeal, stageId: string) => void }) {
  const { data, link, request, reload, today, files, members, full, register, enroll, talkTo, say } = useCrm();
  const [chats, setChats] = useState<CrmChat[] | null>(null);
  const [replies, setReplies] = useState<CrmReply[]>([]);
  const [problem, setProblem] = useState("");
  const [picked, setPicked] = useState<View>("todas");
  /** A seção escolhida, e a conversa que estava aberta: abrir outra por um atalho leva para a seção dela. */
  const [section, setSection] = useState({ groups: false, at: "" });
  const [query, setQuery] = useState("");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [side, setSide] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 1280px)").matches);
  const [starting, setStarting] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await request("/api/crm/conversas");
      if (!response.ok) return setProblem(await responseError(response, "abrir as conversas"));
      const next = await response.json();
      setChats(next.chats);
      setReplies(next.replies);
      setProblem("");
    } catch { setProblem(networkError("abrir as conversas")); }
  }, [request]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca a lista ao abrir, e de novo quando o CRM muda
  useEffect(() => { void load(); }, [load, data]);
  usePolling(load);
  const open = chats?.find((chat) => chat.id === openId);
  const groups = open && section.at !== openId ? Boolean(open.isGroup) : section.groups;
  const views: readonly { id: View; label: string }[] = groups ? GROUP_VIEWS : VIEWS;
  const view = views.some((item) => item.id === picked) ? picked : "todas";
  // A lista de grupos vem do próprio número: aparece até o grupo que ainda não teve mensagem.
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!groups) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- busca os grupos ao entrar na seção
    setAsking(true);
    request("/api/crm/conversas", jsonBody("POST", { groups: true })).then(async (response) => { if (live && !response.ok) setProblem(await responseError(response, "buscar os grupos")); if (live) await load(); }).catch(() => live && setProblem(networkError("buscar os grupos"))).finally(() => live && setAsking(false));
    return () => { live = false; };
  }, [groups, request, load]);
  const deals = useMemo(() => new Map((chats ?? []).map((chat) => [chat.id, dealOf(data.deals, chat.contactId)])), [chats, data.deals]);
  const nameOf = (chat: CrmChat) => { const deal = deals.get(chat.id); return deal ? contactTitle(deal.contact) : chat.name || showPhone(chat.phone) || (chat.isGroup ? "Grupo" : "Sem nome"); };
  const inside = (chats ?? []).filter((chat) => Boolean(chat.isGroup) === groups);
  const unreadIn = (wanted: boolean) => (chats ?? []).filter((chat) => Boolean(chat.isGroup) === wanted && !chat.archived && chat.unread > 0).length;
  const fits = (chat: CrmChat, wanted: View) => (wanted === "arquivadas") === chat.archived && (wanted !== "nao-lidas" || chat.unread > 0) && (wanted !== "esperando" || Boolean(chat.lastAt && !chat.lastMine)) && (wanted !== "fora" || !deals.get(chat.id)) && (wanted !== "clientes" || Boolean(chat.client));
  const list = inside.filter((chat) => {
    const deal = deals.get(chat.id);
    return fits(chat, view) && (groups || !tagIds.length || tagIds.some((id) => deal?.tagIds.includes(id))) && (groups || !owners.length || (deal ? owners.includes(deal.ownerId ?? NOBODY) : false)) && foldText([nameOf(chat), chat.name, deal?.contact.name, chat.phone, showPhone(chat.phone), chat.client?.name].join(" ")).includes(foldText(query));
  }).sort((a, b) => (groups ? 0 : Number(b.pinned) - Number(a.pinned)) || (b.lastAt ?? "").localeCompare(a.lastAt ?? "") || Number(Boolean(b.client)) - Number(Boolean(a.client)) || nameOf(a).localeCompare(nameOf(b), "pt-BR"));
  const deal = open && deals.get(open.id);
  async function change(chat: CrmChat, body: Record<string, unknown>, done?: string) {
    try {
      const response = await request(`/api/crm/conversas/${chat.id}`, jsonBody("POST", body));
      if (!response.ok) return say(await responseError(response, "mudar a conversa"));
      if (done) say(done);
      await load();
      void reload().catch(() => undefined);
    } catch { say(networkError("mudar a conversa")); }
  }
  /** Sobe na hora; se o servidor recusar, a lista que volta desfaz. */
  function pin(chat: CrmChat) {
    setChats((current) => current?.map((item) => (item.id === chat.id ? { ...item, pinned: !chat.pinned } : item)) ?? current);
    void change(chat, { action: "fixar", pinned: !chat.pinned }, chat.pinned ? "Conversa desafixada" : "Conversa fixada no topo").then(load);
  }
  const menu = (chat: CrmChat) => [
    ...(chat.isGroup ? [] : [{ label: chat.pinned ? "Desafixar" : "Fixar no topo", Icon: chat.pinned ? PinOff : Pin, run: () => pin(chat) }]),
    ...(chat.unread ? [] : [{ label: "Marcar como não lida", Icon: MailOpen, run: () => { if (chat.id === openId) choose(""); void change(chat, { action: "naoLida" }); } }]),
    { label: chat.archived ? "Tirar do arquivo" : "Arquivar", Icon: chat.archived ? ArchiveRestore : Archive, run: () => { if (chat.id === openId) choose(""); void change(chat, { action: "arquivar", archived: !chat.archived }, chat.isGroup ? (chat.archived ? "Grupo de volta à lista" : "Grupo arquivado") : chat.archived ? "Conversa de volta à lista" : "Conversa arquivada"); } },
    ...(chat.isGroup || deals.get(chat.id) ? [] : [{ label: "Colocar no funil", Icon: UserPlus, run: () => { choose(chat.id); setSide(true); void enroll(chat); } }]),
  ];
  const callable = data.deals.filter((item, index, all) => item.contact.phone && all.findIndex((other) => other.contactId === item.contactId) === index);

  return (
    <>
      {link && full ? <LinkBar link={link} change={changeLink} /> : null}
      {problem ? <div className="rl-alert" role="alert"><span>{problem}</span><button type="button" onClick={() => void load()}>Tentar de novo</button></div> : null}
      <section className="crm-talk" data-open={Boolean(open)} data-side={Boolean(open && side)}>
        <aside className="crm-list">
          <header><h2>Conversas</h2>
            {groups ? null : <Popover open={starting} onOpenChange={setStarting}>
              <PopoverTrigger className="crm-icon" aria-label="Nova conversa" title="Nova conversa"><MessageSquarePlus size={19} /></PopoverTrigger>
              <PopoverContent align="end" sideOffset={7} className="choice-popup !p-0 !gap-0"><MenuTitle title="Nova conversa" close={() => setStarting(false)} />{callable.length ? <ChoiceList title="Lead" options={callable.map((item) => ({ id: item.id, label: contactTitle(item.contact), hint: showPhone(item.contact.phone), icon: <Avatar name={contactTitle(item.contact)} imageUrl={item.chat ? files.photo(item.chat.id) : null} size={32} /> }))} selected={[]} choose={(id) => { setStarting(false); talkTo(callable.find((item) => item.id === id)!); }} /> : null}<div className="choice-foot"><button type="button" onClick={() => { setStarting(false); register({ talk: true }); }}>Falar com um número novo</button></div></PopoverContent>
            </Popover>}
          </header>
          {full ? <div className="os-segment crm-sections" role="group" aria-label="Conversas com">
            {[false, true].map((wanted) => { const count = unreadIn(wanted); return <button type="button" key={String(wanted)} aria-pressed={groups === wanted} onClick={() => { setSection({ groups: wanted, at: openId }); setPicked("todas"); }}>{wanted ? <UsersRound size={15} /> : <UserRound size={15} />}{wanted ? "Grupos" : "Pessoas"}{count ? <b>{count}<span className="sr-only"> com mensagem não lida</span></b> : null}</button>; })}
          </div> : null}
          <SearchBox value={query} change={setQuery} label={groups ? "Buscar grupo" : "Buscar conversa"} placeholder={groups ? "Buscar grupo ou cliente" : "Buscar nome ou número"} />
          <div className="crm-views" role="group" aria-label="Mostrar">
            {views.map((item) => { const count = item.id === "todas" || item.id === "arquivadas" ? 0 : inside.filter((chat) => fits(chat, item.id)).length; return <button type="button" key={item.id} aria-pressed={view === item.id} onClick={() => setPicked(item.id)}>{item.label}{count ? ` ${count}` : ""}</button>; })}
            {groups ? null : <><ManyChoice title="Etiquetas" all="Etiqueta" value={tagIds} change={setTagIds} options={tagOptions(data.tags)} buttonClass="crm-viewpick"><Tag size={13} />{tagIds.length ? tagIds.length : ""}<span className="sr-only">Filtrar por etiqueta</span></ManyChoice>
            {full ? <ManyChoice title="Responsável" all="Responsável" value={owners} change={setOwners} options={ownerFilterOptions(members)} buttonClass="crm-viewpick"><UserRound size={13} />{owners.length ? owners.length : ""}<span className="sr-only">Filtrar por responsável</span></ManyChoice> : null}</>}
          </div>
          {chats === null && !problem ? <VzLoading label="Abrindo conversas…" /> : null}
          <ul>
            {list.map((chat) => {
              const mine = deals.get(chat.id);
              const stage = mine?.status === "aberto" ? data.stages.find((item) => item.id === mine.stageId) : undefined;
              const tags = data.tags.filter((tag) => mine?.tagIds.includes(tag.id));
              return (
                <li key={chat.id} data-current={chat.id === openId} data-unread={chat.unread > 0 && chat.id !== openId}>
                  <button type="button" aria-current={chat.id === openId || undefined} onClick={() => choose(chat.id)}>
                    <Avatar name={nameOf(chat)} imageUrl={files.photo(chat.id)} size={49} />
                    <span>
                      <span><strong>{nameOf(chat)}</strong><time>{chat.lastAt ? moment(chat.lastAt, today) : ""}</time></span>
                      <span><small>{chat.lastMine ? "Você: " : ""}{chat.lastText ? <Glance text={chat.lastText} /> : "Sem mensagens"}</small>{chat.scheduled ? <Clock size={14} aria-label="Tem mensagem agendada" /> : null}{chat.unread && chat.id !== openId ? <b>{chat.unread}<span className="sr-only"> não lidas</span></b> : null}</span>
                      {chat.isGroup ? <span className="crm-chatmarks"><span className="crm-pill" data-look={chat.client ? "violet" : "gray"}>{chat.client ? <Folder size={11} /> : null}<span>{chat.client?.name ?? "Sem cliente ligado"}</span></span></span> : <span className="crm-chatmarks">{stage ? <StagePill stage={stage} /> : mine ? <span className="crm-pill" data-look={mine.status === "ganho" ? "green" : "red"}><span>{mine.status === "ganho" ? "Vendido" : "Perdido"}</span></span> : <span className="crm-pill" data-look="gray"><span>Fora do funil</span></span>}{chat.ad && !mine ? <span className="crm-pill" data-look="blue"><Megaphone size={11} /><span>Anúncio</span></span> : null}{tags.slice(0, 4).map((tag) => <span key={tag.id} className="crm-mark" data-look={tag.color} title={tag.name} style={{ width: 19, height: 19 }}><TagIcon icon={tag.icon} size={11} /><span className="sr-only">{tag.name}</span></span>)}</span>}
                    </span>
                  </button>
                  {chat.isGroup ? null : <button type="button" className="crm-chatpin" aria-pressed={chat.pinned} aria-label={`Fixar a conversa com ${nameOf(chat)}`} title={chat.pinned ? "Desafixar" : "Fixar no topo"} onClick={() => pin(chat)}><Pin size={15} /></button>}
                  <ActionMenu label={`Opções da conversa com ${nameOf(chat)}`} items={menu(chat)} className="crm-chatmenu"><ChevronDown size={17} /></ActionMenu>
                </li>
              );
            })}
          </ul>
          {groups && link?.receiving && inside.length && !inside.some((chat) => chat.lastAt && !chat.lastMine) ? <p className="crm-nothing">Ainda não chegou mensagem de grupo. Se os grupos estão conversando, ligue Receber mensagens de grupo no Webhook do número, no painel da Stevo.</p> : null}
          {chats && !list.length ? <p className="crm-nothing">{groups ? (inside.length ? "Nenhum grupo aqui." : asking ? "Buscando os grupos…" : "O número não está em nenhum grupo.") : inside.length ? "Nenhuma conversa aqui." : link?.receiving ? "As conversas aparecem assim que chegar a primeira mensagem." : "Nenhuma conversa ainda."}</p> : null}
        </aside>
        {open ? (
          <>
            <ChatPane key={open.id} chatId={open.id} name={nameOf(open)} group={open.isGroup} deal={deal} unread={open.unread} replies={replies} changed={() => { void load(); void reload().catch(() => undefined); }}
              head={<><button type="button" className="crm-icon crm-back" aria-label="Voltar para as conversas" onClick={() => choose("")}><ArrowLeft size={19} /></button><button type="button" className="crm-chatwho" title={open.isGroup ? "Ver grupo" : "Ver cliente"} onClick={() => setSide(!side)}><Avatar name={nameOf(open)} imageUrl={files.photo(open.id)} size={40} /><span><strong>{nameOf(open)}</strong><small>{open.isGroup ? (open.client ? `Grupo de ${open.client.name}` : "Grupo do WhatsApp") : [deal?.contact.business ? deal.contact.name : "", showPhone(open.phone)].filter(Boolean).join(" · ") || "Ver cliente"}</small></span></button></>}
              tail={<>{deal ? <CallMenu deal={deal} className="crm-icon"><Phone size={18} /><span className="sr-only">Ligar</span></CallMenu> : open.phone ? <a className="crm-icon" href={`tel:+${open.phone}`} aria-label="Ligar" title="Ligar"><Phone size={18} /></a> : null}<ActionMenu label="Opções da conversa" items={menu(open)}><EllipsisVertical size={18} /></ActionMenu><button type="button" className="crm-icon" aria-label={open.isGroup ? "Ver grupo" : "Ver cliente"} title={open.isGroup ? "Ver grupo" : "Ver cliente"} aria-pressed={side} onClick={() => setSide(!side)}><PanelRight size={18} /></button></>} />
            {side ? <aside className="crm-side" aria-label={open.isGroup ? "Grupo" : "Cliente"}>{open.isGroup ? <GroupSide chat={open} name={nameOf(open)} close={() => setSide(false)} /> : deal ? <LeadSide dealId={deal.id} move={move} close={() => setSide(false)} /> : <Stranger chat={open} name={nameOf(open)} close={() => setSide(false)} />}</aside> : null}
          </>
        ) : <div className="crm-pick crm-welcome"><span><WhatsappGlyph size={46} /></span><h2>WhatsApp da Vizantu</h2><p>Escolha uma conversa ao lado. O que você manda daqui sai pelo mesmo número do celular.</p></div>}
      </section>
    </>
  );
}

function ActionMenu({ label, items, className = "crm-icon", children }: { label: string; items: { label: string; Icon: typeof Pin; run: () => void }[]; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger className={className} aria-label={label}>{children}</PopoverTrigger><PopoverContent align="end" sideOffset={4} className="choice-popup crm-menu !p-0 !gap-0">{items.map(({ label: text, Icon, run }) => <button type="button" key={text} onClick={() => { setOpen(false); run(); }}><Icon size={16} />{text}</button>)}</PopoverContent></Popover>;
}
/** O grupo aberto e o cliente que ele atende. */
function GroupSide({ chat, name, close }: { chat: CrmChat; name: string; close: () => void }) {
  const { base, files } = useCrm();
  return (
    <div className="crm-stranger">
      <button type="button" className="crm-icon" aria-label="Fechar painel" onClick={close}><X size={18} /></button>
      <Avatar name={name} imageUrl={files.photo(chat.id)} size={96} />
      <h2>{name}</h2><p>Grupo do WhatsApp</p>
      {chat.client ? <Link className="crm-act" data-look="violet" href={`${base}/projetos/${chat.client.id}`}><i><Folder size={18} /></i>{chat.client.name}</Link> : null}
      <small>{chat.client ? "É neste grupo que o cliente recebe os avisos de aprovação." : "Este grupo não está ligado a nenhum cliente. Para ligar, abra o projeto dele e escolha o grupo em Comunicação."}</small>
    </div>
  );
}
/** Quem escreveu e ainda não está no CRM. */
function Stranger({ chat, name, close }: { chat: CrmChat; name: string; close: () => void }) {
  const { enroll, files } = useCrm();
  const [busy, setBusy] = useState(false);
  return (
    <div className="crm-stranger">
      <button type="button" className="crm-icon" aria-label="Fechar painel" onClick={close}><X size={18} /></button>
      <Avatar name={name} imageUrl={files.photo(chat.id)} size={96} />
      <h2>{name}</h2><p>{showPhone(chat.phone)}</p>
      {chat.ad ? <div className="crm-adcard"><ChannelMark id="meta_ads" size={32} /><span><small>Chegou por um anúncio</small><b>{chat.ad.title || chat.ad.body || "Anúncio da Meta"}</b></span></div> : null}
      <button type="button" className="os-new" disabled={busy} onClick={async () => { setBusy(true); await enroll(chat); setBusy(false); }}><UserPlus size={16} /> {busy ? "Colocando…" : "Colocar no funil"}</button>
      <small><MessageCircle size={13} /> Ainda não é um lead. Se for fornecedor ou amigo, deixe como está.</small>
    </div>
  );
}
