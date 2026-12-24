"use client";

// Onboard do cliente: o checklist padrão da Vizantu, igual para todo projeto.
//
// A lista mora em lib/onboarding/checklist.ts. Marcar salva na hora (uma
// marcação por pedido, em fila), como a equipe do projeto: um checklist com
// botão "salvar" no fim é daqueles em que se esquece de clicar.

import { ProjectSelect } from "./project-choice";
import { CompletionMark, InlineNotes } from "./project-controls";
import { ArrowRight, NotebookPen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/vz";
import { VzLoading } from "@/components/vz/loading";
import { responseError } from "@/lib/request-error";
import {
  applyPatch,
  answered,
  isDecisionCheck,
  FIELDS,
  itemApplies,
  noticeApplies,
  progressOf,
  EMPTY_ONBOARDING,
  SECTIONS,
  type OnboardingData,
  type OnboardingPatch,
} from "@/lib/onboarding/checklist";

const NOTES_MS = 700;
const shortDate = (iso: string) => (iso.length === 10 ? `${iso.slice(8)}/${iso.slice(5, 7)}` : "");

/** O checklist de exemplo da prévia. Um projeto criado por lá começa em branco. */
export function demoOnboarding(projectId: string): OnboardingData {
  if (!projectId.startsWith("pet-")) return EMPTY_ONBOARDING;
  const done = SECTIONS.slice(0, 2).flatMap((section, i) => section.items.slice(0, i ? 2 : undefined));
  return {
    checks: Object.fromEntries(done.map((item) => [item.key, "2026-09-05"])),
    fields: { site: "sim", crm: "chat", erp: "simplesvet" },
    notes: "",
    updatedAt: null,
  };
}

export function ProjectOnboardPanel({
  projectId,
  projectName,
  canEdit,
  preview,
}: {
  preview?: boolean;
  projectId: string;
  projectName: string;
  canEdit: boolean;
}) {
  const [data, setData] = useState<OnboardingData | null>(null);
  const [message, setMessage] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [selected, choose] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const notesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (preview) {
      const saved = sessionStorage.getItem("demo-check-" + projectId);
      void Promise.resolve().then(() => setData(saved ? JSON.parse(saved) : demoOnboarding(projectId)));
      return;
    }
    let alive = true;
    (async () => {
      try {
        const response = await fetch(`/api/projects/${projectId}/onboarding`);
        if (!alive) return;
        if (!response.ok) {
          setMessage(await responseError(response, "carregar o onboard"));
          return;
        }
        setData((await response.json()).onboarding);
      } catch {
        if (alive) setMessage("Não foi possível carregar o onboard. Confira a conexão e recarregue.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [projectId, preview]);
  useEffect(() => {
    if (preview && data) sessionStorage.setItem("demo-check-" + projectId, JSON.stringify(data));
  }, [data, preview, projectId]);

  function send(patch: OnboardingPatch) {
    if (!canEdit) return;
    setData((current) => current && applyPatch(current, patch, new Date().toLocaleDateString("sv")));
    if (preview) {
      setSaveState("saved");
      return;
    }
    setSaveState("saving");
    queue.current = queue.current.then(async () => {
      try {
        const response = await fetch(`/api/projects/${projectId}/onboarding`, {
          method: "PATCH",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (!response.ok) throw new Error(await responseError(response, "salvar o onboard"));
        setMessage("");
        setSaveState("saved");
      } catch (error) {
        setSaveState("error");
        setMessage(error instanceof Error ? error.message : "Não foi possível salvar. Tente de novo.");
      }
    });
  }

  function typeNotes(value: string) {
    setData((current) => current && { ...current, notes: value });
    if (preview) {
      setSaveState("saved");
      return;
    }
    setSaveState("saving");
    if (notesTimer.current) clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(() => {
      notesTimer.current = null;
      send({ notes: value });
    }, NOTES_MS);
  }

  if (!data)
    return (
      <Card>
        {message ? (
          <p className="form-message" role="status">
            {message}
          </p>
        ) : (
          <VzLoading label="Carregando o onboard…" />
        )}
      </Card>
    );

  const progress = progressOf(data);
  const active =
    selected ||
    SECTIONS.find((s) => progress.perSection[s.id].done < progress.perSection[s.id].total)?.id ||
    SECTIONS[0].id;
  const status =
    saveState === "saving"
      ? "Salvando..."
      : saveState === "saved"
        ? "Salvo"
        : saveState === "error"
          ? "Erro ao salvar"
          : "";

  const index = SECTIONS.findIndex((s) => s.id === active);
  const section = SECTIONS[index];
  const { done, total } = progress.perSection[active];
  const field = FIELDS.find((f) => f.key === active);
  const otherKey = field?.key === "erp" ? "erpOutro" : "crmOutro";
  const items = section.items.filter(
    (item) => !isDecisionCheck(item.key) && itemApplies(item, data.fields) && (!onlyPending || !data.checks[item.key]),
  );
  const next = [...SECTIONS.slice(index + 1), ...SECTIONS.slice(0, index)].find(
    (s) => progress.perSection[s.id].done < progress.perSection[s.id].total,
  );
  function openSection(id: string) {
    choose(id);
    document.getElementById("setup-list")?.scrollIntoView({ block: "nearest" });
  }
  return (
    <section className="mg-guide ob-setup">
      <aside className="mg-index">
        <div className="mg-progress">
          <span>Implementação</span>
          <div>
            <strong>{progress.percent}%</strong> concluído
          </div>
          <progress max={progress.total} value={progress.done} aria-label="Progresso da implementação" />
          <small>
            {progress.done} de {progress.total} itens · {progress.total - progress.done} pendentes
          </small>
        </div>
        <nav aria-label="Etapas do onboarding">
          {SECTIONS.map((s, i) => {
            const n = progress.perSection[s.id];
            return (
              <button key={s.id} aria-current={active === s.id ? "step" : undefined} onClick={() => openSection(s.id)}>
                {n.done === n.total ? <CompletionMark done filled /> : <small>{String(i + 1).padStart(2, "0")}</small>}
                {s.title}
                <span>
                  {n.done}/{n.total}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>
      <div className="mg-paper">
        <header className="mg-heading" id="setup-list">
          <div>
            <small>
              Etapa {index + 1} de {SECTIONS.length} · {projectName}
            </small>
            <h2>{section.title}</h2>
          </div>
          <div className="ob-show" role="group" aria-label="Itens da etapa">
            {["Todos", "Pendentes"].map((label, i) => (
              <button key={label} aria-pressed={onlyPending === !!i} onClick={() => setOnlyPending(!!i)}>
                {label}
                {i ? " · " + (total - done) : ""}
              </button>
            ))}
          </div>
        </header>
        {message && (
          <p className="pc-danger" role="alert">
            {message}
          </p>
        )}
        <div className="ob-list">
          {field && (
            <div key={field.key} className="ob-requirement">
              <div className="ob-row">
                <CompletionMark done={answered(field.key, data.fields)} filled />
                <strong>
                  {field.key === "site"
                    ? field.label
                    : field.key === "crm"
                      ? "Qual CRM será usado?"
                      : "Qual ERP o cliente usa?"}
                </strong>
                <ProjectSelect
                  disabled={!canEdit}
                  label={field.label}
                  value={data.fields[field.key] || ""}
                  options={field.options}
                  change={(v) => {
                    choose(active);
                    send({ fields: { [field.key]: v } });
                  }}
                />
              </div>
              {data.fields[field.key] === "outro" && (
                <div className="mg-field">
                  <InlineNotes
                    disabled={!canEdit}
                    aria-label="Nome do sistema"
                    placeholder="Digite o nome do sistema"
                    value={data.fields[otherKey] || ""}
                    maxLength={80}
                    onChange={(e) => {
                      const value = e.target.value;
                      setData((cur) => cur && { ...cur, fields: { ...cur.fields, [otherKey]: value } });
                    }}
                    onBlur={(e) => send({ fields: { [otherKey]: e.target.value } })}
                  />
                </div>
              )}
              {noticeApplies(section, data.fields) && <p>{section.notice?.text}</p>}
            </div>
          )}
          {items.map((item) => (
            <button
              key={item.key}
              role="checkbox"
              aria-checked={!!data.checks[item.key]}
              disabled={!canEdit}
              className="ob-row"
              onClick={() => {
                choose(active);
                send({ checks: { [item.key]: !data.checks[item.key] } });
              }}
            >
              <CompletionMark done={!!data.checks[item.key]} filled />
              <span>
                <strong>{item.title}</strong>
                {item.hint && <small>{item.hint}</small>}
              </span>
              {data.checks[item.key] && (
                <time dateTime={data.checks[item.key]}>{shortDate(data.checks[item.key])}</time>
              )}
            </button>
          ))}
          {(done === total || next) && (
            <div className="ob-end">
              {done === total && (
                <span>
                  <CompletionMark done />
                  Etapa concluída
                </span>
              )}
              {next && (
                <button className="mg-quiet" onClick={() => openSection(next.id)}>
                  Próxima pendência <ArrowRight size={15} />
                </button>
              )}
            </div>
          )}
        </div>
        <section className="ob-notes">
          <h3>
            <NotebookPen size={17} />
            Observações do onboarding<small role="status">{status}</small>
          </h3>
          <div className="mg-field">
            <InlineNotes
              disabled={!canEdit}
              aria-label="Observações do onboarding"
              value={data.notes}
              maxLength={4000}
              placeholder={canEdit ? "Anote combinados, contatos e datas de retorno…" : "Sem observações"}
              onChange={(e) => typeNotes(e.target.value)}
              onBlur={() => {
                if (notesTimer.current) {
                  clearTimeout(notesTimer.current);
                  notesTimer.current = null;
                  send({ notes: data.notes });
                }
              }}
            />
          </div>
        </section>
      </div>
    </section>
  );
}
