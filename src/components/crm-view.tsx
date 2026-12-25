"use client";
import { Columns3, Plus, Sparkles, Trophy, TrendingUp } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CrmAgenda } from "@/components/crm-agenda";
import { CrmBoard, type BoardFilter } from "@/components/crm-board";
import { CrmChats } from "@/components/crm-chat";
import { FunnelDialog, LoseDialog, NewLead, WinDialog } from "@/components/crm-dialogs";
import { CrmLead } from "@/components/crm-lead";
import { CrmLinks } from "@/components/crm-links";
import { type Act, worth } from "@/components/crm-parts";
import { CrmResults } from "@/components/crm-results";
import { reais } from "@/components/finance-month";
import { celebrateFrom } from "@/lib/celebrate";
import { currentMonthKey, todayIso } from "@/lib/dates";
import { attention, forecast, inPeriod, openActivities, sum } from "@/lib/crm/figures";
import type { CrmChat, CrmData, CrmDeal, WhatsappLink } from "@/lib/crm/types";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import { useScreenRefresh } from "@/lib/use-live-refresh";

const TABS = [{ id: "funil", label: "Funil" }, { id: "conversas", label: "Conversas" }, { id: "agenda", label: "Agenda" }, { id: "resultados", label: "Resultados" }, { id: "links", label: "Links" }] as const;
export type CrmTab = (typeof TABS)[number]["id"];
type Dialog = { kind: "novo"; chat?: CrmChat } | { kind: "ganhar" | "perder"; deal: CrmDeal } | { kind: "funil" } | null;

export function CrmView({ initial, start = {}, members = [], base = "", request = sendRequest }: { initial: CrmData; start?: { aba?: string; lead?: string; conversa?: string }; members?: { id: string; name: string }[]; base?: string; request?: SendRequest }) {
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<CrmTab>(TABS.find((item) => item.id === start.aba)?.id ?? "funil");
  const [lead, setLead] = useState(start.lead ?? "");
  const [chat, setChat] = useState(start.conversa ?? "");
  const [filter, setFilter] = useState<BoardFilter>({ status: "aberto", attention: false });
  const [dialog, setDialog] = useState<Dialog>(null);
  const [problem, setProblem] = useState("");
  const [link, setLink] = useState<WhatsappLink | null>(null);
  const names = useMemo(() => new Map(members.map((member) => [member.id, member.name])), [members]);
  const today = todayIso();

  // Onde a pessoa está fica no endereço: recarregar e voltar funcionam.
  const go = useCallback((next: { tab?: CrmTab; lead?: string; chat?: string }) => {
    const url = new URL(window.location.href);
    const set = (key: string, value?: string) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key));
    set("lead", next.lead);
    set("aba", next.tab && next.tab !== "funil" ? next.tab : undefined);
    set("conversa", next.chat);
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
    setLead(next.lead ?? "");
    setChat(next.chat ?? "");
    if (next.tab) setTab(next.tab);
    if (next.lead) window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const back = () => {
      const query = new URL(window.location.href).searchParams;
      setLead(query.get("lead") ?? "");
      setChat(query.get("conversa") ?? "");
      setTab(TABS.find((item) => item.id === query.get("aba"))?.id ?? "funil");
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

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
      return result;
    } catch { return { error: networkError("salvar") }; }
  }, [request, reload]);
  const changeLink = useCallback(async (body: Record<string, unknown>) => {
    try {
      const response = await request("/api/crm/whatsapp", jsonBody("POST", body));
      if (!response.ok) return await responseError(response, "ligar o WhatsApp");
      setLink(await response.json());
    } catch { return networkError("ligar o WhatsApp"); }
  }, [request]);
  const needsLink = tab === "conversas" || Boolean(lead);
  useEffect(() => {
    if (!needsLink) return;
    let live = true;
    request("/api/crm/whatsapp").then(async (response) => { if (live && response.ok) setLink(await response.json()); }).catch(() => undefined);
    return () => { live = false; };
  }, [needsLink, request]);

  const move = useCallback(async (deal: CrmDeal, stageId: string) => {
    // O cartão muda na hora; se o servidor recusar, volta.
    setData((current) => ({ ...current, deals: current.deals.map((item) => (item.id === deal.id ? { ...item, stageId } : item)) }));
    const { error } = await act({ action: "mover", dealId: deal.id, stageId });
    setProblem(error ?? "");
    if (error) await reload().catch(() => undefined);
  }, [act, reload]);
  const win = (deal: CrmDeal) => setDialog({ kind: "ganhar", deal });
  const lose = (deal: CrmDeal) => setDialog({ kind: "perder", deal });

  const stageOf = new Map(data.stages.map((stage) => [stage.id, stage]));
  const waiting = data.deals.filter((deal) => attention(deal, stageOf.get(deal.stageId), today)).length;
  const open = sum(data.deals.filter((deal) => deal.status === "aberto"));
  const next = forecast(data.deals, data.stages);
  const won = sum(data.deals.filter((deal) => deal.status === "ganho" && inPeriod(deal.closedAt, { from: `${currentMonthKey()}-01`, to: null })));
  const due = data.deals.flatMap(openActivities).filter((item) => item.dueOn <= today).length;
  const count = { conversas: data.unread, agenda: due } as Partial<Record<CrmTab, number>>;

  const dialogs = (
    <>
      {dialog?.kind === "novo" ? <NewLead data={data} chat={dialog.chat} act={act} close={() => setDialog(null)} done={(id) => { setDialog(null); go({ tab, lead: id }); }} /> : null}
      {dialog?.kind === "ganhar" ? <WinDialog deal={dialog.deal} act={act} close={() => setDialog(null)} done={() => { const id = dialog.deal.id; setDialog(null); celebrateFrom(null, 90); go({ tab, lead: id }); }} /> : null}
      {dialog?.kind === "perder" ? <LoseDialog deal={dialog.deal} reasons={data.settings.lostReasons} act={act} close={() => setDialog(null)} done={() => setDialog(null)} /> : null}
      {dialog?.kind === "funil" ? <FunnelDialog data={data} act={act} close={() => setDialog(null)} /> : null}
    </>
  );
  const page = "admin-page dashboard os-dashboard pc-page pl-page rl-page ct-page fn-page crm-page";
  if (lead) return <main className={page}><CrmLead key={lead} dealId={lead} data={data} act={act} request={request} link={link} base={base} members={names} back={() => go({ tab })} open={(id) => go({ tab, lead: id })} win={win} lose={lose} />{dialogs}</main>;

  return (
    <main className={page}>
      <header className="os-title"><h1>CRM</h1><button type="button" className="os-new" onClick={() => setDialog({ kind: "novo" })}><Plus size={17} /> Novo lead</button></header>
      <nav className="os-tabs" aria-label="CRM">
        {TABS.map(({ id, label }) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => go({ tab: id })}>{label}{count[id] ? ` · ${count[id]}` : ""}</button>)}
      </nav>
      {problem ? <div className="rl-alert" role="alert"><span>{problem}</span></div> : null}
      {tab === "funil" ? (
        <>
          <section className="task-queues crm-top" aria-label="Resumo do funil">
            <button type="button" aria-pressed={filter.attention} onClick={() => setFilter({ status: "aberto", attention: !filter.attention })}><span><Sparkles size={15} /> Precisam de você</span><strong>{waiting}</strong><i aria-hidden="true" /></button>
            <button type="button" aria-pressed={filter.status === "aberto" && !filter.attention} onClick={() => setFilter({ status: "aberto", attention: false })}><span><Columns3 size={15} /> Em aberto</span><strong>{open.count}</strong><small>{worth(open) || "Sem valor ainda"}</small></button>
            <button type="button" onClick={() => go({ tab: "resultados" })}><span><TrendingUp size={15} /> Previsão</span><strong>{reais(Math.round((next.month + next.once) / 100) * 100)}</strong><small>Pela chance de cada etapa</small></button>
            <button type="button" aria-pressed={filter.status === "ganho"} onClick={() => setFilter({ status: "ganho", attention: false })}><span><Trophy size={15} /> Vendido no mês</span><strong>{reais(won.month + won.once)}</strong><small>{won.count ? worth(won) : "Nenhuma venda ainda"}</small></button>
          </section>
          {data.deals.length ? <CrmBoard data={data} filter={filter} setFilter={setFilter} open={(id) => go({ tab, lead: id })} move={(deal, stageId) => void move(deal, stageId)} win={win} lose={lose} adjust={() => setDialog({ kind: "funil" })} /> : (
            <div className="rl-empty pl-surface"><Columns3 size={30} /><h2>O funil está pronto</h2><p>Quem preencher o formulário do site cai aqui sozinho. Se já tem alguém em conversa, cadastre agora.</p><div className="pl-actions"><button type="button" className="os-new" onClick={() => setDialog({ kind: "novo" })}>Cadastrar lead</button><button type="button" className="pc-manage" onClick={() => setDialog({ kind: "funil" })}>Ajustar funil</button></div></div>
          )}
        </>
      ) : tab === "conversas" ? (
        <CrmChats data={data} link={link} changeLink={changeLink} request={request} act={act} openId={chat} choose={(id) => go({ tab, chat: id })} openLead={(id) => go({ tab, lead: id })} register={(item) => setDialog({ kind: "novo", chat: item })} reload={reload} members={names} />
      ) : tab === "agenda" ? <CrmAgenda data={data} act={act} open={(id) => go({ tab, lead: id })} />
        : tab === "resultados" ? <CrmResults data={data} adjust={() => setDialog({ kind: "funil" })} /> : <CrmLinks />}
      {dialogs}
    </main>
  );
}
