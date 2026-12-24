"use client";

import { AlignLeft, ArrowDown, ArrowDown01, ArrowLeft, ArrowLeftRight, ArrowUp, CalendarDays, Check, CircleCheck, CircleDashed, Copy, Ellipsis, ExternalLink, Gauge, Hash, ListChecks, Lock, Plus, Send, SlidersHorizontal, Star, ThumbsUp, Trash2, Type, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { CompletionMark, InlineNotes } from "@/components/project-controls";
import { ProjectSelect } from "@/components/project-choice";
import { PublicSurvey } from "@/components/public-survey";
import { SurveyAnswers } from "@/components/survey-answers";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/whatsapp-parts";
import { useCurrentTab } from "@/lib/use-current-tab";
import { useSwap } from "@/lib/use-swap";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, type SendRequest } from "@/lib/send-request";
import { cleanQuestion, hasList, QUESTION_TYPES, questionOptions } from "@/lib/survey-questions";
import { surveySections } from "@/lib/survey-results";
import type { Project, Survey, SurveyQuestion, SurveyQuestionType, SurveyStatus } from "@/lib/types";

export const SURVEY_STATUS: Record<SurveyStatus, { label: string; tone: string }> = {
  published: { label: "Aberta", tone: "green" },
  draft: { label: "Rascunho", tone: "amber" },
  closed: { label: "Encerrada", tone: "" },
};
const ICONS: Record<SurveyQuestionType, typeof Star> = {
  single_choice: CircleCheck,
  multiple_choice: ListChecks,
  yes_no: ThumbsUp,
  ranking: ArrowDown01,
  rating: Star,
  spectrum: ArrowLeftRight,
  scale: SlidersHorizontal,
  nps: Gauge,
  short_text: Type,
  long_text: AlignLeft,
  number: Hash,
  date: CalendarDays,
};
const TYPES = QUESTION_TYPES.map((type) => {
  const Icon = ICONS[type.value];
  return { ...type, icon: <Icon size={17} className="sv-type" /> };
});
const AUTOSAVE = 800;

/** O que impede de gravar, dito para quem está editando. */
export function surveyProblem(survey: Pick<Survey, "title" | "questions">): string {
  if (!survey.title.trim()) return "Dê um nome à pesquisa para salvar.";
  const empty = survey.questions.findIndex((question) => !question.title.trim());
  if (empty >= 0) return `Escreva a pergunta ${empty + 1} para salvar.`;
  const few = survey.questions.findIndex((question) => (hasList(question.type) || question.type === "spectrum") && questionOptions(question).length < 2);
  if (few < 0) return "";
  return survey.questions[few].type === "spectrum" ? `Escreva os dois lados da pergunta ${few + 1}.` : `A pergunta ${few + 1} precisa de pelo menos duas opções diferentes.`;
}

/** Sobe ou desce uma pergunta. Na borda do bloco, ela passa para o vizinho. */
export function moveQuestion(questions: SurveyQuestion[], id: string, step: -1 | 1): SurveyQuestion[] {
  const flat = surveySections(questions).flatMap((section) => section.items);
  const from = flat.findIndex((question) => question.id === id);
  const neighbour = flat[from + step];
  if (from < 0 || !neighbour) return questions;
  if ((neighbour.section || "") !== (flat[from].section || "")) return flat.map((question) => (question.id === id ? { ...question, section: neighbour.section } : question));
  flat[from + step] = flat[from];
  flat[from] = neighbour;
  return flat;
}

function SectionName({ name, rename }: { name: string; rename: (name: string) => void }) {
  const [value, setValue] = useState(name);
  return (
    <div className="mg-field sv-section-name" data-move={"bloco-" + name}>
      <InlineNotes aria-label="Nome do bloco" placeholder="Nome do bloco" value={value} onChange={(e) => setValue(e.target.value.replace(/\n/g, ""))} onBlur={() => value.trim() !== name && rename(value.trim())} />
    </div>
  );
}

export function SurveyEditor({ survey, project, linkBase, request, back, change, removed }: { survey: Survey; project?: Project; linkBase: string; request: SendRequest; back: () => void; change: (survey: Survey) => void; removed: () => void }) {
  const [tab, setTab] = useState<"questions" | "answers" | "preview">(survey.responses.length ? "answers" : "questions");
  const tabs = useCurrentTab(tab);
  const [state, setState] = useState<"" | "saving" | "saved">("");
  const [error, setError] = useState("");
  const [unsaved, setUnsaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [focusId, setFocusId] = useState("");
  const paper = useRef<HTMLElement>(null);
  const beforeMove = useSwap(paper);
  const { confirm, ConfirmDialog } = useConfirm();

  const latest = useRef(survey);
  const timer = useRef<number>(undefined);
  const running = useRef<Promise<boolean> | null>(null);
  const dirty = useRef(false);

  /** Grava o que mudou. Uma gravação por vez, sempre com a versão mais nova. */
  const save = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current);
    if (running.current) await running.current;
    if (!dirty.current) return true;
    if (surveyProblem(latest.current)) return false;
    const run = (async () => {
      dirty.current = false;
      const { id, title, description, questions } = latest.current;
      const clean = questions.map(cleanQuestion);
      setState("saving");
      try {
        const response = await request(`/api/surveys/${id}`, { ...jsonBody("PATCH", { title, description, questions: clean }), keepalive: JSON.stringify(clean).length < 50_000 });
        if (response.ok) {
          setError("");
          setUnsaved(false);
          setState("saved");
          return true;
        }
        setError(await responseError(response, "salvar a pesquisa"));
      } catch {
        setError(networkError("salvar a pesquisa"));
      }
      dirty.current = true;
      setUnsaved(true);
      setState("");
      return false;
    })();
    running.current = run;
    const ok = await run;
    running.current = null;
    return ok;
  }, [request]);
  // Sair no meio da digitação ainda grava o que falta.
  useEffect(() => () => void save(), [save]);

  function edit(patch: Partial<Survey>) {
    latest.current = { ...latest.current, ...patch };
    dirty.current = true;
    change(latest.current);
    setError("");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), AUTOSAVE);
  }
  const questions = survey.questions;
  const setQuestion = (id: string, patch: Partial<SurveyQuestion>) => edit({ questions: latest.current.questions.map((question) => (question.id === id ? { ...question, ...patch } : question)) });

  function addQuestion(section: string, base?: SurveyQuestion) {
    const question: SurveyQuestion = { type: "long_text", required: true, ...base, title: base?.title || "", id: crypto.randomUUID(), section: section || undefined };
    const list = surveySections(questions).flatMap((item) => item.items);
    const at = base ? list.findIndex((item) => item.id === base.id) : list.findLastIndex((item) => (item.section?.trim() || "") === section);
    list.splice(at < 0 ? list.length : at + 1, 0, question);
    edit({ questions: list });
    setFocusId(question.id);
  }

  async function removeQuestion(question: SurveyQuestion) {
    const answered = survey.responses.some((response) => response.answers.some((answer) => answer.questionId === question.id));
    if (answered && !(await confirm({ title: "Excluir a pergunta?", message: "Ela já tem respostas. Sem a pergunta, essas respostas deixam de aparecer na leitura.", confirmLabel: "Excluir pergunta", danger: true }))) return;
    beforeMove();
    edit({ questions: latest.current.questions.filter((item) => item.id !== question.id) });
  }

  function move(question: SurveyQuestion, step: -1 | 1) {
    beforeMove(question.id);
    edit({ questions: moveQuestion(latest.current.questions, question.id, step) });
  }

  async function setStatus(status: SurveyStatus) {
    setMenu(false);
    if (status === "published") {
      const problem = !questions.length ? "Adicione pelo menos uma pergunta antes de publicar." : surveyProblem(latest.current);
      if (problem) return setError(problem);
    }
    if (status === "closed" && !(await confirm({ title: "Encerrar a pesquisa?", message: "O link para de receber respostas. As que já chegaram continuam aqui, e dá para reabrir depois.", confirmLabel: "Encerrar" }))) return;
    setBusy(true);
    try {
      if (!(await save())) return;
      const response = await request(`/api/surveys/${survey.id}`, jsonBody("PATCH", { status }));
      if (!response.ok) return setError(await responseError(response, "mudar a situação da pesquisa"));
      latest.current = { ...latest.current, status };
      change(latest.current);
      setError("");
    } catch {
      setError(networkError("mudar a situação da pesquisa"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setMenu(false);
    const total = survey.responses.length;
    if (!(await confirm({ title: `Excluir “${survey.title}”?`, message: total ? `${total === 1 ? "A resposta recebida também será apagada" : `As ${total} respostas também serão apagadas`}. Não dá para desfazer.` : "Não dá para desfazer.", confirmLabel: "Excluir pesquisa", danger: true }))) return;
    setBusy(true);
    window.clearTimeout(timer.current);
    dirty.current = false;
    try {
      const response = await request(`/api/surveys/${survey.id}`, { method: "DELETE" });
      if (response.ok) return removed();
      setError(await responseError(response, "excluir a pesquisa"));
    } catch {
      setError(networkError("excluir a pesquisa"));
    }
    setBusy(false);
  }

  const problem = surveyProblem(survey);
  const status = SURVEY_STATUS[survey.status];
  const sections = surveySections(questions);
  const named = sections.some((section) => section.name);
  const link = () => window.location.origin + linkBase + survey.token;
  const positions = new Map(sections.flatMap((section) => section.items).map((question, index) => [question.id, index + 1]));
  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page sv-page">
      <button type="button" className="pc-back" onClick={back}><ArrowLeft size={16} /> Pesquisas</button>
      <header className="sv-head">
        <Avatar name={project?.name || "?"} imageUrl={project?.avatarUrl} color={project?.avatarColor} size={52} />
        <div>
          <h1 className="mg-field sv-title">
            <InlineNotes aria-label="Nome da pesquisa" placeholder="Nome da pesquisa" value={survey.title} maxLength={120} onChange={(e) => edit({ title: e.target.value.replace(/\n/g, " ") })} />
          </h1>
          <p>{project?.name || "Projeto removido"} <span className="rl-tag" data-tone={status.tone}>{status.label}</span></p>
        </div>
        <div className="pl-actions">
          {survey.status === "published" ? (
            <>
              <a className="pc-manage" href={linkBase + survey.token} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Abrir</a>
              <CopyButton text={link} />
            </>
          ) : (
            <button type="button" className="os-new" onClick={() => setStatus("published")} disabled={busy}><Send size={15} /> {survey.status === "closed" ? "Reabrir" : "Publicar"}</button>
          )}
          <Popover open={menu} onOpenChange={setMenu}>
            <PopoverTrigger className="rl-icon" aria-label="Mais opções" title="Mais opções"><Ellipsis size={19} /></PopoverTrigger>
            <PopoverContent align="end" className="choice-popup pl-options">
              {survey.status === "published" ? <button type="button" className="pc-manage" onClick={() => setStatus("closed")}><Lock size={15} /> Encerrar pesquisa</button> : null}
              <button type="button" className="pc-manage" data-danger="true" onClick={remove}><Trash2 size={15} /> Excluir pesquisa</button>
            </PopoverContent>
          </Popover>
        </div>
      </header>
      <nav className="os-tabs" aria-label="Pesquisa" ref={tabs}>
        <button aria-current={tab === "questions" ? "page" : undefined} onClick={() => setTab("questions")}>Perguntas · {questions.length}</button>
        <button aria-current={tab === "answers" ? "page" : undefined} onClick={() => setTab("answers")}>Respostas · {survey.responses.length}</button>
        <button aria-current={tab === "preview" ? "page" : undefined} onClick={() => setTab("preview")}>Como o cliente vê</button>
        <span className="sv-state" role="status" data-warn={!!problem}>{problem || (state === "saving" ? "Salvando…" : state === "saved" ? <><Check size={14} /> Salvo</> : "")}</span>
      </nav>
      {error ? <p role="alert" className="rl-alert">{error}{unsaved ? <button type="button" onClick={() => void save()}>Tentar de novo</button> : null}</p> : null}

      {tab === "answers" ? (
        <section className="mg-paper sv-paper">
          <SurveyAnswers survey={survey} emptyDetail={survey.status === "published" ? "Mande o link para o cliente. Cada resposta aparece aqui assim que chegar." : "Publique a pesquisa e mande o link para o cliente."} />
        </section>
      ) : null}

      {tab === "preview" ? (
        <section className="sv-preview">
          <PublicSurvey survey={{ ...survey, responses: [] }} projectName={project?.name || ""} projectAvatar={{ url: project?.avatarUrl, color: project?.avatarColor }} trial />
        </section>
      ) : null}

      {tab === "questions" ? (
        <section className="mg-paper sv-paper" ref={paper}>
          <div className="mg-field sv-intro">
            <InlineNotes aria-label="Mensagem de abertura" placeholder="Explique ao cliente para que servem as perguntas" value={survey.description} onChange={(e) => edit({ description: e.target.value })} />
          </div>
          {sections.map((section) => (
            <section className="sv-block" key={section.items[0].id}>
              {named || sections.length > 1 ? <SectionName key={section.name} name={section.name} rename={(name) => edit({ questions: latest.current.questions.map((question) => ((question.section?.trim() || "") === section.name ? { ...question, section: name || undefined } : question)) })} /> : null}
              <ol>
                {section.items.map((question) => {
                  const position = positions.get(question.id)!;
                  return (
                    <li className="sv-question" key={question.id} data-move={question.id}>
                      <b>{position}</b>
                      <div>
                        <div className="mg-field sv-ask">
                          <InlineNotes aria-label={`Pergunta ${position}`} placeholder="Escreva a pergunta" autoFocus={focusId === question.id} value={question.title} onChange={(e) => setQuestion(question.id, { title: e.target.value.replace(/\n/g, " ") })} />
                        </div>
                        <div className="mg-field sv-help">
                          <InlineNotes aria-label={`Orientação da pergunta ${position}`} placeholder="Orientação para quem responde (opcional)" value={question.description || ""} onChange={(e) => setQuestion(question.id, { description: e.target.value })} />
                        </div>
                        {hasList(question.type) ? (
                          <ul className="sv-options">
                            {(question.options || []).map((option, i, options) => (
                              <li key={i}>
                                {question.type === "ranking" ? <CircleDashed size={16} aria-hidden="true" /> : question.type === "rating" ? <Star size={16} aria-hidden="true" /> : <CompletionMark done={false} />}
                                <div className="mg-field">
                                  <InlineNotes
                                    aria-label={`Opção ${i + 1} da pergunta ${position}`}
                                    placeholder={`Opção ${i + 1}`}
                                    value={option}
                                    autoFocus={!option && i > 1}
                                    onChange={(e) => setQuestion(question.id, { options: options.map((item, j) => (j === i ? e.target.value.replace(/\n/g, "") : item)) })}
                                    onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); if (options.at(-1)?.trim()) setQuestion(question.id, { options: [...options, ""] }); }}
                                  />
                                </div>
                                <button type="button" className="rl-icon" aria-label={`Remover opção ${i + 1}`} onClick={() => setQuestion(question.id, { options: options.filter((_, j) => j !== i) })}><X size={14} /></button>
                              </li>
                            ))}
                            <li><button type="button" className="pl-text" onClick={() => setQuestion(question.id, { options: [...(question.options || []), ""] })}><Plus size={14} /> Opção</button></li>
                          </ul>
                        ) : null}
                        {question.type === "spectrum" ? (
                          <div className="sv-sides">
                            {[0, 1].map((side) => (
                              <div className="mg-field" key={side}>
                                <InlineNotes
                                  aria-label={`${side ? "Segundo" : "Primeiro"} lado da pergunta ${position}`}
                                  placeholder={side ? "Ex.: Divertido" : "Ex.: Sério"}
                                  value={question.options?.[side] || ""}
                                  onChange={(e) => setQuestion(question.id, { options: Object.assign(["", ""], question.options, { [side]: e.target.value.replace(/\n/g, "") }) })}
                                />
                              </div>
                            ))}
                            <ArrowLeftRight size={15} aria-hidden="true" />
                          </div>
                        ) : null}
                        {question.type === "number" ? (
                          <div className="mg-field sv-unit">
                            <small>Unidade</small>
                            <InlineNotes aria-label={`Unidade da pergunta ${position}`} placeholder="R$, %, pessoas (opcional)" maxLength={24} value={question.unit || ""} onChange={(e) => setQuestion(question.id, { unit: e.target.value.replace(/\n/g, "") })} />
                          </div>
                        ) : null}
                        <div className="sv-tools">
                          <ProjectSelect label="Tipo de resposta" value={question.type} options={TYPES} change={(value) => setQuestion(question.id, { type: value as SurveyQuestionType, options: question.options?.length ? question.options : ["", ""] })} />
                          <span className="sv-required"><Switch label={`Pergunta ${position} obrigatória`} checked={question.required} change={(required) => setQuestion(question.id, { required })} /> Obrigatória</span>
                          <span className="sv-icons">
                            <button type="button" className="rl-icon" aria-label={`Subir pergunta ${position}`} title="Subir" data-step="-1" disabled={position === 1} onClick={() => move(question, -1)}><ArrowUp size={15} /></button>
                            <button type="button" className="rl-icon" aria-label={`Descer pergunta ${position}`} title="Descer" data-step="1" disabled={position === questions.length} onClick={() => move(question, 1)}><ArrowDown size={15} /></button>
                            <button type="button" className="rl-icon" aria-label={`Duplicar pergunta ${position}`} title="Duplicar" onClick={() => addQuestion(section.name, question)}><Copy size={15} /></button>
                            <button type="button" className="rl-icon" data-danger="true" aria-label={`Excluir pergunta ${position}`} title="Excluir" onClick={() => removeQuestion(question)}><Trash2 size={15} /></button>
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <button type="button" className="pl-text" data-move={"mais-" + section.name} onClick={() => addQuestion(section.name)}><Plus size={15} /> Pergunta{section.name ? ` em ${section.name}` : ""}</button>
            </section>
          ))}
          <div className="sv-add">
            {!questions.length ? (
              <>
                <p>Comece pela primeira pergunta. Ela aparece para o cliente do jeito que você escrever.</p>
                <button type="button" className="os-new" onClick={() => addQuestion("")}><Plus size={16} /> Adicionar pergunta</button>
              </>
            ) : (
              <button type="button" className="pc-manage" title="Cada bloco vira uma etapa do formulário" onClick={() => { let i = sections.length + 1; while (sections.some((item) => item.name === `Bloco ${i}`)) i += 1; addQuestion(`Bloco ${i}`); }}><Plus size={16} /> Novo bloco de perguntas</button>
            )}
          </div>
        </section>
      ) : null}
      {ConfirmDialog}
    </main>
  );
}
