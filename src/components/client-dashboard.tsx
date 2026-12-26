"use client";

import { ProjectSelect } from "./project-choice";
import { InlineNotes } from "./project-controls";
import { currentMonthKey as currentPlanMonth, monthLabel, todayIso } from "@/lib/dates";
import { networkError, responseError } from "@/lib/request-error";
import { diffWords, type ApprovalHistoryEntry } from "@/lib/approval-history";
import { emptySections, serializeDescription } from "@/lib/description-sections";
import { AlertCircle, ArrowRight, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Copy, ExternalLink, List, MessageCircleMore, RotateCcw, Sparkles, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { renderMarkdownLite } from "@/components/markdown-lite";
import { Count } from "@/components/vz";
import { DatePicker } from "@/components/vz/date-picker";
import { deadlineNotice } from "@/lib/approval-deadline";
import { ClientMaterial } from "@/components/client-material";
import { IdentificationGate } from "@/components/client-identity";
import { ClientWelcome } from "@/components/client-welcome";
import type { DriveMedia } from "@/lib/drive-media";
import { composeReason, reviewReasons } from "@/lib/review-reasons";
import { cleanReviewerName, findReviewer } from "@/lib/reviewers";
import { canReviewItem } from "@/lib/approval-workflow";
import { organizeClientPackages, type ClientPackageAssignment } from "@/lib/client-packages";
import { burst } from "@/lib/confetti";
import { displayStatus, isCreativeStage, isProblem, isResolvedForClient } from "@/lib/client-steps";
import { ClientCalendar, ClientContentList } from "@/components/client-plan-views";
import { formatMeta } from "@/components/tag-icon";
import { renderScriptView } from "@/components/script-table";
import { descriptionHeadingKey, parseDescription } from "@/lib/description-sections";
import "../app/c/client-dashboard.css";

export type DashboardItem = Partial<ClientPackageAssignment> & {
  planId?: string;
  planTitle?: string;
  planPeriod?: string | null;
  planKind?: string;
  captacaoId?: string | null;
  sequenceOrder?: number;
  id: string;
  name: string;
  status: string;
  dueDate: string | null;
  captacaoLabel: string | null;
  formatLabel: string | null;
  channelLabel: string | null;
  categoryLabel: string | null;
  reference: string | null;
  description: string | null;
  materialLink: string | null;
  approvalStatus: "pending" | "approved" | "changes_requested" | "rejected";
  reviewVersion: number;
  history?: ApprovalHistoryEntry[];
  updatedAt: string;
  /** Fim do prazo desta rodada; vazio enquanto o cliente não foi avisado. */
  approvalDeadline?: string | null;
};

export type DashboardEvent = { id: string; title: string; date: string; eventType: string };

const REVIEWER_KEY = "vizantu-client-reviewer-name";
const PREVIEW_REVIEWER_KEY = "os-preview-reviewer";

// O nome do revisor vive no localStorage, que é externo ao React. Lê-lo no
// initializer de useState faria o HTML do servidor (sempre vazio) divergir do
// primeiro render no navegador; useSyncExternalStore é a via que o React
// oferece pra isso. Ninguém escreve nessa chave por fora, então não há a que
// se inscrever — o subscribe é um no-op.
const subscribeToStoredName = () => () => {};
const readStoredName = () => window.localStorage.getItem(REVIEWER_KEY) || "";
// A prévia lembra a pessoa em outra chave, para não misturar com um portal real.
const readPreviewName = () => window.localStorage.getItem(PREVIEW_REVIEWER_KEY) || "";
const readStoredNameOnServer = () => "";
type Decision = "approved" | "changes_requested" | "rejected";
/** Tempo para desfazer. A resposta só sai do aparelho depois dele. */
const UNDO_MS = 8_000;
const DECISION_LABEL: Record<Decision, string> = { approved: "Aprovado", changes_requested: "Ajuste pedido", rejected: "Reprovado" };
const isReviewed = (item: DashboardItem) => item.approvalStatus !== "pending";
function ApprovalHistory({ entries }: { entries: ApprovalHistoryEntry[] }) {
  const requests = entries.filter((entry) => entry.action !== "approved");
  if (!requests.length) return null;
  const when = (iso?: string) => iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).replace(".", "") : "";
  return <section className="cd-history" aria-label="Histórico de ajustes">
    <h4>Histórico de ajustes</h4>
    <ol>{requests.map((entry) => <li key={entry.id} className={`outcome-${entry.outcome}`}>
      <p className="cd-history__ask"><strong>{entry.reviewerName || "Você"} {entry.action === "rejected" ? "reprovou" : "pediu ajuste"} {entry.stage === "creative" ? "no material" : "no texto"}</strong><time dateTime={entry.at}>{when(entry.at)}</time></p>
      {entry.comment ? <blockquote>{entry.comment}</blockquote> : null}
      <p className="cd-history__answer">
        {entry.outcome === "open" ? <><Clock3 size={13} /> Estamos trabalhando neste ajuste.</> : null}
        {entry.outcome === "applied" ? <><Check size={13} /> Ajuste aplicado pela equipe em {when(entry.resolvedAt)}. O conteúdo seguiu para a produção.</> : null}
        {entry.outcome === "resent" ? <><Check size={13} /> Ajuste aplicado em {when(entry.resolvedAt)}. Enviamos uma nova versão para você revisar.</> : null}
      </p>
      {entry.textBefore !== undefined && entry.textAfter !== undefined ? <details className="cd-history__diff">
        <summary>Ver o que mudou no texto</summary>
        <div>{diffWords(entry.textBefore, entry.textAfter).map((part, index) => part.type === "added" ? <ins key={index}>{part.text}</ins> : part.type === "removed" ? <del key={index}>{part.text}</del> : <span key={index}>{part.text}</span>)}</div>
        <small><ins>Verde</ins> é o que entrou, <del>riscado</del> é o que saiu.</small>
      </details> : null}
    </li>)}</ol>
  </section>;
}

function referenceUrl(reference: string | null) {
  return reference?.match(/https?:\/\/[^\s<>]+/i)?.[0] || null;
}

const VIEWS = [
  { label: "Lista", Icon: List },
  { label: "Calendário", Icon: CalendarDays },
];

export function ClientDashboard({
  clientName,
  initialItems,
  initialPlans,
  initialPlanId,
  approvalDeadlineDays = 7,
  approvalAutoRelease = false,
  initialReviewers = [],
  initialItemId,
  events,
  initialScore,
  simulate,
  onIdentify,
  sampleMaterial,
}: {
  clientName: string;
  initialItems: DashboardItem[];
  initialPlans?: { id: string; title: string; period: string | null }[];
  initialPlanId?: string;
  approvalDeadlineDays?: number;
  /** A liberação automática no fim do prazo está ligada para este cliente. */
  approvalAutoRelease?: boolean;
  /** Quem já se apresentou neste cliente. */
  initialReviewers?: string[];
  /** Conteúdo que já abre na tela, quando o cliente veio pelo link de um aviso. */
  initialItemId?: string;
  events: DashboardEvent[];
  initialScore: number | null;
  simulate?:(item:DashboardItem,status:"approved"|"changes_requested"|"rejected",name:string,comment:string)=>{status:DashboardItem["approvalStatus"];reviewVersion:number;taskStatus:string};
  /** Prévia local: guarda a pessoa e mostra arquivos de exemplo. */
  onIdentify?: (name: string) => void;
  sampleMaterial?: (item: DashboardItem) => DriveMedia[];
}) {
  const [allItems, setItems] = useState(initialItems);
  const [availablePlans, setAvailablePlans] = useState(initialPlans);
  const [autoRelease, setAutoRelease] = useState(approvalAutoRelease);
  const [planFilter, setPlanFilter] = useState(initialPlanId || "");
  const currentMonth = currentPlanMonth();
  const items = useMemo(() => allItems.filter(item => (!item.planPeriod || item.planPeriod >= currentMonth) && (!planFilter || item.planId === planFilter)), [allItems, planFilter, currentMonth]);
  const submission = useRef({ sending: 0, generation: 0 });
  // A resposta fica segurada aqui durante o tempo de desfazer.
  const held = useRef<{ item: DashboardItem; status: Decision; comment: string; name: string; timer: number } | null>(null);
  const [heldView, setHeldView] = useState<{ id: string; name: string; status: Decision } | null>(null);
  const [sendError, setSendError] = useState<{ id: string; name: string; message: string } | null>(null);
  // Conteúdo reprovado sai da lista; quem acabou de responder continua vendo.
  const [lastDecided, setLastDecided] = useState("");
  useEffect(() => {
    if (simulate) return;
    const controller = new AbortController();
    let refreshing = false;
    async function refreshItems() {
      if (document.visibilityState !== "visible" || held.current || submission.current.sending || refreshing) return;
      refreshing = true;
      const generation = submission.current.generation;
      try {
        const response = await fetch("/api/c/items" + (planFilter ? "?planId=" + encodeURIComponent(planFilter) : ""), { cache: "no-store", signal: controller.signal });
        if (response.status === 403) {
          const error = await response.json();
          if (error.code === "CLIENT_BLOCKED") { setItems([]); window.location.replace("/c/bloqueado"); }
          return;
        }
        if (!response.ok) return;
        const result = await response.json();
        if (!controller.signal.aborted && !held.current && !submission.current.sending && generation === submission.current.generation) { setItems(result.items); if (result.approvalAutoRelease !== undefined) setAutoRelease(result.approvalAutoRelease); if (result.plans) setAvailablePlans(result.plans); if (result.selectedPlanId !== undefined && result.selectedPlanId !== planFilter) setPlanFilter(result.selectedPlanId); }
      } catch {
        // Uma falha de atualização não apaga o plano nem o texto em edição.
      } finally {
        refreshing = false;
      }
    }
    if (initialPlans) void refreshItems();
    const interval = window.setInterval(refreshItems, 15_000);
    window.addEventListener("focus", refreshItems);
    document.addEventListener("visibilitychange", refreshItems);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshItems);
      document.removeEventListener("visibilitychange", refreshItems);
    };
  }, [planFilter, initialPlans,simulate]);
  const [score, setScore] = useState(initialScore);
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [surveyError, setSurveyError] = useState("");
  const [surveySending, setSurveySending] = useState<number | null>(null);
  // Guarda só o id, não o objeto — assim o modal sempre reflete o item mais
  // recente de `items` depois de um approve/ajuste/reprova, em vez de ficar
  // preso a um snapshot de antes da resposta chegar.
  const [activeItemId, setActiveItemId] = useState<string | null>(() => initialItems.some((item) => item.id === initialItemId && !isProblem(item)) ? initialItemId! : null);
  const activeItem = items.find((i) => i.id === activeItemId && (!isProblem(i) || i.id === lastDecided)) || null;
  // A identificação é pedida ao abrir o primeiro conteúdo: a chegada fica livre
  // para o cliente ver o que chegou. Ela vem antes dos botões de resposta, que
  // sem o nome ficariam desabilitados sem explicar por quê.
  const storedName = useSyncExternalStore(subscribeToStoredName, simulate ? readPreviewName : readStoredName, readStoredNameOnServer);
  const [chosenName, setChosenName] = useState("");
  const reviewerName = chosenName || storedName;
  const [reviewers, setReviewers] = useState(initialReviewers);
  const [switching, setSwitching] = useState(false);

  function confirmIdentification(input: string) {
    const clean = cleanReviewerName(input);
    if (!clean) return;
    const known = findReviewer(reviewers, clean);
    const name = known || clean;
    window.localStorage.setItem(simulate ? PREVIEW_REVIEWER_KEY : REVIEWER_KEY, name);
    setChosenName(name);
    setSwitching(false);
    if (known) return;
    setReviewers((current) => [...current, name].sort((a, b) => a.localeCompare(b, "pt-BR")));
    if (simulate) onIdentify?.(name);
    // Se falhar, a pessoa segue normalmente: o nome vai junto com a resposta.
    else void fetch("/api/c/reviewers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }).catch(() => {});
  }

  const orderedItems = useMemo(() => [...items].sort((a, b) => (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31") || a.name.localeCompare(b.name, "pt-BR")), [items]);
  const packageGroups = useMemo(() => {
    const fallback = organizeClientPackages(orderedItems, []);
    const groups = new Map<string, { id: string; label: string; planId: string; planTitle?: string; planPeriod: string | null; date: string | null; kind: string; order: number; items: DashboardItem[] }>();
    for (const [index, item] of orderedItems.entries()) {
      const assigned = item.clientPackageId ? item : fallback[index];
      const key = `${item.planId || "legacy"}:${assigned.clientPackageId}`;
      const group = groups.get(key) || { id: key, planId: item.planId || "legacy", label: assigned.clientPackageLabel!, planTitle: item.planTitle, planPeriod: item.planPeriod || null, date: assigned.clientPackageDate || null, kind: assigned.clientPackageKind!, order: assigned.clientPackageOrder || 0, items: [] };
      group.items.push(assigned);
      groups.set(key, group);
    }
    // Planos mensais na ordem do calendário, depois as campanhas.
    return [...groups.values()].sort((a, b) => (a.planPeriod || "9999").localeCompare(b.planPeriod || "9999") || (a.planTitle || "").localeCompare(b.planTitle || "", "pt-BR") || a.planId.localeCompare(b.planId) || a.order - b.order || a.id.localeCompare(b.id));
  }, [orderedItems]);
  const planOptions = useMemo(() => {
    if (availablePlans) return availablePlans.filter(p => !p.period || p.period >= currentMonth).map(p => ({ ...p, total: items.filter(i => i.planId === p.id).length, pending: items.filter(i => i.planId === p.id && canReviewItem(i)).length }));
    const plans = new Map<string, { id: string; title: string; period: string; total: number; pending: number }>();
    for (const group of packageGroups) {
      const plan = plans.get(group.planId) || { id: group.planId, title: group.planTitle || "Conteúdos", period: group.planPeriod || "9999", total: 0, pending: 0 };
      plan.total += group.items.length;
      plan.pending += group.items.filter(canReviewItem).length;
      plans.set(group.planId, plan);
    }
    return [...plans.values()];
  }, [packageGroups, availablePlans, currentMonth, items]);
  // A navegação sempre mostra um plano por vez.
  const activePlanFilter = planOptions.some((plan) => plan.id === planFilter) ? planFilter : planOptions.find(p => p.period === currentMonth)?.id || (availablePlans ? "" : planOptions[0]?.id || "");
  const activePlan = planOptions.find((plan) => plan.id === activePlanFilter);
  const planMonth = activePlan?.period && activePlan.period !== "9999" ? activePlan.period : "";
  const visibleGroups = packageGroups.filter((group) => group.planId === activePlanFilter);
  const approvalItems = items.filter((item) => !isProblem(item));
  const reviewedCount = approvalItems.filter(isResolvedForClient).length;
  const pendingCount = approvalItems.filter(canReviewItem).length;
  const deadline = deadlineNotice({ deadlines: approvalItems.filter(canReviewItem).map((item) => item.approvalDeadline), deadlineDays: approvalDeadlineDays, autoRelease });
  const lastDeliveries = useMemo(
    () => [...items].filter((i) => isCreativeStage(i) && i.approvalStatus === "approved" && (i.status === "aprovado" || i.status === "finalizado")).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3),
    [items],
  );

  const visibleEvents = useMemo(() => {
    const period = planOptions.find((plan) => plan.id === activePlanFilter)?.period;
    return events.filter((event) => {
      const packageId = event.eventType.split(":")[1];
      return packageId ? items.some((item) => item.captacaoId === packageId) : Boolean(period && event.date.startsWith(period));
    });
  }, [events, items, planOptions, activePlanFilter]);

  function updateItemLocal(id: string, patch: Partial<DashboardItem>) {
    setItems((current) => current.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }

  async function send(decision: NonNullable<typeof held.current>) {
    const { item, status, comment, name } = decision;
    submission.current.sending += 1;
    try {
      let result;
      if (simulate) {
        result = simulate(item, status, name, comment);
      } else {
        const response = await fetch("/api/c/approve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskId: item.id, reviewerName: name, status, comment, reviewVersion: item.reviewVersion }),
          // Se o cliente fechar a página, a resposta sai assim mesmo.
          keepalive: true,
        });
        result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Não foi possível enviar sua decisão. Tente novamente.");
      }
      updateItemLocal(item.id, { approvalStatus: result.status, reviewVersion: result.reviewVersion, status: result.taskStatus });
    } catch (error) {
      updateItemLocal(item.id, { approvalStatus: item.approvalStatus, status: item.status });
      setSendError({ id: item.id, name: item.name, message: error instanceof Error ? error.message : "Não foi possível enviar sua decisão. Tente novamente." });
    } finally {
      submission.current.sending -= 1;
    }
  }

  function flushHeld() {
    const decision = held.current;
    if (!decision) return;
    window.clearTimeout(decision.timer);
    held.current = null;
    setHeldView(null);
    void send(decision);
  }

  // Sair da página, trocar de aplicativo ou bloquear o celular não perde a
  // resposta: ela é enviada na hora.
  const flushRef = useRef(flushHeld);
  useEffect(() => { flushRef.current = flushHeld; });
  useEffect(() => {
    const leave = () => flushRef.current();
    const hide = () => { if (document.visibilityState === "hidden") leave(); };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      leave();
    };
  }, []);

  function submitReview(item: DashboardItem, status: Decision, comment: string, buttonEl?: HTMLElement) {
    if (held.current?.item.id === item.id) return;
    flushHeld();
    submission.current.generation += 1;
    setSendError(null);
    setLastDecided(item.id);
    updateItemLocal(item.id, { approvalStatus: status, ...(status === "approved" ? {} : { status: "ajuste" }) });
    held.current = { item, status, comment, name: reviewerName, timer: window.setTimeout(() => flushRef.current(), UNDO_MS) };
    setHeldView({ id: item.id, name: item.name, status });
    if (status === "approved" && buttonEl) {
      const rect = buttonEl.getBoundingClientRect();
      burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 60);
    }
  }

  function undoReview() {
    const decision = held.current;
    if (!decision) return;
    window.clearTimeout(decision.timer);
    held.current = null;
    setHeldView(null);
    updateItemLocal(decision.item.id, { approvalStatus: decision.item.approvalStatus, status: decision.item.status });
    setActiveItemId(decision.item.id);
  }

  async function submitSurvey(newScore: number) {
    if (surveySending !== null) return;
    setSurveyError("");
    if (!simulate) {
      setSurveySending(newScore);
      const response = await fetch("/api/c/satisfaction", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ score: newScore }) }).catch(() => null);
      const problem = !response ? networkError("enviar sua nota") : response.ok ? "" : await responseError(response, "enviar sua nota");
      setSurveySending(null);
      if (problem) return setSurveyError(problem);
    }
    setScore(newScore);
    setSurveyOpen(false);
  }

  // No celular, o "voltar" do aparelho fecha o conteúdo aberto em vez de sair do painel.
  const layerOpen = Boolean(activeItem) || surveyOpen;
  const layerPushed = useRef(false);
  useEffect(() => {
    const marked = Boolean(window.history.state?.cdLayer);
    if (layerOpen && !marked) {
      window.history.pushState({ ...window.history.state, cdLayer: true }, "");
      layerPushed.current = true;
    } else if (!layerOpen && marked) {
      // Marca que sobrou de um recarregamento: só limpa, senão sairia do painel.
      if (layerPushed.current) window.history.back();
      else window.history.replaceState({ ...window.history.state, cdLayer: undefined }, "");
      layerPushed.current = false;
    }
  }, [layerOpen]);
  useEffect(() => {
    const onBack = () => {
      if (window.history.state?.cdLayer) return;
      setActiveItemId(null);
      setSurveyOpen(false);
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);
  // Esc fecha a tela aberta; com o cursor num texto, só sai do texto.
  useEffect(() => {
    if (!layerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as HTMLElement;
      if (target.closest?.('[data-slot="popover-content"], [data-slot="dialog-content"]')) return;
      if (target.matches?.("textarea, input")) return target.blur();
      setActiveItemId(null);
      setSurveyOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layerOpen]);
  // O teclado do celular cobre a parte de baixo: os botões sobem junto com ele.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => rootRef.current?.style.setProperty("--keyboard", `${view.scale > 1 ? 0 : Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop))}px`);
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => { view.removeEventListener("resize", fit); view.removeEventListener("scroll", fit); };
  }, []);

  const [section,setSection]=useState("Lista")
  // Mesma ordem da lista na tela: é por ela que o cliente passa os conteúdos.
  const listItems=visibleGroups.flatMap(group=>group.items).filter(item=>!isProblem(item)||item.id===activeItemId)
  const nextReview=listItems.find(canReviewItem)
  const activeIndex=activeItem?listItems.findIndex(item=>item.id===activeItem.id):-1
  const nextPending=activeIndex<0?undefined:[...listItems.slice(activeIndex+1),...listItems.slice(0,activeIndex)].find(canReviewItem)
  return (
    <div className="cd-root cd-plans" ref={rootRef}>
      <div className="cd-shell">
        <header className="cd-top">
          <div>
            <strong>{clientName}</strong>
            {reviewerName ? <button type="button" className="cd-who" onClick={() => setSwitching(true)}>Você está como <strong>{reviewerName}</strong> · <u>Trocar</u></button> : null}
          </div>
          {planOptions.length > 1 ? <section className="cd-plan-filter" aria-label="Escolher plano">
<ProjectSelect label="Plano em exibição" value={activePlanFilter} options={planOptions.map(plan=>({value:plan.id,label:plan.title+(plan.period===currentMonth?" · Mês atual":"")}))} change={value=>{setActiveItemId(null);setPlanFilter(value)}}/>
          </section> : activePlan ? <span>{planMonth ? monthLabel(planMonth) : activePlan.title}</span> : null}
        </header>
        {/* O resumo não é uma visão: fica no topo, na lista e no calendário. */}
        <section className="cd-summary" aria-label="Resumo">
          <ClientWelcome
            state={{
              month: planMonth ? new Date(planMonth + "-01T12:00:00").toLocaleDateString("pt-BR", { month: "long" }) : "",
              formats: approvalItems.map((item) => item.formatLabel),
              pending: pendingCount,
              resolved: reviewedCount,
              started: approvalItems.some((item) => isResolvedForClient(item) || displayStatus(item) === "resent"),
              onlyMaterials: approvalItems.filter(canReviewItem).every(isCreativeStage),
              allApproved: approvalItems.every((item) => displayStatus(item) === "approved"),
              hasRequests: approvalItems.some((item) => ["changes_requested", "rejected"].includes(displayStatus(item))),
            }}
            onStart={nextReview ? () => setActiveItemId(nextReview.id) : undefined}
          />
          {deadline ? <div className={`cd-deadline is-${deadline.tone}`}><strong>{deadline.title}</strong><p>{deadline.count ? <b>{deadline.count}. </b> : null}{deadline.detail}</p></div> : null}
          <div className="cd-summary-extra">
            <details>
              <summary>Últimas entregas <Count>{lastDeliveries.length}</Count><ChevronRight size={15} /></summary>
              <div className="cd-deliveries">
                {lastDeliveries.length ? lastDeliveries.map((item) => (
                  <div className="cd-delivery-row" key={item.id}><span>{item.name}</span><span className="cd-pill tag">{item.formatLabel || "conteúdo"}</span></div>
                )) : <span className="cd-deliveries-empty">Ainda sem entregas.</span>}
              </div>
            </details>
            <button type="button" onClick={() => { setSurveyError(""); setSurveyOpen(true); }}><Sparkles size={15} /><span>Sua avaliação da Vizantu</span><strong>{score !== null ? `${score}/10` : "Avaliar"}</strong></button>
          </div>
        </section>

        <nav className="os-tabs task-views" aria-label="Visões do cliente">
          {VIEWS.map(({ label, Icon }) => (
            <button type="button" key={label} aria-current={label === section ? "page" : undefined} onClick={() => setSection(label)}>
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>
        {section === "Lista" ? (
          <ClientContentList groups={visibleGroups} open={setActiveItemId} />
        ) : (
          <ClientCalendar key={activePlanFilter} items={orderedItems} events={visibleEvents} month={planMonth || undefined} open={setActiveItemId} />
        )}
      </div>

      {activeItem ? (
        <ApprovalModal
          key={`${activeItem.id}:${activeItem.reviewVersion}`}
          item={activeItem}
          scheduleItems={orderedItems}
          reviewerName={reviewerName}
          onSwitchReviewer={() => setSwitching(true)}
          onClose={() => setActiveItemId(null)}
          position={activeIndex < 0 ? null : { index: activeIndex, total: listItems.length }}
          onMove={(step) => { const target = listItems[activeIndex + step]; if (target) setActiveItemId(target.id); }}
          onNext={nextPending ? () => setActiveItemId(nextPending.id) : undefined}
          held={heldView?.id === activeItem.id ? heldView.status : null}
          onUndo={undoReview}
          sample={sampleMaterial?.(activeItem)}
          preview={!!simulate} onSubmit={submitReview}
        />
      ) : null}

      {heldView && heldView.id !== activeItem?.id ? <div className="cd-toast" role="status"><Check size={17} /><span><strong>{DECISION_LABEL[heldView.status]}</strong>{heldView.name}</span><button type="button" onClick={undoReview}><Undo2 size={15} /> Desfazer</button></div> : null}
      {sendError ? <div className="cd-toast is-error" role="alert"><AlertCircle size={17} /><span><strong>Sua resposta não foi enviada</strong>{sendError.name}: {sendError.message}</span><button type="button" onClick={() => { setActiveItemId(sendError.id); setSendError(null); }}>Rever</button></div> : null}

      {switching || (activeItem && !reviewerName) ? <IdentificationGate known={reviewers} current={reviewerName} onConfirm={confirmIdentification} onClose={() => (switching ? setSwitching(false) : setActiveItemId(null))} /> : null}

      {surveyOpen ? (
        <div className="cd-overlay" onClick={() => setSurveyOpen(false)}>
          <div className="cd-approval-modal" onClick={(e) => e.stopPropagation()}>
            <button className="cd-close" type="button" onClick={() => setSurveyOpen(false)} aria-label="Fechar"><X size={16} /></button>
            <h3>Como você avalia a Vizantu?</h3>
            <div className="cd-meta">De 0 a 10, quanto você indicaria a gente?</div>
            <div className="ps-scale" data-kind="nps">
              <div>
                {Array.from({ length: 11 }, (_, n) => n).map((n) => (
                  <button key={n} type="button" aria-pressed={(surveySending ?? score) === n} disabled={surveySending !== null} onClick={() => submitSurvey(n)}>{n}</button>
                ))}
              </div>
              <p><span>Nada provável</span><span>Muito provável</span></p>
            </div>
            {surveyError ? <p className="cd-date-error" role="alert">{surveyError}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// O roteiro é o que o cliente mais leva pra fora do portal (manda pro
// produtor, cola no roteirista). Copiar selecionando na tela sempre traz junto
// o cabeçalho e as seções vizinhas, então aqui o botão copia exatamente o
// texto da seção Roteiro — nada mais.
function CopyScriptButton({ script }: { script: string }) {
  const [copied, setCopied] = useState(false);
  const [failed,setFailed]=useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(script);
    } catch {
      // Sem clipboard API (contexto não seguro, navegador antigo do cliente)
      // ainda dá pra copiar pelo caminho velho, com um campo fora da tela.
      const field = document.createElement("textarea");
      field.value = script;
      field.setAttribute("readonly", "");
      field.style.cssText = "position:fixed;top:-1000px;opacity:0";
      document.body.appendChild(field);
      field.select();
      try {if (!document.execCommand("copy")) return setFailed(true)} catch {return setFailed(true)} finally {field.remove()}
    }
    setFailed(false);setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button type="button" className="pl-text cd-copy-script" data-success={copied || undefined} onClick={copy} title="Copiar o roteiro">
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? "Copiado" : failed?"Falha ao copiar · Tentar novamente":"Copiar"}
    </button>
  );
}

// Mesma descrição de sempre, só que com o cabeçalho do roteiro virando uma
// linha com o botão ao lado. Sem seção de roteiro (ou sem texto nela), cai no
// render normal — nenhum botão órfão aparece.
//
// Quando o roteiro é de vídeo, o corpo dele vira a tabela de cena, fala e
// lettering. É aqui que a tabela mais importa: o cliente aprova sem precisar
// decifrar qual linha é imagem, qual é fala e qual é o texto na tela. O botão
// de copiar continua copiando o TEXTO do roteiro, que é o que vai pro
// produtor.
export function ItemDescription({ text }: { text: string }) {
  const script = parseDescription(text).roteiro;
  const lines = text.split("\n");
  const headingIndex = lines.findIndex((line) => descriptionHeadingKey(line) === "roteiro");
  if (!script || headingIndex < 0) return <>{renderMarkdownLite(text)}</>;

  // Onde o roteiro acaba: no próximo cabeçalho de seção. Sem esse limite a
  // tabela engoliria a legenda e a referência que vêm depois dele.
  const nextHeading = lines.findIndex((line, index) => index > headingIndex && descriptionHeadingKey(line) !== null);
  const end = nextHeading < 0 ? lines.length : nextHeading;
  const table = renderScriptView(lines.slice(headingIndex + 1, end).join("\n"), "cd-script-table");

  const before = lines.slice(0, headingIndex).join("\n").replace(/\s+$/, "");
  // Sem tabela, o depois do cabeçalho continua sendo um pedaço só de texto —
  // exatamente como era antes de existir tabela nenhuma.
  const after = lines.slice(table ? end : headingIndex + 1).join("\n").replace(/^\n+/, "");
  // O cabeçalho vira um bloco próprio (o CSS cuida do respiro em volta): as
  // quebras de linha aqui seriam nós de texto soltos no container, que não
  // tem pre-wrap, e colapsariam num espaço — o "Roteiro" grudaria na linha
  // anterior.
  return (
    <>
      {before ? renderMarkdownLite(before) : null}
      <span className="cd-script-heading">
        <strong>Roteiro</strong>
        <CopyScriptButton script={script} />
      </span>
      {table}
      {after ? renderMarkdownLite(after) : null}
    </>
  );
}

type SectionKey = "direcionamento" | "conteudo" | "criativo" | "publicado";
type SectionPill = { label: string; tone: string };
const SECTION_STATE_LABEL: Record<string, string> = { approved: "Aprovado", changes_requested: "Em ajuste", rejected: "Reprovado", adjusted: "Ajuste aplicado", resent: "Nova versão", released: "Liberado" };

function ApprovalModal({
  preview,
  item,
  scheduleItems,
  reviewerName,
  onSwitchReviewer,
  onClose,
  onSubmit,
  position,
  onMove,
  onNext,
  held,
  onUndo,
  sample,
}: {
  preview?: boolean;
  item: DashboardItem;
  scheduleItems: DashboardItem[];
  reviewerName: string;
  onSwitchReviewer: () => void;
  onClose: () => void;
  onSubmit: (item: DashboardItem, status: Decision, comment: string, buttonEl?: HTMLElement) => void;
  /** Lugar deste conteúdo na lista, para passar de um para o outro. */
  position: { index: number; total: number } | null;
  onMove: (step: number) => void;
  onNext?: () => void;
  /** Resposta recém-dada, ainda dentro do tempo de desfazer. */
  held: Decision | null;
  onUndo: () => void;
  sample?: DriveMedia[];
}) {
  const [comment, setComment] = useState("");
  const [reasons, setReasons] = useState<string[]>([]);
  const [noteOpen, setNoteOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"changes_requested" | "rejected" | null>(null);
  const [dateRequestOpen, setDateRequestOpen] = useState(false);
  const [requestedDate, setRequestedDate] = useState("");
  const [dateReason, setDateReason] = useState("");
  const [dateSent, setDateSent] = useState(false);
  const [dateError, setDateError] = useState("");
  const [dateSending, setDateSending] = useState(false);
  const approveRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const decisionClosed = isReviewed(item);
  const creativeStage = isCreativeStage(item);
  // O conteúdo é lido em seções, na ordem em que o trabalho acontece. São duas
  // decisões do cliente: o texto (direcionamento + conteúdo) e, depois, o
  // criativo. A resposta fica na seção em que a decisão é tomada.
  const parts = parseDescription(item.description || undefined);
  const contentText = serializeDescription({ ...emptySections(), livre: parts.livre, roteiro: parts.roteiro, legenda: parts.legenda });
  const decisionSection: SectionKey = creativeStage ? "criativo" : "conteudo";
  const [section, setSection] = useState<SectionKey>(() => creativeStage ? "criativo" : !decisionClosed && parts.direcionamento ? "direcionamento" : "conteudo");
  const [readDirection, setReadDirection] = useState(false);
  const reviewable = canReviewItem(item);
  const format = formatMeta(item.formatLabel || "");
  const canDecide = reviewable && section === decisionSection;
  const textState = creativeStage ? "approved" : displayStatus(item);
  // Sem resposta do cliente a etapa pode estar em dois lugares bem diferentes:
  // ainda sendo preparada, ou já resolvida pela equipe (o conteúdo seguiu, ou
  // foi concluído). Dizer "em preparo" de algo já publicado não faz sentido.
  const delivered = item.status === "aprovado" || item.status === "finalizado";
  const textMovedOn = !creativeStage && !["rascunho", "aguardando_informacao", "aprovacao_copy", "problema"].includes(item.status);
  const pill = (state: string, canAnswer: boolean, done?: string): SectionPill => state === "pending"
    ? canAnswer ? { label: "Para revisar", tone: "status-pending" } : done ? { label: done, tone: "status-approved" } : { label: "Em preparo", tone: "stage-locked" }
    : { label: SECTION_STATE_LABEL[state] || state, tone: `status-${state}` };
  const textPill = pill(textState, !creativeStage && reviewable, textMovedOn ? "Liberado" : undefined);
  const sectionCards: { key: SectionKey; label: string; pill: SectionPill }[] = [
    { key: "direcionamento", label: "Direcionamento", pill: !parts.direcionamento ? { label: "Sem direcionamento", tone: "stage-locked" } : readDirection && textState === "pending" ? { label: "Lido", tone: "status-approved" } : textPill },
    { key: "conteudo", label: "Texto", pill: textPill },
    { key: "criativo", label: "Material", pill: creativeStage ? delivered ? { label: "Concluído", tone: "status-approved" } : pill(displayStatus(item), reviewable) : { label: textState === "approved" ? "Em produção" : "Após o texto", tone: "stage-locked" } },
    { key: "publicado", label: "Publicado", pill: item.status === "finalizado" ? { label: "Publicado", tone: "status-approved" } : { label: "Ainda não", tone: "stage-locked" } },
  ];
  function openSection(next: SectionKey) {
    if (section === "direcionamento" && next !== "direcionamento") setReadDirection(true);
    setSection(next);
    // A seção nova começa do começo, mesmo com a anterior rolada.
    if (modalRef.current) modalRef.current.scrollTop = 0;
  }
  const dateConflicts = requestedDate ? scheduleItems.filter((entry) => entry.id !== item.id && entry.dueDate === requestedDate) : [];
  const requestedDateValue = requestedDate ? new Date(`${requestedDate}T12:00:00`) : null;
  const isWeekend = requestedDateValue ? requestedDateValue.getDay() === 0 || requestedDateValue.getDay() === 6 : false;

  async function requestDateChange() {
    if (!requestedDate || !reviewerName.trim()) return;
    setDateSending(true);
    setDateError("");
    if (preview) { setDateSending(false); setDateSent(true); setDateRequestOpen(false); return; }
    const response = await fetch("/api/c/date-change", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId: item.id, reviewerName, requestedDate, reason: dateReason }) }).catch(() => null);
    setDateSending(false);
    if (response?.ok) { setDateSent(true); setDateRequestOpen(false); }
    else setDateError(response ? await responseError(response, "enviar o pedido") : networkError("enviar o pedido"));
  }

  return (
    <div className="cd-overlay" onClick={onClose}>
      <div ref={modalRef} className="cd-approval-modal cd-content-review-modal" role="dialog" aria-modal="true" aria-label={item.name} onClick={(e) => e.stopPropagation()}>
        <div className="cd-viewer-top">
          {position && position.total > 1 ? <div className="cd-viewer-nav">
            <button type="button" aria-label="Conteúdo anterior" disabled={position.index === 0} onClick={() => onMove(-1)}><ChevronLeft size={18} /></button>
            <span>{position.index + 1} de {position.total}</span>
            <button type="button" aria-label="Próximo conteúdo" disabled={position.index === position.total - 1} onClick={() => onMove(1)}><ChevronRight size={18} /></button>
          </div> : <span />}
          <button className="cd-viewer-close" type="button" onClick={onClose}>Ver todos <X size={16} /></button>
        </div>
        <h3>{item.name}</h3>
        <div className="cd-modal-context">
          <span data-tone={format.tone}><format.Icon size={15} />{format.label}</span>
          {item.channelLabel ? <span>{item.channelLabel}</span> : null}
          <span>{item.dueDate ? `Publica em ${new Date(`${item.dueDate}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}` : "Sem data de publicação"}</span>
          {item.status === "finalizado" ? null : <button type="button" className="pl-text cd-date-change-toggle" data-success={dateSent || undefined} aria-expanded={dateRequestOpen} onClick={() => setDateRequestOpen((open) => !open)}>{dateSent ? <Check size={14} /> : <CalendarDays size={14} />}{dateSent ? "Pedido de nova data enviado" : "Pedir outra data"}</button>}
        </div>
        {dateRequestOpen ? <div className="cd-date-change-form">
          <div className="cd-date-pick"><h4>Nova data</h4><DatePicker value={requestedDate} onChange={setRequestedDate} min={todayIso()} placeholder="Escolher data" /></div>
          <div className="cd-date-why"><h4>Motivo <em>opcional</em></h4><InlineNotes aria-label="Motivo da nova data" value={dateReason} onChange={(e) => setDateReason(e.target.value)} placeholder="Por que essa data funciona melhor?" /></div>
          {requestedDate ? <p className={`cd-date-conflict ${dateConflicts.length ? "has-conflict" : "is-free"}`} role="status">
            {dateConflicts.length ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
            <span>{dateConflicts.length ? `Nesse dia já tem ${dateConflicts.map((entry) => entry.name).join(" e ")}.` : "Nenhum outro conteúdo nesse dia."}{isWeekend ? " Cai no fim de semana." : ""}</span>
          </p> : null}
          {dateError ? <p className="cd-date-error" role="alert">{dateError}</p> : null}
          <footer>
            <button type="button" className="pc-manage" onClick={() => setDateRequestOpen(false)}>Cancelar</button>
            <button type="button" className="os-new" disabled={!requestedDate || !reviewerName.trim() || dateSending} onClick={requestDateChange}>{dateSending ? "Enviando…" : "Enviar pedido"}</button>
          </footer>
        </div> : null}
        <div className="cd-sections" role="tablist" aria-label="Seções do conteúdo">
          {sectionCards.map((card) => (
            <button type="button" role="tab" aria-selected={section === card.key} className={`cd-section-card${section === card.key ? " is-active" : ""}`} key={card.key} onClick={() => openSection(card.key)}>
              <strong>{card.label}</strong>
              <span className={`cd-pill ${card.pill.tone}`}>{card.pill.label}</span>
            </button>
          ))}
        </div>

        <ApprovalHistory entries={item.history || []} />

        {section === "direcionamento" ? (parts.direcionamento
          ? <div className="cd-item-description"><h4>A ideia deste conteúdo</h4><ItemDescription text={parts.direcionamento} /></div>
          : <div className="cd-item-description cd-description-empty">Este conteúdo não tem direcionamento. O roteiro e a legenda estão em Texto.</div>) : null}

        {section === "conteudo" ? (contentText
          ? <div className="cd-item-description"><ItemDescription text={contentText} /></div>
          : <div className="cd-item-description cd-description-empty">{item.description ? "O roteiro e a legenda ainda não foram escritos." : "Este conteúdo ainda não tem descrição."}</div>) : null}

        {item.reference && section === (parts.direcionamento ? "direcionamento" : "conteudo") ? <div className="cd-reference-card"><h4>Referência</h4><p>{item.reference}</p>{referenceUrl(item.reference) ? <a href={referenceUrl(item.reference)!} target="_blank" rel="noreferrer"><ExternalLink size={13} />Abrir referência</a> : null}</div> : null}

        {section === "criativo" ? (creativeStage && item.materialLink
          ? <ClientMaterial key={item.materialLink} taskId={item.id} link={item.materialLink} format={item.formatLabel || "material"} sample={sample} />
          : <div className="cd-material-wait"><Clock3 size={15} /> {textState === "approved" ? "Texto aprovado. O material aparece aqui quando estiver pronto." : "O material começa depois que o texto for aprovado."}</div>) : null}

        {section === "publicado" ? <div className="cd-material-wait">{item.status === "finalizado" ? <><Check size={15} /> Este conteúdo já foi publicado.</> : <><Clock3 size={15} /> Ainda não publicado. A publicação acontece depois que o material for aprovado.</>}</div> : null}

        {canDecide && noteOpen ? (
          <label className="cd-reason">
            <span>Comentário para a equipe <em>opcional</em></span>
            <InlineNotes autoFocus value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Vai junto quando você aprovar" />
          </label>
        ) : null}
        {canDecide && !noteOpen && !pendingAction ? <button type="button" className="pl-text cd-note-open" onClick={() => setNoteOpen(true)}><MessageCircleMore size={15} /> Aprovar com um comentário</button> : null}

        {held ? null : item.status === "finalizado" ? (
          <div className="cd-decision-closed status-approved">
            <Check size={18} />
            <span><strong>Concluído</strong>Este conteúdo já foi concluído pela equipe. Não precisa mais da sua resposta.</span>
          </div>
        ) : decisionClosed && displayStatus(item) === "adjusted" ? (
          <div className="cd-decision-closed status-adjusted">
            <Check size={18} />
            <span><strong>Ajuste aplicado</strong>A equipe fez o ajuste que você pediu e o conteúdo seguiu para a produção. O que mudou está no histórico acima.</span>
          </div>
        ) : decisionClosed ? (
          <div className={`cd-decision-closed status-${item.approvalStatus}`}>
            {item.approvalStatus === "approved" ? <Check size={18} className="cd-celebrate-icon" /> : <X size={18} />}
            <span><strong>{item.approvalStatus === "approved" ? "Aprovado" : item.approvalStatus === "changes_requested" ? "Ajuste solicitado" : "Reprovado"}</strong>Sua decisão nesta rodada foi registrada. Uma nova resposta só será liberada quando a equipe abrir outra versão.</span>
          </div>
        ) : !reviewable ? (
          <div className="cd-material-wait">{delivered
            ? <><Check size={15} /> Este conteúdo já foi concluído pela equipe. Não precisa mais da sua resposta.</>
            : textMovedOn
              ? <><Check size={15} /> A equipe seguiu com este conteúdo. O texto não precisa mais da sua resposta.</>
              : <><Clock3 size={15} />{creativeStage || item.status === "para_aprovacao" ? "O material será liberado assim que a equipe terminar." : "Aguarde a equipe enviar este conteúdo para aprovação."}</>}</div>
        ) : null}

        <div className="cd-decision-bar">
          {held ? (
            <div className={`cd-decided is-${held}`} role="status">
              {held === "approved" ? <Check size={20} className="cd-celebrate-icon" /> : <CheckCircle2 size={20} />}
              <strong>{DECISION_LABEL[held]}</strong>
              <button type="button" onClick={onUndo}><Undo2 size={15} /> Desfazer</button>
            </div>
          ) : null}
          {!canDecide ? (
            !held && reviewable
              ? <button type="button" className="os-new cd-next-section" onClick={() => openSection(decisionSection)}>
                {section === "direcionamento" ? "Li, ver o texto" : `Ir para o ${creativeStage ? "material" : "texto"} e responder`} <ArrowRight size={15} />
              </button>
              : onNext
                ? <button type="button" className="os-new cd-next-section" onClick={onNext}>Próximo para revisar <ArrowRight size={15} /></button>
                : <button type="button" className="pc-manage" onClick={onClose}>Ver todos os conteúdos</button>
          ) : pendingAction ? (
            <>
              <div className="cd-reason">
                <span id="cd-reason-title">{pendingAction === "rejected" ? "Por que está reprovando?" : "O que precisa ajustar?"} <em>toque ou escreva</em></span>
                <div className="cd-chips" role="group" aria-labelledby="cd-reason-title">
                  {reviewReasons(creativeStage, item.formatLabel).map((reason) => (
                    <button type="button" key={reason} aria-pressed={reasons.includes(reason)} onClick={() => setReasons((current) => current.includes(reason) ? current.filter((entry) => entry !== reason) : [...current, reason])}>{reason}</button>
                  ))}
                </div>
                <InlineNotes aria-labelledby="cd-reason-title" value={comment} onChange={(e) => setComment(e.target.value)} placeholder={reasons.length ? "Quer explicar melhor? (opcional)" : "Ou escreva com suas palavras"} />
              </div>
              <div className="cd-approval-actions is-reason">
                <button type="button" className="pc-manage" onClick={() => setPendingAction(null)}>Voltar</button>
                <button type="button" className="os-new" disabled={!composeReason(reasons, comment)} onClick={() => onSubmit(item, pendingAction, composeReason(reasons, comment))}>
                  {pendingAction === "rejected" ? "Confirmar reprovação" : "Enviar ajuste"}
                </button>
              </div>
            </>
          ) : (
            <div className="cd-approval-actions">
              <button type="button" className="pc-manage" data-kind="reject" onClick={() => setPendingAction("rejected")}>Reprovar</button>
              <button type="button" className="pc-manage" onClick={() => setPendingAction("changes_requested")}><RotateCcw size={15} />Pedir ajuste</button>
              <button ref={approveRef} type="button" className="os-new" onClick={() => onSubmit(item, "approved", noteOpen ? comment.trim() : "", approveRef.current || undefined)}>
                <Check size={16} />{creativeStage ? "Aprovar material" : "Aprovar texto"}
              </button>
            </div>
          )}
          {canDecide ? <button type="button" className="cd-who" onClick={onSwitchReviewer}>Respondendo como <strong>{reviewerName}</strong> · <u>Trocar</u></button> : null}
        </div>
      </div>
    </div>
  );
}
