"use client";

import { projectStats } from "@/lib/project-overview";
import { ProjectCounts } from "./project-reading";
import { ProjectSelect } from "./project-choice";
import { foldText } from "./task-options";
import { CalendarDays, LayoutGrid, List, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Copy, Folders, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";
import { AvatarPicker } from "@/components/avatar-picker";
import { useConfirm } from "@/components/confirm-dialog";
import { networkError, responseError } from "@/lib/request-error";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Field, IconButton, Input, SearchInput } from "@/components/vz";
import { SETUP_STEPS } from "@/lib/project-setup";
import { PROJECT_STATUSES, type Project, type ProjectStatus } from "@/lib/types";

import type { TaskSummary } from "@/lib/storage";

type ProjectDraft = {
  name: string;
  client: string;
  clientRole: string;
  clientCity: string;
  clientInstagram: string;
  avatarUrl: string | null;
  avatarColor: string | null;
  status: ProjectStatus;
};
const EMPTY_DRAFT: ProjectDraft = {
  name: "",
  client: "",
  clientRole: "",
  clientCity: "",
  clientInstagram: "",
  avatarUrl: null,
  avatarColor: null,
  status: "ativo",
};
export function ProjetosView({
  initialProjects,
  initialTasks,
  canEdit = true,
  canDelete = false,
  preview = false,
}: {
  preview?: boolean;
  initialProjects: Project[];
  initialTasks: TaskSummary[];
  canEdit?: boolean;
  /** Só o dono: excluir leva junto o histórico inteiro do cliente. */
  canDelete?: boolean;
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [draft, setDraft] = useState<ProjectDraft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [linksByProject, setLinksByProject] = useState<Record<string, string>>({});
  const [toast, setToast] = useState("");
  const { confirm, ConfirmDialog } = useConfirm();

  const home = (preview ? "/design-system/os" : "") + "/projetos";
  const [status, setStatus] = useState("todos");
  const [rows, setRows] = useState(false);
  const tasks = useMemo(() => Map.groupBy(initialTasks, (t) => t.projectId), [initialTasks]);
  const visibleProjects = projects.filter(
    (p) =>
      (status === "todos" || p.status === status) &&
      foldText([p.name, p.client, p.clientCity, p.clientInstagram].join(" ")).includes(foldText(query.trim())),
  );
  function update(next: Project[]) {
    if (preview) sessionStorage.setItem("demo-projects", JSON.stringify(next));
    setProjects(next);
  }
  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2400);
  }
  function openEdit(project: Project) {
    setEditingId(project.id);
    setDraft({
      name: project.name,
      client: project.client || "",
      clientRole: project.clientRole || "",
      clientCity: project.clientCity || "",
      clientInstagram: project.clientInstagram || "",
      avatarUrl: project.avatarUrl ?? null,
      avatarColor: project.avatarColor ?? null,
      status: project.status,
    });
    setError("");
    setDialogOpen(true);
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim()) return setError("Informe o nome do projeto.");
    setIsSaving(true);
    setError("");
    if (preview) {
      update(projects.map((p) => (p.id === editingId ? { ...p, ...draft } : p)));
      setDialogOpen(false);
      setIsSaving(false);
      return;
    }
    const response = await fetch(`/api/projects/${editingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    const result = await response.json();
    setIsSaving(false);
    if (!response.ok) return setError(result.error || "Não foi possível salvar o projeto.");
    setProjects((current) =>
      current.map((item) => (item.id === result.project.id ? result.project : item)).toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    );
    setDialogOpen(false);
    notify("Projeto atualizado.");
  }
  async function clientLink(project: Project) {
    const known = linksByProject[project.id];
    if (known) {
      await navigator.clipboard.writeText(known);
      return notify("Link copiado.");
    }
    const response = await fetch(`/api/projects/${project.id}/link`, { method: "POST" });
    const result = await response.json();
    if (!response.ok) return notify("Não foi possível gerar o link.");
    const url = `${window.location.origin}/c/${result.link.token}`;
    setLinksByProject((current) => ({ ...current, [project.id]: url }));
    await navigator.clipboard.writeText(url).catch(() => {});
    notify("Link do cliente gerado e copiado.");
  }
  async function remove(project: Project) {
    if (
      !(await confirm({
        title: `Excluir ${project.name}?`,
        message: "Somem de vez as tarefas, os planos, as senhas, o guia, a linha do tempo, os resultados e o link do cliente. Contratos e CRM continuam, sem o projeto. Se o trabalho só terminou, edite e mude a situação para Concluído.",
        confirmLabel: "Excluir tudo",
        danger: true,
      }))
    )
      return;
    if (preview) {
      update(projects.filter((p) => p.id !== project.id));
      return;
    }
    try {
      const response = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
      if (!response.ok) return notify(await responseError(response, "excluir o projeto"));
    } catch {
      return notify(networkError("excluir o projeto"));
    }
    setProjects((current) => current.filter((item) => item.id !== project.id));
    notify("Projeto excluído.");
  }

  return (
    <>
      <main className="admin-page dashboard os-dashboard pc-page">
        <header className="os-title">
          <h1>Projetos</h1>
          {canEdit && (
            <Link className="os-new" prefetch={false} href={home + "/novo"}>
              <Plus size={16} />
              Novo projeto
            </Link>
          )}
        </header>
        <nav className="os-tabs pc-nav" aria-label="Status do projeto">
          {[
            { value: "todos", label: "Todos" },
            ...PROJECT_STATUSES.map((item, i) => ({ ...item, label: ["Ativos", "Pausados", "Concluídos"][i] })),
          ].map((item) => (
            <button
              key={item.value}
              aria-current={status === item.value ? "page" : undefined}
              onClick={() => setStatus(item.value)}
            >
              {item.label}{" "}
              <small>{projects.filter((p) => item.value === "todos" || p.status === item.value).length}</small>
            </button>
          ))}
        </nav>
        <div className="pc-line pc-search">
          <SearchInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar projeto, cliente ou cidade"
            shortcut={null}
          />
          <div>
            {[LayoutGrid, List].map((Icon, i) => (
              <button key={i} title={i ? "Lista" : "Galeria"} aria-pressed={rows === !!i} onClick={() => setRows(!!i)}>
                <Icon size={17} />
              </button>
            ))}
          </div>
        </div>
        {visibleProjects.length ? (
          <div className={"pc-grid" + (rows ? " pc-rows" : "")}>
            {visibleProjects.map((project) => {
              const scoped = tasks.get(project.id) || [];
              const stats = projectStats(scoped);
              return (
                <article key={project.id}>
                  <Link
                    prefetch={false}
                    href={home + (project.setupStep && canEdit ? "/novo?projeto=" : "/") + project.id}
                    aria-label={(project.setupStep && canEdit ? "Continuar cadastro de " : "Abrir ") + project.name}
                  >
                    <div className="pc-profile">
                      <Avatar name={project.name} imageUrl={project.avatarUrl} size={46} />
                      <div>
                        <h2>{project.name}</h2>
                        <span className="pc-muted">
                          {[project.clientCity, project.clientInstagram].filter(Boolean).join(" · ") ||
                            project.client ||
                            "Projeto interno"}
                        </span>
                      </div>
                      <ArrowUpRight size={17} />
                    </div>
                    {project.setupStep ? (
                      <div className="ct-card-setup">
                        <strong>Cadastro em andamento</strong>
                        <small>
                          Parou em {SETUP_STEPS.find((item) => item.id === project.setupStep)?.label.toLowerCase()}
                        </small>
                      </div>
                    ) : (
                      <ProjectCounts stats={stats} />
                    )}
                    <div className="pc-muted">
                      <CalendarDays size={14} />
                      {project.setupStep ? (canEdit ? "Continuar cadastro" : "Ambiente ainda não aberto") : stats.next === "Sem prazo futuro" ? "Sem próxima entrega" : "Próxima entrega · " + stats.next}
                    </div>
                  </Link>
                  <footer>
                    <span className="pc-state" data-state={project.status}>
                      {PROJECT_STATUSES.find((item) => item.value === project.status)?.label}
                    </span>
                    {canEdit && (
                      <>
                        <IconButton
                          bare
                          title="Editar"
                          aria-label={"Editar " + project.name}
                          onClick={() => openEdit(project)}
                        >
                          <Pencil size={15} />
                        </IconButton>
                        {!preview && (
                          <IconButton
                            bare
                            title="Link do cliente"
                            aria-label={"Link de " + project.name}
                            onClick={() => clientLink(project)}
                          >
                            {linksByProject[project.id] ? <Copy size={15} /> : <Link2 size={15} />}
                          </IconButton>
                        )}
                        {canDelete && (
                          <IconButton
                            bare
                            title="Excluir"
                            aria-label={"Excluir " + project.name}
                            onClick={() => remove(project)}
                          >
                            <Trash2 size={15} />
                          </IconButton>
                        )}
                      </>
                    )}
                  </footer>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={<Folders />} title="Nenhum projeto encontrado" description="Confira o filtro e a busca." />
        )}
      </main>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="os-create pl-dialog ct-dialog !max-w-[640px]">
          <DialogTitle>Editar projeto</DialogTitle>
          <form onSubmit={submit}>
            <AvatarPicker name={draft.name || "Projeto"} imageUrl={draft.avatarUrl} color={draft.avatarColor} preview={preview} onChange={(next) => setDraft((current) => ({ ...current, ...next }))} />
            <div className="ct-cells">
              <Field label="Nome do projeto"><Input autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
              <Field label="Contato ou empresa"><Input value={draft.client} onChange={(e) => setDraft({ ...draft, client: e.target.value })} /></Field>
              <Field label="Cargo do contato"><Input value={draft.clientRole} placeholder="Ex.: dona da loja" onChange={(e) => setDraft({ ...draft, clientRole: e.target.value })} /></Field>
              <Field label="Cidade"><Input value={draft.clientCity} onChange={(e) => setDraft({ ...draft, clientCity: e.target.value })} /></Field>
              <Field label="Instagram"><Input value={draft.clientInstagram} placeholder="@perfil" autoCapitalize="none" onChange={(e) => setDraft({ ...draft, clientInstagram: e.target.value })} /></Field>
              <Field label="Situação"><ProjectSelect label="Situação" options={PROJECT_STATUSES} value={draft.status} change={(status) => setDraft({ ...draft, status: status as ProjectStatus })} /></Field>
            </div>
            {error ? <p role="alert">{error}</p> : null}
            <footer>
              <button type="button" className="pc-manage" onClick={() => setDialogOpen(false)}>Cancelar</button>
              <button type="submit" className="os-new" disabled={isSaving}>{isSaving ? "Salvando…" : "Salvar alterações"}</button>
            </footer>
          </form>
        </DialogContent>
      </Dialog>
      {ConfirmDialog}
      {toast ? <div className="toast">{toast}</div> : null}
    </>
  );
}
