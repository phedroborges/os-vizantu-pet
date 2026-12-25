"use client";

import { ArrowRight, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { VzLoading } from "@/components/vz/loading";
import { dayHeading, formatDateTime, formatTime } from "@/lib/dates";
import { DESCRIPTION_SECTIONS } from "@/lib/description-sections";
import { responseError } from "@/lib/request-error";
import { changedText, restorePayload } from "@/lib/task-timeline";
import type { Task, TaskActivityEvent } from "@/lib/types";

const ALL = "all";
const EXCERPT = 180;
// O texto guarda o título de cada bloco entre asteriscos; aqui ele só atrapalha.
const clean = (text: string) => text.replaceAll("**", "").replace(/\s+/g, " ").trim();
const excerpt = (text: string) => { const short = clean(text); return short.length > EXCERPT ? `${short.slice(0, EXCERPT).trimEnd()}…` : short; };
// Um pouco da frase em volta, na mesma linha, para dar para achar o trecho.
const lead = (text: string) => { const line = clean(text.slice(text.lastIndexOf("\n") + 1)); return line.length > 60 ? `…${line.slice(line.indexOf(" ", line.length - 60))}` : line; };
const tail = (text: string) => { const line = clean(text.split("\n")[0]); return line.length > 60 ? `${line.slice(0, line.lastIndexOf(" ", 60))}…` : line; };
const isText = (event: TaskActivityEvent) => event.fieldKey === "description" || event.fieldKey === "name";
const text = (value: unknown) => typeof value === "string" ? value : "";

function title(event: TaskActivityEvent, labels: Record<string, string>) {
  const sections = event.sections?.map((key) => DESCRIPTION_SECTIONS.find((section) => section.key === key)?.label ?? "Anotações");
  return sections?.length ? sections.join(", ") : labels[event.fieldKey] || event.fieldKey;
}

// As edições da tarefa, com o antes e o depois. É daqui que se desfaz um erro.
export function TaskHistoryDialog({ taskId, labels, formatValue, canEdit, previewEvents, onPreviewRestore, onClose, onRestored }: {
  taskId: string;
  labels: Record<string, string>;
  /** Valor legível de um campo (nome do responsável, rótulo do status…). */
  formatValue: (field: string, value: unknown) => string;
  canEdit: boolean;
  /** Prévia local: as edições já vêm prontas e restaurar não chama o servidor. */
  previewEvents?: TaskActivityEvent[];
  onPreviewRestore?: (payload: Record<string, unknown>) => void;
  onClose: () => void;
  onRestored: (task: Task) => void;
}) {
  const [loaded, setLoaded] = useState<TaskActivityEvent[] | null>(null);
  const [field, setField] = useState(ALL);
  const [open, setOpen] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [problem, setProblem] = useState("");
  const [reload, setReload] = useState(0);
  const local = Boolean(previewEvents);
  const events = previewEvents ?? loaded;

  useEffect(() => {
    if (local) return;
    let active = true;
    fetch(`/api/tasks/${taskId}?history=all`)
      .then(async (response) => {
        if (!active) return;
        if (!response.ok) return setProblem(await responseError(response, "carregar o histórico da tarefa"));
        setLoaded((await response.json()).activity || []);
      })
      .catch(() => { if (active) setProblem("Não foi possível carregar o histórico. Verifique a conexão."); });
    return () => { active = false; };
  }, [taskId, reload, local]);

  const fields = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of events || []) counts.set(event.fieldKey, (counts.get(event.fieldKey) || 0) + 1);
    return [...counts].filter(([key]) => key !== "created").sort((a, b) => b[1] - a[1]);
  }, [events]);
  const days = useMemo(() => {
    const groups: { day: string; events: TaskActivityEvent[] }[] = [];
    for (const event of events || []) {
      if (field !== ALL && event.fieldKey !== field) continue;
      const day = dayHeading(event.createdAt);
      if (groups.at(-1)?.day === day) groups.at(-1)!.events.push(event);
      else groups.push({ day, events: [event] });
    }
    return groups;
  }, [events, field]);

  async function restore(event: TaskActivityEvent) {
    const payload = restorePayload(event);
    if (!payload || restoring) return;
    if (onPreviewRestore) { onPreviewRestore(payload); setConfirming(null); return; }
    setRestoring(true);
    setProblem("");
    try {
      const response = await fetch(`/api/tasks/${taskId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!response.ok) return setProblem(await responseError(response, "restaurar a versão"));
      onRestored((await response.json()).task);
      setConfirming(null);
      setReload((count) => count + 1);
    } catch {
      setProblem("Não foi possível restaurar. Verifique a conexão.");
    } finally {
      setRestoring(false);
    }
  }

  function change(event: TaskActivityEvent) {
    if (isText(event)) {
      const part = changedText(text(event.oldValue), text(event.newValue));
      const inLine = !/\n/.test(part.removed + part.added);
      return <p className="tk-diff">
        {inLine ? lead(part.lead) : null} {clean(part.removed) ? <del>{excerpt(part.removed)}</del> : null} {clean(part.added) ? <ins>{excerpt(part.added)}</ins> : null} {inLine ? tail(part.tail) : null}
      </p>;
    }
    return <p className="tk-swap"><span>{formatValue(event.fieldKey, event.oldValue)}</span><ArrowRight size={14} aria-label="para" /><b>{formatValue(event.fieldKey, event.newValue)}</b></p>;
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="os-create pl-dialog tk-history !max-w-[720px]">
        <div>
          <DialogTitle>Edições da tarefa</DialogTitle>
          <p>O que mudou, da mais nova para a mais antiga. Se algo saiu errado, dá para voltar como estava.</p>
        </div>
        {fields.length > 1 ? <div className="tk-fields" role="group" aria-label="Mostrar">
          <button type="button" aria-pressed={field === ALL} onClick={() => setField(ALL)}>Tudo</button>
          {fields.map(([key, count]) => <button type="button" key={key} aria-pressed={field === key} onClick={() => setField(key)}>{labels[key] || key} <small>{count}</small></button>)}
        </div> : null}
        {problem ? <p role="alert">{problem}</p> : null}
        <div className="tk-edits">
          {events === null && !problem ? <VzLoading label="Carregando as edições…" /> : null}
          {events && !days.length ? <p className="tk-empty">Nenhuma edição por enquanto.</p> : null}
          {days.map(({ day, events: items }) => <section key={day}>
            <h4>{day}</h4>
            {items.map((event) => {
              const created = event.fieldKey === "created";
              const payload = created ? null : restorePayload(event);
              const expanded = open === event.id;
              return <article key={event.id}>
                <header>
                  <div><strong>{created ? "Tarefa criada" : title(event, labels)}</strong><small title={formatDateTime(event.createdAt)}>{event.actorName} · {formatTime(event.createdAt)}</small></div>
                  {canEdit && payload && confirming !== event.id ? <button type="button" className="pl-text" onClick={() => setConfirming(event.id)}><RotateCcw size={14} /> Voltar como estava</button> : null}
                </header>
                {created ? null : expanded ? (
                  <div className="tk-full"><div><small>Antes</small><pre>{text(event.oldValue).replaceAll("**", "") || "Vazio"}</pre></div><div><small>Depois</small><pre>{text(event.newValue).replaceAll("**", "") || "Vazio"}</pre></div></div>
                ) : change(event)}
                {event.fieldKey === "description" ? <button type="button" className="pl-text" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : event.id)}>{expanded ? "Fechar texto" : "Ver texto inteiro"}</button> : null}
                {confirming === event.id ? <div className="tk-confirm">
                  <span>{title(event, labels)} volta a ser como era antes desta edição.</span>
                  <button type="button" className="pc-manage" disabled={restoring} onClick={() => setConfirming(null)}>Cancelar</button>
                  <button type="button" className="os-new" disabled={restoring} onClick={() => restore(event)}>{restoring ? "Voltando…" : "Voltar"}</button>
                </div> : null}
              </article>;
            })}
          </section>)}
        </div>
      </DialogContent>
    </Dialog>
  );
}
