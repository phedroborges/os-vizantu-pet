"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Package, ArrowRightLeft, FolderInput, Ellipsis, Pencil } from "lucide-react";
import { defaultPreferences } from "@/lib/preferences";
import { todayIso } from "@/lib/dates";
import { isPlanClosed } from "@/lib/plan-month";
import { inheritsCaptureEditor, packageAssignee } from "@/lib/assignee-inheritance";
import { productionDraftKey, useDraft } from "@/lib/draft";
import { nextApprovalReviewVersion, taskStatusAfterClientDecision } from "@/lib/approval-workflow";
import {
  CLOSED_TASK_STATUSES,
  type Member,
  type Plan,
  type PlanApprovalResponse,
  type PlanCaptacao,
  type PlanEvent,
  type PlanItemApproval,
  type Project,
  type StatusColor,
  type Tag as TagModel,
  type Task,
} from "@/lib/types";
import { TarefasView } from "./tarefas-view";
import { TaskDetailLoader } from "./task-detail-loader";
import { PlanProgress, planLabel, planOption, planType, Mix } from "./planos-view";
import { PlanSettings } from "./plan-settings";
import { NewPackage, PackageBuilder, PlanPackages, draftTotal, type BuilderDraft } from "./plan-packages";
import { PackagePage } from "./package-page";
import { PlanReviews } from "./plan-reviews";
import { PlanRescheduleButton } from "./plan-reschedule";
import { SingleChoice, foldText } from "./task-options";
import { ProjectSelect } from "./project-choice";
import { CompletionMark } from "./project-controls";
import { Avatar } from "./avatar";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
export type PlanSnapshot = {
  tasks: Task[];
  packages: PlanCaptacao[];
  dates: Record<string, string>;
  approvals: PlanItemApproval[];
  responses: PlanApprovalResponse[];
};
export function PlanoDetailView({
  plan,
  projectPlans = [],
  creativeOnly = false,
  project,
  initialCaptacoes,
  initialTasks,
  initialApprovals,
  approvalResponses,
  captureSuggestions,
  members,
  formatTags,
  channelTags,
  categoryTags,
  statusColors,
  currentUserId,
  preview = false,
  onPreview,
  initialTab,
  initialPackage,
  looseTasks = [],
  today = todayIso(),
  canEdit = true,
  canEditTasks = canEdit,
}: {
  preview?: boolean;
  onPreview?: (data: PlanSnapshot) => void;
  initialTab?: string;
  initialPackage?: string;
  plan: Plan;
  projectPlans?: Plan[];
  creativeOnly?: boolean;
  project: Project;
  /** Tarefas abertas do cliente que ainda não estão em nenhum plano. */
  looseTasks?: Task[];
  today?: string;
  initialCaptacoes: PlanCaptacao[];
  initialTasks: Task[];
  initialApprovals: PlanItemApproval[];
  approvalResponses: PlanApprovalResponse[];
  captureSuggestions: PlanEvent[];
  members: Member[];
  formatTags: TagModel[];
  channelTags: TagModel[];
  categoryTags: TagModel[];
  statusColors: StatusColor[];
  currentUserId: string;
  canEdit?: boolean;
  canEditTasks?: boolean;
}) {
  const current = today.slice(0, 7),
    closed = isPlanClosed(plan, current),
    content = plan.kind === "content";
  const editable = canEdit && !closed && !creativeOnly,
    editTasks = canEditTasks && !closed;
  const base = preview ? "/design-system/os/planos" : "/planos";
  const [tasks, setTasks] = useState(() => initialTasks.filter((t) => !creativeOnly || t.assigneeId === currentUserId));
  const [packages, setPackages] = useState(initialCaptacoes);
  const [dates, setDates] = useState<Record<string, string>>(() =>
    Object.fromEntries(captureSuggestions.map((e) => [e.eventType.split(":").pop(), e.eventDate])),
  );
  const [decisions, setDecisions] = useState(initialApprovals);
  const [responses, setResponses] = useState(approvalResponses);
  const [loose, setLoose] = useState(looseTasks);
  const [builder, setBuilder] = useState(false);
  const [grouping, setGrouping] = useState(false);
  const [settings, setSettings] = useState(false);
  const draftKey = productionDraftKey(plan.id, currentUserId);
  const draft = useDraft<BuilderDraft>(draftKey);
  const drafted = draftTotal(draft);
  const [active, setActive] = useState(initialPackage);
  const [tab, setTab] = useState(
    !creativeOnly && content && (initialPackage || initialTab === "pacotes")
      ? "pacotes"
      : !creativeOnly && initialTab === "aprovacoes" && plan.kind !== "presentation"
        ? "aprovacoes"
        : "producao",
  );
  const [task, setTask] = useState<Task>();
  const [menu, setMenu] = useState(false);
  const [picker, setPicker] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // O portal pode responder enquanto a equipe trabalha. Mantém filtros e editores montados.
  const [source, setSource] = useState(initialTasks);
  if (source !== initialTasks) {
    setSource(initialTasks);
    setTasks(initialTasks.filter((t) => !creativeOnly || t.assigneeId === currentUserId));
    setDecisions(initialApprovals);
    setResponses(approvalResponses);
    setPackages(initialCaptacoes);
    setLoose(looseTasks);
    setDates(Object.fromEntries(captureSuggestions.map((e) => [e.eventType.split(":").pop(), e.eventDate])));
  }
  const approvals = tasks.flatMap((t) => {
    const a = decisions.find((d) => d.taskId === t.id);
    const next = nextApprovalReviewVersion(a, t.status, !!t.driveLink);
    return next
      ? [{ taskId: t.id, status: "pending" as const, reviewVersion: next, updatedAt: t.updatedAt }]
      : a
        ? [a]
        : [];
  });
  useEffect(() => {
    if (preview && onPreview) onPreview({ tasks, packages, dates, approvals, responses });
  }, [preview, onPreview, tasks, packages, dates, decisions, responses]); // eslint-disable-line react-hooks/exhaustive-deps
  // O pacote tem endereço próprio dentro do plano: o voltar do navegador funciona e o link pode ser mandado.
  useEffect(() => {
    function follow() {
      const params = new URL(location.href).searchParams;
      setActive(params.get("pacote") || undefined);
      const aba = params.get("aba");
      if (aba) setTab(aba);
    }
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);
  function openPackage(id?: string) {
    const url = new URL(location.href);
    url.searchParams.set("aba", "pacotes");
    if (id) url.searchParams.set("pacote", id);
    else url.searchParams.delete("pacote");
    history.pushState(null, "", url);
    setTab("pacotes");
    setActive(id);
    window.scrollTo({ top: 0 });
  }
  const pack = !creativeOnly && content ? packages.find((p) => p.id === active) : undefined;
  function changeTab(id: string) {
    setTab(id);
    setActive(undefined);
    const url = new URL(location.href);
    url.searchParams.delete("pacote");
    url.searchParams.set("aba", id);
    history.replaceState(history.state, "", url);
  }
  const others = projectPlans.filter((p) => p.projectId === project.id && p.kind !== "brand");
  const targets = others.filter(
    (p) => p.id !== plan.id && !isPlanClosed(p, current) && ["content", "process"].includes(p.kind),
  );
  const candidates =
    picker === "move"
      ? tasks.filter((t) => !CLOSED_TASK_STATUSES.includes(t.status))
      : picker === "loose"
        ? loose
        : tasks.filter((t) => t.captacaoId !== picker);
  function choose(id: string) {
    setMenu(false);
    setPicker(id);
    setPicked([]);
    setQuery("");
    setError("");
    setTarget("");
  }
  async function apply() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      for (const id of picked) {
        const t = candidates.find((t) => t.id === id);
        if (!t) continue;
        const patch =
          picker === "move" ? { planId: target } : picker === "loose" ? { planId: plan.id } : { captacaoId: picker };
        let next: Task;
        if (preview) {
          const pack = packages.find((p) => p.id === patch.captacaoId);
          next = {
            ...t,
            ...patch,
            captacaoId: pack?.id,
            planKind: others.find((p) => p.id === patch.planId)?.kind || plan.kind,
            ...(pack && inheritsCaptureEditor(t.assigneeId, t.assigneeSource) ? packageAssignee(pack) : {}),
          };
        } else {
          const result = await fetch("/api/tasks/" + id, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          });
          const data = await result.json();
          if (!result.ok) throw Error(data.error || "Não foi possível mover o item.");
          next = data.task;
        }
        if (picker === "loose") setLoose((old) => old.filter((t) => t.id !== id));
        setTasks((old) =>
          picker === "move"
            ? old.filter((t) => t.id !== id)
            : picker === "loose"
              ? [...old, next]
              : old.map((t) => (t.id === id ? next : t)),
        );
        if (preview && picker === "move")
          window.dispatchEvent(new CustomEvent("os-demo-plan-transfer", { detail: next }));
        setPicked((old) => old.filter((key) => key !== id));
      }
      setPicker("");
      setMessage(picker === "move" ? "Transferência concluída." : "Itens adicionados.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao salvar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  function saveTask(t: Task) {
    setTasks((old) => old.map((item) => (item.id === t.id ? t : item)));
  }
  function updatePackage(pack: PlanCaptacao, date?: string) {
    setPackages((old) => old.map((p) => (p.id === pack.id ? pack : p)));
    if (date !== undefined) setDates((old) => ({ ...old, [pack.id]: date }));
    const before = packages.find((p) => p.id === pack.id);
    if (pack.editingAssigneeId !== before?.editingAssigneeId || pack.clientProduces !== before?.clientProduces)
      setTasks((old) =>
        old.map((t) =>
          t.captacaoId === pack.id && inheritsCaptureEditor(t.assigneeId, t.assigneeSource)
            ? { ...t, ...packageAssignee(pack) }
            : t,
        ),
      );
  }
  const common = { plan, project, tasks, packages, members, tags: formatTags, preview };
  const actions = canEdit && !creativeOnly && (
    <Popover open={menu} onOpenChange={setMenu}>
      <PopoverTrigger className="pc-manage" aria-label="Ações do plano">
        <Ellipsis size={18} />
      </PopoverTrigger>
      <PopoverContent align="end" className="choice-popup pl-options">
        {editable && (
          <button
            className="pc-manage"
            onClick={() => {
              setMenu(false);
              setSettings(true);
            }}
          >
            <Pencil size={16} />
            Editar plano
          </button>
        )}
        {editable && (
          <button className="pc-manage" onClick={() => choose("loose")}>
            <FolderInput size={16} />
            Adicionar existente ({loose.length})
          </button>
        )}
        <button className="pc-manage" onClick={() => choose("move")}>
          <ArrowRightLeft size={16} />
          Transferir para outro plano
        </button>
        {editable && content && (
          <PlanRescheduleButton
            planId={plan.id}
            onClose={() => setMenu(false)}
            onApplied={(items) => {
              setTasks(items);
              setMessage("Calendário reorganizado.");
            }}
            preview={
              preview
                ? {
                    tasks,
                    items: tasks.map((t) => ({
                      id: t.id,
                      name: t.name,
                      status: t.status,
                      dueDate: t.dueDate,
                      seasonal: !!t.seasonal,
                      formats: t.formatTagIds.map((id) => formatTags.find((f) => f.id === id)?.label || ""),
                    })),
                  }
                : undefined
            }
          />
        )}
      </PopoverContent>
    </Popover>
  );
  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page pl-detail">
      {pack && (
        <PackagePage
          key={pack.id}
          plan={plan}
          project={project}
          pack={pack}
          date={dates[pack.id] || ""}
          tasks={tasks.filter((t) => t.captacaoId === pack.id).sort((a, b) => (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0))}
          approvals={approvals}
          members={members}
          tags={formatTags}
          colors={statusColors}
          preview={preview}
          editable={editable}
          editTasks={editTasks}
          back={() => openPackage()}
          update={updatePackage}
          remove={(id) => {
            setPackages((old) => old.filter((p) => p.id !== id));
            setTasks((old) => old.map((t) => (t.captacaoId === id ? { ...t, captacaoId: undefined } : t)));
            openPackage();
            setMessage("Pacote removido.");
          }}
          attach={choose}
          open={setTask}
          saveTasks={(items) => setTasks((old) => old.map((t) => items.find((i) => i.id === t.id) ?? t))}
        />
      )}
      {!pack && (
      <>
      <Link className="pc-back" href={base + (plan.periodMonth ? "?mes=" + plan.periodMonth : "")}>
        <ArrowLeft size={14} />
        Planos
      </Link>
      <header className="pl-line pl-profile">
        <div className="pl-person">
          <Avatar name={project.name} imageUrl={project.avatarUrl} size={54} color={project.avatarColor} />
          <div>
            <h1>{project.name}</h1>
            <div className="pl-actions">
              <SingleChoice
                title="Plano"
                buttonClass="pl-choice"
                value={plan.id}
                disabled={!others.length}
                options={() =>
                  others.map((p) => ({
                    id: p.id,
                    label: planLabel(p),
                    hint: planType(p) + (isPlanClosed(p, current) ? " · Encerrado" : ""),
                  }))
                }
                choose={(id) => location.assign(base + "/" + id)}
              >
                {planLabel(plan)}
              </SingleChoice>
              <span className="pl-track" data-paid={plan.track === "paid"}>
                {planType(plan)}
              </span>
              {closed && <small>Encerrado</small>}
            </div>
          </div>
        </div>
        <div className="pl-actions">
          <Mix tasks={tasks} tags={formatTags} />
          <PlanProgress tasks={tasks} />
          {editable && content && (
            <button className="pc-manage" onClick={() => setGrouping(true)}>
              <Package size={16} />
              Novo pacote
            </button>
          )}
          {actions}
        </div>
      </header>
      {!creativeOnly && (
        <nav className="os-tabs" aria-label="Áreas do plano">
          {[
            ["producao", "Produção"],
            ...(content ? [["pacotes", "Pacotes"]] : []),
            ...(plan.kind !== "presentation" ? [["aprovacoes", "Aprovações"]] : []),
          ].map(([id, label]) => (
            <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => changeTab(id)}>
              {label}
              {id === "pacotes" && <small>{packages.length}</small>}
              {id === "aprovacoes" &&
                tasks.some((t) => t.status === "para_aprovacao" || t.status === "aprovacao_copy") && (
                  <small>
                    {tasks.filter((t) => t.status === "para_aprovacao" || t.status === "aprovacao_copy").length}
                  </small>
                )}
            </button>
          ))}
        </nav>
      )}
      {closed && (
        <div className="pl-line pl-note">
          Plano encerrado · Somente leitura
          {canEdit && tasks.some((t) => !CLOSED_TASK_STATUSES.includes(t.status)) && (
            <button className="pl-text" onClick={() => choose("move")}>
              Transferir pendências
            </button>
          )}
        </div>
      )}
      {message && (
        <button className="pl-text pl-note" role="status" onClick={() => setMessage("")}>
          <CompletionMark done />
          {message}
        </button>
      )}
      <div hidden={tab !== "producao"}>
        {!tasks.length && editable && (
          <div className="pl-empty">
            <h2>O que vamos produzir?</h2>
            <p>Comece pelas quantidades de cada formato ou aproveite o que já existe neste projeto.</p>
            <div className="pl-actions">
              {content && (
                <button className="os-new" onClick={() => setBuilder(true)}>
                  <Plus size={15} />
                  {drafted ? "Continuar montagem (" + drafted + ")" : "Montar produção"}
                </button>
              )}
              <button className="pc-manage" onClick={() => choose("loose")}>
                Adicionar existente ({loose.length})
              </button>
            </div>
          </div>
        )}
        <TarefasView
          initialTasks={tasks}
          initialProjects={[project]}
          fixedProject={project}
          preview={preview}
          initialMembers={members}
          initialFormatTags={formatTags}
          initialChannelTags={channelTags}
          categoryTags={categoryTags}
          initialStatusColors={statusColors}
          currentUserId={currentUserId}
          canEdit={editTasks}
          canDelete={editable}
          initialPreferences={{ ...defaultPreferences(), showFinalized: true }}
          planScope={{ plan, packages: creativeOnly ? [] : packages, canCreate: editable, setTasks }}
        />
      </div>
      {tab === "pacotes" && (
        <PlanPackages {...common} approvals={approvals} dates={dates} editable={editable} open={openPackage} />
      )}
      {tab === "aprovacoes" && (
        <PlanReviews
          plan={plan}
          project={project}
          tasks={tasks}
          tags={formatTags}
          approvals={approvals}
          responses={responses}
          preview={preview}
          editable={editable}
          closed={closed}
          open={setTask}
          onRound={(items, stage) => {
            if (!preview) return location.reload();
            setDecisions(approvals);
            setTasks((old) =>
              old.map((t) =>
                items.some((i) => i.id === t.id)
                  ? { ...t, status: stage === "copy" ? "aprovacao_copy" : "para_aprovacao" }
                  : t,
              ),
            );
          }}
          onDecision={(r) => {
            if (!preview) return location.reload();
            setDecisions([
              ...approvals.filter((a) => a.taskId !== r.taskId),
              { taskId: r.taskId, status: r.status, reviewVersion: r.reviewVersion, updatedAt: r.createdAt },
            ]);
            setResponses((old) => [r, ...old]);
            setTasks((old) =>
              old.map((t) =>
                t.id === r.taskId ? { ...t, status: taskStatusAfterClientDecision("creative", r.status) } : t,
              ),
            );
          }}
        />
      )}
      </>
      )}
      {settings && (
        <PlanSettings
          plan={plan}
          project={project}
          plans={projectPlans}
          current={current}
          empty={!tasks.length && !packages.length}
          preview={preview}
          close={() => setSettings(false)}
        />
      )}
      {grouping && editable && content && (
        <NewPackage
          {...common}
          drafted={drafted}
          close={() => setGrouping(false)}
          produce={() => {
            setGrouping(false);
            setBuilder(true);
          }}
          created={(pack) => setPackages((old) => [...old, pack])}
          moved={saveTask}
          finish={(pack) => {
            setGrouping(false);
            setMessage("Pacote " + pack.label + " criado.");
            openPackage();
          }}
        />
      )}
      {(builder || draft?.open) && editable && content && (
        <PackageBuilder
          {...common}
          draftKey={draftKey}
          draft={draft}
          close={() => setBuilder(false)}
          add={(pack, items) => {
            setPackages((old) => [...old, pack]);
            setTasks((old) => [...old, ...items]);
          }}
          finish={() => {
            setBuilder(false);
            setActive(undefined);
            changeTab("pacotes");
          }}
        />
      )}
      {task && (
        <TaskDetailLoader
          task={task}
          listed={tasks.find((item) => item.id === task.id)}
          preview={preview}
          fixedProject={project}
          projects={[project]}
          members={members}
          formatTags={formatTags}
          channelTags={channelTags}
          categoryTags={categoryTags}
          statusColors={statusColors}
          captacoes={packages}
          currentUserId={currentUserId}
          defaultProjectId={project.id}
          canEdit={editTasks}
          canDelete={editable}
          allowDeleteAndDuplicate={editable}
          onClose={() => setTask(undefined)}
          onSaved={saveTask}
          onDeleted={(id) => {
            setTasks((old) => old.filter((t) => t.id !== id));
            setTask(undefined);
          }}
          onDuplicated={(t) => {
            setTasks((old) => [...old, t]);
            setTask(undefined);
          }}
          onTagCreated={() => {}}
        />
      )}
      {picker && (
        <Dialog open onOpenChange={(v) => !v && !busy && setPicker("")}>
          <DialogContent className="os-create pl-dialog !max-w-[590px]">
            <DialogTitle>
              {picker === "move"
                ? "Transferir pendências"
                : picker === "loose"
                  ? "Adicionar existente"
                  : "Adicionar ao pacote"}
            </DialogTitle>
            {picker === "move" &&
              (targets.length ? (
                <ProjectSelect
                  label="Plano de destino"
                  value={target}
                  change={setTarget}
                  options={targets.map((p) => ({ value: p.id, label: planOption(p) }))}
                />
              ) : (
                <p>Crie outro plano ativo para este cliente antes de transferir.</p>
              ))}
            <p>
              {picker === "move"
                ? "Os itens saem deste plano e do pacote atual. As datas serão mantidas."
                : picker === "loose"
                  ? "Tarefas abertas de " + project.name + " sem plano."
                  : "Ao adicionar, o item sai do pacote anterior."}
            </p>
            {candidates.length > 0 && (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar pelo título"
              />
            )}
            <div className="pl-picker">
              {candidates
                .filter((t) => foldText(t.name).includes(foldText(query)))
                .map((t) => (
                  <button
                    key={t.id}
                    disabled={busy}
                    aria-pressed={picked.includes(t.id)}
                    onClick={() =>
                      setPicked((old) => (old.includes(t.id) ? old.filter((id) => id !== t.id) : [...old, t.id]))
                    }
                  >
                    <CompletionMark done={picked.includes(t.id)} />
                    {t.name}
                    <small>{packages.find((p) => p.id === t.captacaoId)?.label}</small>
                  </button>
                ))}
              {!candidates.length && <p>Nenhum item disponível.</p>}
            </div>
            {error && <p role="alert">{error}</p>}
            <footer>
              <button className="pc-manage" disabled={busy} onClick={() => setPicker("")}>
                Cancelar
              </button>
              <button
                className="os-new"
                disabled={!picked.length || busy || (picker === "move" && !target)}
                onClick={apply}
              >
                {busy
                  ? "Salvando…"
                  : (picker === "move" ? "Confirmar transferência" : "Adicionar") + " (" + picked.length + ")"}
              </button>
            </footer>
          </DialogContent>
        </Dialog>
      )}
    </main>
  );
}
