"use client";
import { CalendarDays, ContactRound, Kanban, Link2, MessagesSquare, Plus, Sparkles, TrendingUp, Trophy, Waypoints, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CrmAgenda } from "@/components/crm-agenda";
import { CrmBoard } from "@/components/crm-board";
import { CrmChannels } from "@/components/crm-channels";
import { CrmChats } from "@/components/crm-chat";
import { CrmProvider, serverFiles, type Act, type CrmFiles, type CrmMember, type CrmTools } from "@/components/crm-context";
import { ActivityDialog, LoseDialog, NewLead, WinDialog } from "@/components/crm-dialogs";
import { ChatDocks, NO_DOCKS, withDock, type Dock } from "@/components/crm-docks";
import { Tally } from "@/components/tally";
import { useLinger } from "@/lib/motion";
import { EMPTY_FILTER, type LeadFilter } from "@/components/crm-filters";
import { FunnelDialog } from "@/components/crm-funnel";
import { LeadDrawer, LeadPage } from "@/components/crm-lead";
import { CrmLeads } from "@/components/crm-leads";
import { CrmLinks } from "@/components/crm-links";
import { worth } from "@/components/crm-parts";
import { reais } from "@/components/finance-month";
import { celebrateFrom } from "@/lib/celebrate";
import { attention, forecast, funnelLabel, funnelStages, inPeriod, nextStage, openActivities, sum } from "@/lib/crm/figures";
import { CRM_FUNNELS, type CrmChat, type CrmData, type CrmDeal, type CrmFunnel, type WhatsappLink } from "@/lib/crm/types";
import { normalizePhone, showPhone } from "@/lib/crm/phone";
import { currentMonthKey, todayIso } from "@/lib/dates";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import { useScreenRefresh } from "@/lib/use-live-refresh";

const TABS = [
  { id: "funil", label: "Funil", Icon: Kanban }, { id: "leads", label: "Leads", Icon: ContactRound }, { id: "conversas", label: "Conversas", Icon: MessagesSquare },
  { id: "agenda", label: "Agenda", Icon: CalendarDays }, { id: "canais", label: "Canais", Icon: Waypoints }, { id: "links", label: "Links", Icon: Link2 },
] as const;
export type CrmTab = (typeof TABS)[number]["id"];
/** A aba já se chamou Resultados: endereço guardado continua abrindo. */
const tabOf = (id: string | null | undefined): CrmTab => (id === "resultados" ? "canais" : TABS.find((item) => item.id === id)?.id ?? "funil");
const funnelOf = (id: string | null | undefined): CrmFunnel => (id === "recorrencia" ? "recorrencia" : "aquisicao");
export type CrmStart = { aba?: string; funil?: string; lead?: string; ficha?: string; conversa?: string };
type Place = { tab: CrmTab; funnel: CrmFunnel; lead: string; page: boolean; chat: string };
type Dialog = { kind: "novo"; stageId?: string; funnel?: CrmFunnel; talk?: boolean } | { kind: "ganhar" | "perder"; deal: CrmDeal } | { kind: "agendar"; deal: CrmDeal; day?: string; title?: string } | { kind: "funil" } | null;

export function CrmView({ initial, start = {}, members, me, base = "", request = sendRequest, files = serverFiles }: { initial: CrmData; start?: CrmStart; members: CrmMember[]; me: string; base?: string; request?: SendRequest; files?: CrmFiles }) {
  const [data, setData] = useState(initial);
  const [at, setAt] = useState<Place>({ tab: tabOf(start.aba), funnel: funnelOf(start.funil), lead: start.lead ?? "", page: Boolean(start.ficha), chat: start.conversa ?? "" });
  const [filter, setFilter] = useState<LeadFilter>(EMPTY_FILTER);
  const [dialog, setDialog] = useState<Dialog>(null);
  /** Muda a cada clique no ícone de tarefas: a barra lateral desce até elas. */
  const [aim, setAim] = useState(0);
  const [docks, setDocks] = useState<Dock[]>([]);
  const [toast, setToast] = useState<{ text: string; undo?: () => void; actionLabel?: string } | null>(null);
  const [link, setLink] = useState<WhatsappLink | null>(null);
  const today = todayIso();
  const full = members.find((member) => member.id === me)?.role === "dono";

  // Onde a pessoa está fica no endereço: recarregar e voltar funcionam.
  const go = useCallback((next: Partial<Place>) => {
    const url = new URL(window.location.href);
    const place: Place = { tab: tabOf(url.searchParams.get("aba")), funnel: funnelOf(url.searchParams.get("funil")), lead: "", page: false, chat: "", ...next };
    const set = (key: string, value: string) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key));
    set("aba", place.tab === "funil" ? "" : place.tab);
    set("funil", place.funnel === "aquisicao" ? "" : place.funnel);
    set("lead", place.lead);
    set("ficha", place.lead && place.page ? "1" : "");
    set("conversa", place.chat);
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
    setAt(place);
    if (place.page) window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const back = () => {
      const query = new URL(window.location.href).searchParams;
      setAt({ tab: tabOf(query.get("aba")), funnel: funnelOf(query.get("funil")), lead: query.get("lead") ?? "", page: Boolean(query.get("ficha")), chat: query.get("conversa") ?? "" });
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  const say = useCallback((text: string, undo?: () => void, actionLabel?: string) => setToast({ text, undo, actionLabel }), []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const reload = useCallback(async () => {
    const response = await request("/api/crm");
    if (!response.ok) throw new Error(await responseError(response, "abrir o CRM"));
    setData(await response.json());
  }, [request]);
  useScreenRefresh(reload);
  const act: Act = useCallback(async (body) => {
    try {
      const response = await request("/api/crm", jsonBody("POST", body));
      if (!response.ok) return { error: await responseError(response, "salvar") };
      const result = await response.json();
      await reload().catch(() => undefined);
      // Depois do aviso normal da tela, para este ficar por último e ser lido.
      if (typeof result.warning === "string") window.setTimeout(() => say(result.warning), 0);
      return result;
    } catch { return { error: networkError("salvar") }; }
  }, [request, reload, say]);
  const changeLink = useCallback(async (body: Record<string, unknown>) => {
    try {
      const response = await request("/api/crm/whatsapp", jsonBody("POST", body));
      if (!response.ok) return await responseError(response, "ligar o WhatsApp");
      setLink(await response.json());
    } catch { return networkError("ligar o WhatsApp"); }
  }, [request]);
  const needsLink = at.tab === "conversas" || at.tab === "canais" || Boolean(at.lead) || docks.length > 0;
  useEffect(() => {
    if (!needsLink) return;
    let live = true;
    request("/api/crm/whatsapp").then(async (response) => { if (live && response.ok) setLink(await response.json()); }).catch(() => undefined);
    return () => { live = false; };
  }, [needsLink, request]);

  const move = useCallback(async (deal: CrmDeal, stageId: string) => {
    if (deal.stageId === stageId) return;
    const to = data.stages.find((stage) => stage.id === stageId);
    // O cartão muda na hora; se o servidor recusar, volta.
    setData((current) => ({ ...current, deals: current.deals.map((item) => (item.id === deal.id ? { ...item, stageId, funnel: to?.funnel ?? item.funnel } : item)) }));
    const { error } = await act({ action: "mover", dealId: deal.id, stageId });
    if (error) await reload().catch(() => undefined);
    const switched = to && to.funnel !== deal.funnel;
    say(error ?? `${deal.contact.name} foi para ${to?.name}${switched ? ` (${funnelLabel(to.funnel)})` : ""}`, error ? undefined : () => void act({ action: "mover", dealId: deal.id, stageId: deal.stageId }));
  }, [act, reload, say, data.stages]);
  const talk = useCallback((chatId: string) => go({ tab: "conversas", chat: chatId }), [go]);
  const talkWith = useCallback(async (contactId: string) => {
    try {
      const response = await request("/api/crm/conversas", jsonBody("POST", { contactId }));
      if (!response.ok) return say(await responseError(response, "abrir a conversa"));
      talk((await response.json()).chatId);
      void reload().catch(() => undefined);
    } catch { say(networkError("abrir a conversa")); }
  }, [request, talk, say, reload]);
  // Na aba Conversas a conversa abre nela mesma; em qualquer outra tela, na janelinha do canto.
  const inChats = at.tab === "conversas" && !at.page;
  const talkTo = useCallback(async (deal: CrmDeal) => {
    if (!deal.chat && !deal.contact.phone) return say("Este lead está sem WhatsApp. Preencha o número primeiro.");
    if (inChats) return deal.chat ? talk(deal.chat.id) : talkWith(deal.contactId);
    if (!deal.chat) {
      try {
        const response = await request("/api/crm/conversas", jsonBody("POST", { contactId: deal.contactId }));
        if (!response.ok) return say(await responseError(response, "abrir a conversa"));
        await reload();
      } catch { return say(networkError("abrir a conversa")); }
    }
    setDocks((current) => withDock(current, deal.id));
  }, [inChats, talk, say, talkWith, request, reload]);

  const enrolling = useRef(new Set<string>());
  const enroll = useCallback(async (chat: CrmChat) => {
    if (enrolling.current.has(chat.id)) return;
    enrolling.current.add(chat.id);
    const number = normalizePhone(chat.phone ?? ""), phone = number ? showPhone(number) : "";
    // Já escreveu: entra na etapa seguinte à de quem acabou de chegar.
    const first = funnelStages(data.stages, "aquisicao")[0];
    const stageId = first && (nextStage(data.stages, first) ?? first).id;
    const name = chat.name?.trim() || phone || showPhone(chat.phone) || "Sem nome";
    const { error, dealId, existed } = await act({ action: "criar", chatId: chat.id, contact: { name, phone }, channel: chat.ad ? "meta_ads" : "whatsapp", stageId, ownerId: data.settings.defaultOwnerId ?? me });
    enrolling.current.delete(chat.id);
    if (error) return say(error);
    // Na aba Conversas a barra do lead aparece ao lado da conversa, sozinha.
    if (!inChats) go({ lead: String(dealId) });
    say(existed ? `${name} já estava no funil` : `${name} entrou no funil`, existed || !full ? undefined : () => void act({ action: "apagar", dealId }));
  }, [act, data.stages, data.settings.defaultOwnerId, me, full, inChats, go, say]);

  const tools = useMemo<CrmTools>(() => ({
    data, act, request, reload, members, me, full, base, today, files, link, say, talk, talkTo: (deal) => void talkTo(deal),
    peek: (lead) => { setAim(0); go({ lead }); }, tasks: (lead) => { setAim((n) => n + 1); go({ lead }); }, open: (lead) => go({ lead, page: true }),
    win: (deal) => setDialog({ kind: "ganhar", deal }), lose: (deal) => setDialog({ kind: "perder", deal }), schedule: (deal, day, title) => setDialog({ kind: "agendar", deal, day, title }),
    enroll, register: (from) => setDialog({ kind: "novo", ...from }), adjust: () => setDialog({ kind: "funil" }),
  }), [data, act, request, reload, members, me, full, base, today, files, link, say, talk, talkTo, enroll, go]);

  const activeStages = funnelStages(data.stages, at.funnel);
  const funnelDeals = data.deals.filter((deal) => deal.funnel === at.funnel);
  const stageOf = new Map(activeStages.map((stage) => [stage.id, stage]));
  const waiting = funnelDeals.filter((deal) => attention(deal, stageOf.get(deal.stageId), today)).length;
  const open = sum(funnelDeals.filter((deal) => deal.status === "aberto"));
  const next = forecast(funnelDeals, activeStages);
  const won = sum(funnelDeals.filter((deal) => deal.status === "ganho" && inPeriod(deal.closedAt, { from: `${currentMonthKey()}-01`, to: null })));
  const due = data.deals.filter((deal) => deal.status === "aberto").flatMap(openActivities).filter((item) => item.dueOn <= today).length;
  const count: Partial<Record<CrmTab, [number, string]>> = { conversas: [data.unread, "não lidas"], agenda: [due, "para hoje ou atrasadas"] };
  const close = () => setDialog(null);
  const peeked = at.lead && !at.page ? data.deals.find((deal) => deal.id === at.lead) : undefined;
  const [drawn, leaving] = useLinger(peeked, 230);

  return (
    <CrmProvider value={tools}>
      <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page ct-page fn-page crm-page" data-tab={at.page ? "ficha" : at.tab}>
        {at.lead && at.page ? <LeadPage key={at.lead} dealId={at.lead} move={move} back={() => go({ tab: at.tab })} /> : (
          <>
            <header className="os-title"><h1>CRM</h1><button type="button" className="os-new" onClick={() => setDialog({ kind: "novo", funnel: at.funnel })}><Plus size={17} /> {at.tab === "funil" && at.funnel === "recorrencia" ? "Novo cliente" : "Novo lead"}</button></header>
            <nav className="os-tabs crm-tabs" aria-label="CRM">
              {TABS.map(({ id, label, Icon }) => <button type="button" key={id} aria-current={at.tab === id ? "page" : undefined} onClick={() => go({ tab: id })}><Icon size={16} aria-hidden /> {label}{count[id]?.[0] ? <b>{count[id][0]}<span className="sr-only"> {count[id][1]}</span></b> : null}</button>)}
            </nav>
            {at.tab === "funil" ? (
              <>
                <div className="crm-funnelbar">
                  <div className="os-segment" role="group" aria-label="Escolher funil">
                    {CRM_FUNNELS.map((item) => (
                      <button type="button" key={item.id} aria-pressed={at.funnel === item.id} title={item.hint} onClick={() => go({ tab: "funil", funnel: item.id })}>
                        {item.label} <small>{data.deals.filter((deal) => deal.status === "aberto" && deal.funnel === item.id).length}</small>
                      </button>
                    ))}
                  </div>
                  <p>{CRM_FUNNELS.find((item) => item.id === at.funnel)?.hint}</p>
                </div>
                <section className="task-queues crm-top" aria-label={`Resumo do funil de ${funnelLabel(at.funnel)}`}>
                  <button type="button" aria-pressed={filter.attention} onClick={() => setFilter({ ...EMPTY_FILTER, attention: !filter.attention })}><span><Sparkles size={15} /> Precisam de você</span><strong><Tally>{waiting}</Tally></strong><i aria-hidden="true" /></button>
                  <button type="button" aria-pressed={!filter.attention} onClick={() => setFilter(EMPTY_FILTER)}><span><Kanban size={15} /> {at.funnel === "recorrencia" ? "Clientes ativos" : "Em aberto"}</span><strong><Tally>{open.count}</Tally></strong><small>{worth(open) || "Sem valor ainda"}</small></button>
                  <button type="button" onClick={() => go({ tab: "canais" })}><span><TrendingUp size={15} /> {at.funnel === "recorrencia" ? "Previsão recompra" : "Previsão"}</span><strong><Tally>{reais(Math.round((next.month + next.once) / 100) * 100)}</Tally></strong><small>Pela chance de cada etapa</small></button>
                  <button type="button" onClick={() => { setFilter({ ...EMPTY_FILTER, status: "ganho", funnel: at.funnel }); go({ tab: "leads" }); }}><span><Trophy size={15} /> {at.funnel === "recorrencia" ? "Recompras no mês" : "Vendido no mês"}</span><strong><Tally>{reais(won.month + won.once)}</Tally></strong><small>{won.count ? worth(won) : "Nenhuma venda ainda"}</small></button>
                </section>
                {data.deals.length ? <CrmBoard funnel={at.funnel} filter={filter} setFilter={setFilter} move={(deal, stageId) => void move(deal, stageId)} current={at.lead} /> : (
                  <div className="rl-empty pl-surface"><Kanban size={30} /><h2>O funil está pronto</h2><p>{full ? "Quem preencher o formulário do site cai aqui sozinho. Se já tem uma lista de leads, importe a planilha." : "Aqui aparecem os leads em que você é responsável."}</p>{full ? <div className="pl-actions"><button type="button" className="os-new" onClick={() => go({ tab: "leads" })}>Ir para Leads</button><button type="button" className="pc-manage" onClick={() => setDialog({ kind: "funil" })}>Ajustar funil</button></div> : null}</div>
                )}
              </>
            ) : at.tab === "leads" ? <CrmLeads filter={filter} setFilter={setFilter} current={at.lead} />
              : at.tab === "conversas" ? <CrmChats changeLink={changeLink} openId={at.chat} choose={(chat) => go({ tab: "conversas", chat })} move={move} />
              : at.tab === "agenda" ? <CrmAgenda /> : at.tab === "canais" ? <CrmChannels links={() => go({ tab: "links" })} showLeads={(patch) => { setFilter({ ...EMPTY_FILTER, status: "todos", ...patch }); go({ tab: "leads" }); }} /> : <CrmLinks />}
          </>
        )}
        {drawn ? <LeadDrawer deal={drawn} leaving={leaving} aim={aim} move={move} close={() => go({ tab: at.tab, funnel: at.funnel, chat: at.chat })} /> : null}
        <ChatDocks docks={inChats ? NO_DOCKS : docks} change={setDocks} beside={Boolean(peeked)} show={(lead) => go(at.page ? { lead, page: true } : { lead })} />
        {dialog?.kind === "novo" ? <NewLead stageId={dialog.stageId} funnel={dialog.funnel ?? at.funnel} close={close} done={(id, contactId) => { close(); if (dialog.talk && contactId) void talkWith(contactId); else go({ lead: id }); }} /> : null}
        {dialog?.kind === "ganhar" ? <WinDialog deal={dialog.deal} close={close} done={(nextDeal) => {
          const deal = dialog.deal;
          close();
          celebrateFrom(null, 90);
          const msg = deal.funnel === "recorrencia"
            ? `Nova venda de ${deal.contact.name} registrada · voltou para ${nextDeal?.stageName || "Pós-venda"}`
            : `Venda de ${deal.contact.name} registrada · passou para ${nextDeal?.stageName || "Pós-venda"} na Recorrência`;
          say(msg, nextDeal?.dealId ? () => go({ tab: "funil", funnel: "recorrencia", lead: nextDeal.dealId }) : undefined, "Abrir na Recorrência");
        }} /> : null}
        {dialog?.kind === "perder" ? <LoseDialog deal={dialog.deal} close={close} done={(nextDeal) => {
          const deal = dialog.deal;
          close();
          if (deal.funnel === "recorrencia") {
            say(`${deal.contact.name} saiu da recorrência · foi para ${nextDeal?.stageName || "Reativação"} na Aquisição`, nextDeal?.dealId ? () => go({ tab: "funil", funnel: "aquisicao", lead: nextDeal.dealId }) : undefined, "Ver em Reativação");
          } else {
            say(`${deal.contact.name} saiu do funil`, () => void act({ action: "reabrir", dealId: deal.id }));
          }
        }} /> : null}
        {dialog?.kind === "agendar" ? <ActivityDialog deal={dialog.deal} day={dialog.day} title={dialog.title} close={close} /> : null}
        {dialog?.kind === "funil" ? <FunnelDialog initialFunnel={at.funnel} close={close} /> : null}
        <div className="crm-toast" role="status" data-on={Boolean(toast)}>{toast ? <><span>{toast.text}</span>{toast.undo ? <button type="button" onClick={() => { toast.undo!(); setToast(null); }}>{toast.actionLabel || "Desfazer"}</button> : null}<button type="button" aria-label="Fechar aviso" onClick={() => setToast(null)}><X size={15} /></button></> : null}</div>
      </main>
    </CrmProvider>
  );
}
