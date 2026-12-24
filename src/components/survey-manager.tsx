"use client";

import { FileQuestion, Layers, Plus, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";
import { CopyButton } from "@/components/copy-button";
import { InlineNotes } from "@/components/project-controls";
import { ProjectSelect } from "@/components/project-choice";
import { SurveyEditor, SURVEY_STATUS } from "@/components/survey-editor";
import { foldText, ProjectChoice, projectOptions, SingleChoice } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import { surveyNps } from "@/lib/survey-results";
import { SURVEY_TEMPLATES, type SurveyTemplate } from "@/lib/survey-templates";
import type { Project, Survey, SurveyStatus } from "@/lib/types";

const FILTERS: { id: SurveyStatus | ""; label: string }[] = [
  { id: "", label: "Todas" },
  { id: "published", label: "Abertas" },
  { id: "draft", label: "Rascunhos" },
  { id: "closed", label: "Encerradas" },
];
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

function NewSurvey({ projects, projectId, request, close, created }: { projects: Project[]; projectId: string; request: SendRequest; close: () => void; created: (survey: Survey) => void }) {
  const [id, setId] = useState(projectId);
  const [template, setTemplate] = useState<SurveyTemplate>("business_extraction");
  const model = SURVEY_TEMPLATES.find((item) => item.value === template)!;
  // Enquanto ninguém escreve um nome, ele acompanha o modelo.
  const [title, setTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = title ?? model.defaultTitle;

  async function create() {
    setBusy(true);
    setError("");
    try {
      const response = await request("/api/surveys", jsonBody("POST", { projectId: id, title: name.trim(), template }));
      if (!response.ok) { setError(await responseError(response, "criar a pesquisa")); return setBusy(false); }
      created((await response.json()).survey);
    } catch {
      setError(networkError("criar a pesquisa"));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog !max-w-[520px]">
        <DialogTitle>Nova pesquisa</DialogTitle>
        <div className="mg-field rl-headline">
          <InlineNotes aria-label="Nome da pesquisa" placeholder="Nome da pesquisa" value={name} maxLength={120} onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))} />
        </div>
        <div className="pl-fields">
          <div>
            Projeto
            <ProjectChoice projects={projects} value={id} choose={setId} buttonClass="pc-select" />
          </div>
          <div>
            Modelo
            <ProjectSelect label="Modelo" value={template} options={SURVEY_TEMPLATES} change={(value) => setTemplate(value as SurveyTemplate)} />
          </div>
        </div>
        <p>{model.hint}</p>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
          <button type="button" className="os-new" onClick={create} disabled={busy || !id || !name.trim()}>{busy ? "Criando…" : "Criar pesquisa"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

export function SurveyManager({ initialSurveys, projects, initialSurveyId, linkBase = "/p/", request = sendRequest }: { initialSurveys: Survey[]; projects: Project[]; initialSurveyId?: string; linkBase?: string; request?: SendRequest }) {
  const [surveys, setSurveys] = useState(initialSurveys);
  const [openId, setOpenId] = useState(initialSurveyId || "");
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState<SurveyStatus | "">("");
  const [projectId, setProjectId] = useState("");
  const [query, setQuery] = useState("");
  const byId = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  const open = surveys.find((survey) => survey.id === openId);
  const project = byId.get(projectId);

  // A pesquisa aberta fica no endereço: recarregar volta para ela.
  function show(id: string) {
    setOpenId(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("pesquisa", id);
    else url.searchParams.delete("pesquisa");
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  }

  if (open)
    return (
      <SurveyEditor
        key={open.id}
        survey={open}
        project={byId.get(open.projectId)}
        linkBase={linkBase}
        request={request}
        back={() => show("")}
        change={(next) => setSurveys((current) => current.map((item) => (item.id === next.id ? next : item)))}
        removed={() => { setSurveys((current) => current.filter((item) => item.id !== open.id)); show(""); }}
      />
    );

  const inProject = surveys.filter((survey) => (!projectId || survey.projectId === projectId) && foldText(survey.title + " " + (byId.get(survey.projectId)?.name || "")).includes(foldText(query)));
  const shown = inProject.filter((survey) => !status || survey.status === status);
  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page">
      <header className="os-title">
        <h1>Pesquisas</h1>
        <button type="button" className="os-new" onClick={() => setCreating(true)}>
          <Plus size={17} />
          Nova pesquisa
        </button>
      </header>
      <nav className="os-tabs" aria-label="Pesquisas">
        {FILTERS.map(({ id, label }) => {
          const total = surveys.filter((survey) => !id || survey.status === id).length;
          return (
            <button key={id} aria-current={status === id ? "page" : undefined} onClick={() => setStatus(id)}>
              {label}{id && total ? " · " + total : ""}
            </button>
          );
        })}
      </nav>
      {surveys.length ? (
        <>
          <div className="pl-line pl-filters">
            <label className="pl-search sv-search">
              <Search size={16} />
              <input type="search" placeholder="Buscar pesquisa ou cliente" value={query} onChange={(e) => setQuery(e.target.value)} />
              {query ? <button aria-label="Limpar busca" onClick={() => setQuery("")}><X size={14} /></button> : null}
            </label>
            <div className="pl-actions">
              <SingleChoice title="Projeto" buttonClass="pc-select" value={projectId} choose={setProjectId} options={() => [{ id: "", label: "Todos os projetos", icon: <Layers size={16} /> }, ...projectOptions(projects)]}>
                {project ? <><Avatar name={project.name} imageUrl={project.avatarUrl} color={project.avatarColor} size={22} />{project.name}</> : <><Layers size={16} />Todos os projetos</>}
              </SingleChoice>
            </div>
          </div>
          <div className="pl-surface">
            <div className="pl-grid pl-head sv-grid">
              <span>Pesquisa</span>
              <span>Respostas</span>
              <span>NPS</span>
              <span>Situação</span>
              <span />
            </div>
            {shown.map((survey) => {
              const client = byId.get(survey.projectId);
              const nps = surveyNps(survey);
              const last = survey.responses.at(-1);
              const state = SURVEY_STATUS[survey.status];
              return (
                <div className="pl-grid pl-entry sv-grid" key={survey.id}>
                  <button type="button" className="pl-person" onClick={() => show(survey.id)}>
                    <Avatar name={client?.name || "?"} imageUrl={client?.avatarUrl} color={client?.avatarColor} size={40} />
                    <span>
                      <strong>{survey.title}</strong>
                      <small>{client?.name || "Projeto removido"} · {survey.questions.length} {survey.questions.length === 1 ? "pergunta" : "perguntas"}</small>
                    </span>
                  </button>
                  <span className="cm-cell">
                    {survey.responses.length ? <><strong>{survey.responses.length}</strong><small>Última em {day(last!.createdAt)}</small></> : <small>Nenhuma ainda</small>}
                  </span>
                  <span className="cm-cell">{nps ? <strong>{nps.score}</strong> : <small>Não mede</small>}</span>
                  <span className="rl-tag" data-tone={state.tone}>{state.label}</span>
                  <span className="sv-link">{survey.status === "published" ? <CopyButton text={() => window.location.origin + linkBase + survey.token} /> : null}</span>
                </div>
              );
            })}
            {!shown.length ? (
              <div className="pl-empty">
                Nenhuma pesquisa com esse filtro.
                <button className="pl-text" onClick={() => { setQuery(""); setProjectId(""); setStatus(""); }}>Ver todas</button>
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <div className="rl-empty pl-surface">
          <FileQuestion size={30} />
          <h2>Nenhuma pesquisa ainda</h2>
          <p>Conheça o negócio de um cliente novo ou descubra como quem já está com você avalia o trabalho.</p>
          <button type="button" className="os-new" onClick={() => setCreating(true)}>Criar a primeira</button>
        </div>
      )}
      {creating ? <NewSurvey projects={projects} projectId={projectId} request={request} close={() => setCreating(false)} created={(survey) => { setCreating(false); setSurveys((current) => [survey, ...current]); show(survey.id); }} /> : null}
    </main>
  );
}
