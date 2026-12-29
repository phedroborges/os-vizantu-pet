"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, ChevronDown, Ellipsis, ExternalLink, PackageOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { formatDueDate } from "@/lib/dates";
import { CLIENT_ASSIGNEE, producedByClient } from "@/lib/assignee-inheritance";
import { ReferenceList } from "@/components/reference-links";
import { referenceLinks } from "@/lib/content-fields";
import { DESCRIPTION_SECTIONS, parseDescription } from "@/lib/description-sections";
import { isRecorded, isReleased, packagePrep, prepSummary, reorder, scriptOf, type PrepStep } from "@/lib/package-prep";
import { isDiscarded, type Member, type Plan, type PlanCaptacao, type PlanItemApproval, type Project, type StatusColor, type Tag, type Task } from "@/lib/types";
import { Avatar } from "./avatar";
import { useConfirm } from "./confirm-dialog";
import { CopyButton } from "./copy-button";
import { renderMarkdownLite } from "./markdown-lite";
import { formatMeta } from "./tag-icon";
import { Mix, PlanProgress, planLabel, planType } from "./planos-view";
import { CompletionMark, InlineNotes } from "./project-controls";
import { StatusTag, statusColorMap } from "./status-tag";
import { MemberChoice, StatusChoice, TaskDatePicker } from "./task-options";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

type Patch = {
  label?: string;
  packageKind?: "capture" | "creation";
  editingAssigneeId?: string | null;
  recordingAssigneeId?: string | null;
  clientProduces?: boolean;
  suggestedDate?: string;
};
type Props = {
  plan: Plan;
  project: Project;
  pack: PlanCaptacao;
  date: string;
  tasks: Task[];
  approvals: PlanItemApproval[];
  members: Member[];
  tags: Tag[];
  colors: StatusColor[];
  preview: boolean;
  editable: boolean;
  /** Mudar etapa é de quem trabalha na tarefa, mesmo sem poder montar o plano. */
  editTasks: boolean;
  back: () => void;
  update: (pack: PlanCaptacao, date?: string) => void;
  remove: (id: string) => void;
  attach: (id: string) => void;
  open: (task: Task) => void;
  saveTasks: (tasks: Task[]) => void;
};

/** Aplica no exemplo o mesmo que o servidor faria. */
function applyPatch(pack: PlanCaptacao, delta: Patch): PlanCaptacao {
  const kind = delta.packageKind ?? pack.packageKind;
  return {
    ...pack,
    label: delta.label ?? pack.label,
    packageKind: kind,
    editingAssigneeId: delta.clientProduces ? undefined : "editingAssigneeId" in delta ? delta.editingAssigneeId || undefined : pack.editingAssigneeId,
    clientProduces: "editingAssigneeId" in delta || "clientProduces" in delta ? delta.clientProduces || undefined : pack.clientProduces,
    recordingAssigneeId: kind === "creation" ? undefined : "recordingAssigneeId" in delta ? delta.recordingAssigneeId || undefined : pack.recordingAssigneeId,
  };
}

export function PackagePage(props: Props) {
  const { plan, project, pack, date, tasks, approvals, members, tags, preview, editable, editTasks, back, update, remove, attach, open, saveTasks } = props;
  const prep = packagePrep({ pack, date, tasks, approvals });
  const { capture } = prep;
  const colors = statusColorMap(props.colors);
  const [name, setName] = useState(pack.label);
  const [saving, setSaving] = useState("");
  const [failure, setFailure] = useState<Patch | null>(null);
  const [menu, setMenu] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const [reading, setReading] = useState<string>();
  const [problem, setProblem] = useState<{ id: string; text: string }>();
  const [busy, setBusy] = useState("");
  const queue = useRef(Promise.resolve());
  const latest = useRef(pack);
  const timer = useRef<number | undefined>(undefined);
  const { confirm, ConfirmDialog } = useConfirm();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function patch(delta: Patch) {
    if (delta.label !== undefined && !delta.label.trim()) return setSaving("O pacote precisa de um nome.");
    setSaving("Salvando…");
    queue.current = queue.current.then(async () => {
      try {
        let value = latest.current;
        if (preview) value = applyPatch(value, delta);
        else {
          const response = await fetch("/api/plan-captacoes/" + pack.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(delta) });
          if (!response.ok) throw Error();
          value = (await response.json()).captacao || value;
        }
        latest.current = value;
        update(value, delta.suggestedDate);
        setFailure(null);
        setSaving("Salvo");
      } catch {
        setFailure(delta);
        setSaving("");
      }
    });
  }
  function saveName(value: string) {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    patch({ label: value });
  }
  async function saveTask(task: Task, delta: Partial<Pick<Task, "status" | "sequenceOrder">>): Promise<Task> {
    if (preview) return { ...task, ...delta, updatedAt: new Date().toISOString() };
    const response = await fetch("/api/tasks/" + task.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(delta) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error || "Não foi possível salvar. Tente de novo.");
    return data.task;
  }
  async function change(task: Task, action: () => Promise<Task[]>) {
    if (busy) return;
    setBusy(task.id);
    setProblem(undefined);
    try {
      saveTasks(await action());
    } catch (error) {
      setProblem({ id: task.id, text: error instanceof Error ? error.message : "Não foi possível salvar. Tente de novo." });
    } finally {
      setBusy("");
    }
  }
  const setStatus = (task: Task, status: Task["status"]) => change(task, async () => [await saveTask(task, { status })]);
  const markRecorded = (task: Task) => setStatus(task, task.status === "aguardando_captacao" ? "pronto_para_criacao" : "aguardando_captacao");
  const move = (task: Task, step: 1 | -1) =>
    change(task, () => Promise.all(reorder(tasks, task.id, step).changed.map((item) => saveTask(tasks.find((old) => old.id === item.id)!, { sequenceOrder: item.sequenceOrder }))));

  async function discard() {
    setMenu(false);
    const yes = await confirm({
      title: "Remover o pacote?",
      message: tasks.length ? "Os conteúdos continuam no plano, sem pacote." : "O pacote está vazio e sai do plano.",
      danger: true,
      confirmLabel: "Remover",
    });
    if (!yes) return;
    await queue.current;
    try {
      if (!preview && !(await fetch("/api/plan-captacoes/" + pack.id, { method: "DELETE" })).ok) throw Error();
      remove(pack.id);
    } catch {
      setSaving("Não foi possível remover. Tente de novo.");
    }
  }
  /** Abre o primeiro conteúdo que está segurando o pacote. */
  function show(id?: string) {
    if (!id) return;
    setExpanded(id);
    requestAnimationFrame(() => document.getElementById("conteudo-" + id)?.scrollIntoView?.({ block: "center", behavior: "smooth" }));
  }
  const reader = tasks.find((task) => task.id === reading);
  const next = tasks.find((task) => capture && task.status === "aguardando_captacao") ?? tasks.find((task) => !isDiscarded(task));

  function control(step: PrepStep) {
    if (step.key === "data")
      return editable ? (
        <TaskDatePicker value={date} className="pk-value" title={step.label} placeholder="Escolher" onChange={(suggestedDate) => patch({ suggestedDate })} />
      ) : (
        <span>{date ? date.split("-").reverse().join("/") : "Sem data"}</span>
      );
    if (step.key === "grava" || step.key === "edita") {
      const value = step.key === "grava" ? pack.recordingAssigneeId : pack.clientProduces ? CLIENT_ASSIGNEE : pack.editingAssigneeId;
      return editable ? (
        <MemberChoice
          members={members}
          buttonClass="pk-value"
          client={step.key === "edita" ? project : undefined}
          value={value}
          choose={(id) => patch(step.key === "grava" ? { recordingAssigneeId: id } : id === CLIENT_ASSIGNEE ? { clientProduces: true } : { editingAssigneeId: id })}
        />
      ) : (
        <span>{value === CLIENT_ASSIGNEE ? project.name : members.find((member) => member.id === value)?.name || "Ninguém"}</span>
      );
    }
    const text = `${step.count} de ${step.total}`;
    return step.firstMissing ? (
      <button type="button" className="pl-text" onClick={() => show(step.firstMissing)}>{text} <ArrowRight size={14} /></button>
    ) : (
      <span>{text}</span>
    );
  }

  return (
    <div className="pk-page">
      <button type="button" className="pc-back" onClick={back}><ArrowLeft size={14} />{project.name}, {planLabel(plan)}</button>
      <header className="pl-line pl-profile pk-head">
        <div className="pl-person">
          <Avatar name={project.name} imageUrl={project.avatarUrl} size={54} color={project.avatarColor} />
          <div>
            <h1 className="mg-field">
              {editable ? (
                <InlineNotes
                  aria-label="Nome do pacote"
                  value={name}
                  maxLength={140}
                  onChange={(event) => {
                    const value = event.target.value.replace(/\n/g, " ");
                    setName(value);
                    window.clearTimeout(timer.current);
                    timer.current = window.setTimeout(() => saveName(value), 600);
                  }}
                  onBlur={() => timer.current !== undefined && saveName(name)}
                />
              ) : pack.label}
            </h1>
            <div className="pl-actions">
              <span className="pl-track" data-paid={plan.track === "paid"}>{planType(plan)}</span>
              <Mix tasks={tasks} tags={tags} />
              {failure ? (
                <button type="button" role="alert" className="pl-text" onClick={() => patch(failure)}>Não salvou. Tentar de novo</button>
              ) : (
                <small role="status">{saving}</small>
              )}
            </div>
          </div>
        </div>
        <div className="pl-actions">
          <PlanProgress tasks={tasks} />
          {editable ? (
            <Popover open={menu} onOpenChange={setMenu}>
              <PopoverTrigger className="pc-manage" aria-label="Ações do pacote"><Ellipsis size={18} /></PopoverTrigger>
              <PopoverContent align="end" className="choice-popup pl-options">
                <button type="button" className="pc-manage" onClick={() => { setMenu(false); attach(pack.id); }}><Plus size={16} />Adicionar conteúdo</button>
                <button type="button" className="pc-manage" onClick={() => void discard()}><Trash2 size={16} />Remover pacote</button>
              </PopoverContent>
            </Popover>
          ) : null}
          {next ? (
            <button type="button" className="os-new" onClick={() => setReading(next.id)}><BookOpen size={16} />{capture ? "Modo gravação" : "Ler os textos"}</button>
          ) : null}
        </div>
      </header>

      <div className="pk-layout">
        <aside className="mg-index pl-surface pk-prep" aria-label="Preparo do pacote">
          <div className="mg-progress">
            <span>{prep.finished ? "Gravação concluída" : capture ? "Pronto para gravar?" : "Pronto para criar?"}</span>
            {prep.finished ? (
              <div><strong>{prep.recorded}</strong> de {prep.total} gravados</div>
            ) : (
              <div><strong>{prep.steps.length - prep.missing}</strong> de {prep.steps.length} em ordem</div>
            )}
            <div aria-hidden className="mg-segments">
              {prep.steps.map((step) => <i key={step.key} data-full={prep.finished || step.done} />)}
            </div>
            <small>{prep.finished ? "Agora é com a edição." : prepSummary(prep) + (prep.missing || !prep.total ? "" : capture ? ". Pode gravar." : ". Pode criar.")}</small>
          </div>
          <ul>
            {prep.steps.map((step) => (
              <li key={step.key} data-done={step.done}>
                <CompletionMark done={step.done} filled />
                <span><b>{step.label}</b>{control(step)}</span>
              </li>
            ))}
          </ul>
          {editable ? (
            <div className="pk-kind">
              <span id="pk-captacao">Precisa de gravação</span>
              <button type="button" role="switch" className="rl-switch" aria-checked={capture} aria-labelledby="pk-captacao" onClick={() => patch({ packageKind: capture ? "creation" : "capture" })}><i /></button>
            </div>
          ) : null}
        </aside>

        <section className="pl-surface pk-list">
          <div className="pl-line">
            <div>
              <h2>Conteúdos</h2>
              <p>{capture ? (prep.total ? `Na ordem de gravação. ${prep.recorded} de ${prep.total} gravados.` : "Na ordem de gravação.") : "Na ordem de criação."}</p>
            </div>
            {editable ? <button type="button" className="pc-manage" onClick={() => attach(pack.id)}><Plus size={15} />Adicionar</button> : null}
          </div>
          {tasks.map((task, index) => {
            const label = tags.find((tag) => tag.id === task.formatTagIds[0])?.label;
            const { Icon, tone } = formatMeta(label);
            const person = members.find((member) => member.id === task.assigneeId);
            const script = scriptOf(task, capture);
            const recorded = isRecorded(task, approvals);
            const material = task.driveLink && /^https?:\/\//i.test(task.driveLink) ? task.driveLink : "";
            const isOpen = expanded === task.id;
            return (
              <article className="pk-row" id={"conteudo-" + task.id} key={task.id} data-open={isOpen} data-capture={capture}>
                <b className="pk-number">{index + 1}</b>
                <button type="button" className="pk-title" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? undefined : task.id)}>
                  <strong>{task.name}</strong>
                  <span className="pk-meta">
                    <span className="pk-kindof" data-tone={tone}><Icon size={14} />{label || "Sem formato"}</span>
                    <span>{task.dueDate ? "Publica " + formatDueDate(task.dueDate) : "Sem prazo"}</span>
                    <span className="pk-person">
                      {person ? <Avatar name={person.name} imageUrl={person.avatarUrl} size={20} /> : null}
                      {person?.name || (producedByClient(task) ? project.name : "Sem responsável")}
                    </span>
                    {script ? null : <em>{capture ? "Sem roteiro" : "Sem texto"}</em>}
                  </span>
                </button>
                {capture ? (
                  <div className="pk-recorded">
                    {isReleased(task, approvals) && !isDiscarded(task) ? (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={recorded}
                        aria-label={"Gravado: " + task.name}
                        // Depois que a edição começa, desmarcar apagaria trabalho.
                        disabled={!editTasks || busy === task.id || !["aguardando_captacao", "pronto_para_criacao"].includes(task.status)}
                        onClick={() => void markRecorded(task)}
                      >
                        <CompletionMark done={recorded} filled />Gravado
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <div className="pk-status">
                  {editTasks ? <StatusChoice value={task.status} colors={colors} choose={(status) => void setStatus(task, status)} /> : <StatusTag status={task.status} colorByStatus={colors} />}
                </div>
                <ChevronDown className="pk-chevron" size={17} aria-hidden />
                {problem?.id === task.id ? <p role="alert">{problem.text}</p> : null}
                {isOpen ? (
                  <div className="pk-script">
                    {script ? <div>{renderMarkdownLite(script)}</div> : <p>{capture ? "O roteiro ainda não foi escrito." : "O texto ainda não foi escrito."}</p>}
                    <div className="pl-actions">
                      <button type="button" className="pl-text" onClick={() => open(task)}><Pencil size={14} />{script ? "Abrir tarefa" : "Escrever na tarefa"}</button>
                      {material ? <a className="pl-text" href={material} target="_blank" rel="noreferrer">Material <ExternalLink size={13} /></a> : null}
                      {editable && tasks.length > 1 ? (
                        <span className="pk-order">
                          <button type="button" className="rl-icon" aria-label={"Subir " + task.name} title="Subir" disabled={!index || Boolean(busy)} onClick={() => void move(task, -1)}><ArrowUp size={16} /></button>
                          <button type="button" className="rl-icon" aria-label={"Descer " + task.name} title="Descer" disabled={index === tasks.length - 1 || Boolean(busy)} onClick={() => void move(task, 1)}><ArrowDown size={16} /></button>
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
          {!tasks.length ? (
            <div className="pl-empty">
              <PackageOpen size={26} />
              <h2>Pacote vazio</h2>
              <p>{editable ? "Traga os conteúdos do plano que vão ser feitos juntos." : "Nenhum conteúdo entrou neste pacote."}</p>
              {editable ? <button type="button" className="pc-manage" onClick={() => attach(pack.id)}><Plus size={15} />Adicionar conteúdo</button> : null}
            </div>
          ) : null}
        </section>
      </div>
      {reader ? (
        <Reader
          task={reader}
          tasks={tasks.filter((task) => !isDiscarded(task) || task === reader)}
          capture={capture}
          approvals={approvals}
          busy={Boolean(busy)}
          canMark={editTasks}
          error={problem?.id === reader.id ? problem.text : ""}
          go={setReading}
          mark={markRecorded}
          openTask={(task) => { setReading(undefined); open(task); }}
          close={() => setReading(undefined)}
        />
      ) : null}
      {ConfirmDialog}
    </div>
  );
}

/** Um conteúdo por vez, em letra grande, para ler com o celular na mão. */
function Reader({ task, tasks, capture, approvals, busy, canMark, error, go, mark, openTask, close }: {
  task: Task;
  tasks: Task[];
  capture: boolean;
  approvals: PlanItemApproval[];
  busy: boolean;
  canMark: boolean;
  error: string;
  go: (id: string) => void;
  mark: (task: Task) => Promise<void>;
  openTask: (task: Task) => void;
  close: () => void;
}) {
  const index = tasks.indexOf(task);
  const parsed = parseDescription(task.description);
  const text = { ...parsed, referencia: referenceLinks(parsed.referencia).join("\n") };
  const sections = [
    // Na gravação o roteiro vem primeiro; o resto é apoio.
    ...(text.livre ? [{ key: "livre", label: "Texto" }] : []),
    ...[...DESCRIPTION_SECTIONS].sort((a, b) => Number(b.key === "roteiro") - Number(a.key === "roteiro")),
  ].filter(({ key }) => text[key as keyof typeof text]);
  const recorded = isRecorded(task, approvals);
  const markable = capture && canMark && ["aguardando_captacao", "pronto_para_criacao"].includes(task.status);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo?.({ top: 0 }); }, [task.id]);
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && close()}>
      <DialogContent
        className="os-create pl-dialog pk-reader !max-w-[760px]"
        onKeyDown={(event) => {
          const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (step && tasks[index + step]) go(tasks[index + step].id);
        }}
      >
        <header>
          <small>{index + 1} de {tasks.length}</small>
          <DialogTitle>{task.name}</DialogTitle>
        </header>
        <div className="pk-reading" ref={body} tabIndex={0}>
          {sections.map(({ key, label }) => (
            <section key={key} data-main={key === "roteiro" || key === "livre"}>
              <h3>{label}</h3>
              {key === "referencia" ? <ReferenceList value={text.referencia} /> : <div>{renderMarkdownLite(text[key as keyof typeof text])}</div>}
            </section>
          ))}
          {!sections.length ? <p>Nada escrito ainda.</p> : null}
          <div className="pl-actions">
            {sections.length ? <CopyButton label="Copiar texto" text={() => [task.name, ...sections.map(({ key, label }) => `${label}\n${text[key as keyof typeof text]}`)].join("\n\n")} /> : null}
            <button type="button" className="pl-text" onClick={() => openTask(task)}><Pencil size={14} />Abrir tarefa</button>
          </div>
        </div>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" disabled={!index} onClick={() => go(tasks[index - 1].id)} aria-label="Conteúdo anterior"><ArrowLeft size={16} /><span>Anterior</span></button>
          {markable || (capture && recorded) ? (
            <button type="button" role="checkbox" aria-checked={recorded} className="pc-manage pk-mark" disabled={busy || !markable} onClick={() => void mark(task)}><CompletionMark done={recorded} filled />Gravado</button>
          ) : capture ? <small>Texto ainda não liberado</small> : null}
          {tasks[index + 1] ? (
            <button type="button" className="os-new" onClick={() => go(tasks[index + 1].id)} aria-label="Próximo conteúdo"><span>Próximo</span><ArrowRight size={16} /></button>
          ) : (
            <button type="button" className="os-new" onClick={close}>Concluir</button>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  );
}
