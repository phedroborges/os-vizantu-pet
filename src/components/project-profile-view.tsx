"use client";

import { InlineNotes } from "./project-controls";
import { CredentialConfirm, demoPasswords, demoAccounts } from "./credential-confirm";
import { ProjectTimelinePanel } from "@/components/project-timeline-panel";
import {
  ArrowLeft,
  BookOpen,
  FileCheck2,
  Users,
  ListChecks,
  MessageCircle,
  Copy,
  Check,
  Globe,
  Infinity as InfinityIcon,
  Camera,
  LockKeyhole,
  Pencil,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { todayIso } from "@/lib/dates";
import { defaultPreferences, type MemberPreferences } from "@/lib/preferences";
import type { ProjectSection } from "@/lib/project-overview";
import type { OpeningHours } from "@/lib/service/analysis";
import type { ServiceState } from "@/lib/service/tintim";
import type { TrafficMonth } from "@/lib/results/traffic";
import type { ResultsView } from "@/lib/results/month";
import { projectStats } from "@/lib/project-overview";
import { ProjectSelect } from "./project-choice";
import type { StatusColor } from "@/lib/types";
import type { TimelineItem } from "@/lib/timeline/model";
import type { ProjectResult } from "@/lib/results/types";
import { ClientPlans, ProjectReading, type PlanTask } from "./project-reading";
import dynamic from "next/dynamic";
import { VzLoading } from "./vz/loading";
import Link from "next/link";
import { useRef, useState, useEffect } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { networkError, responseError } from "@/lib/request-error";
import type { ProjectTab } from "@/lib/permissions";
import {
  CREDENTIAL_KINDS,
  type Contract,
  type Plan,
  type Project,
  type ProjectCredential,
  type ProjectProfile,
  type Survey,
} from "@/lib/types";
import type { ClientSatisfactionScore, Member, ProjectSource, Tag as TaskTag, Task } from "@/lib/types";
import { Avatar } from "@/components/avatar";
import { ManagementTitle, ManagementEmpty, TeamDirectory } from "./project-management";
import { ClientDataField } from "@/components/client-data-field";
import type { ClientField } from "@/lib/client-fields";
import type { SendRequest } from "@/lib/send-request";

function loadingPanel() {
  return <VzLoading label="Abrindo seção…" />;
}
const ProjectCommunicationPanel = dynamic(
  () => import("@/components/project-communication-panel").then((m) => m.ProjectCommunicationPanel),
  { loading: loadingPanel },
);
const ProjectOnboardPanel = dynamic(
  () => import("@/components/project-onboard-panel").then((m) => m.ProjectOnboardPanel),
  { loading: loadingPanel },
);
const ProjectResultsView = dynamic(
  () => import("@/components/project-results-view").then((m) => m.ProjectResultsView),
  { loading: loadingPanel },
);
const ProjectFiles = dynamic(() => import("@/components/project-files").then((m) => m.ProjectFiles), { loading: loadingPanel });
const ProjectSurveyResults = dynamic(
  () => import("@/components/project-survey-results").then((m) => m.ProjectSurveyResults),
  { loading: loadingPanel },
);
const ProjectDocuments = dynamic(() => import("@/components/project-documents").then((m) => m.ProjectDocuments), {
  loading: loadingPanel,
});
const ClientAccessPanel = dynamic(() => import("@/components/client-access-panel").then((m) => m.ClientAccessPanel));
const ClientGuideView = dynamic(() => import("@/components/client-guide-view").then((m) => m.ClientGuideView), {
  loading: loadingPanel,
});
const ProjectIdentityForm = dynamic(
  () => import("@/components/project-identity-form").then((m) => m.ProjectIdentityForm),
  { loading: loadingPanel },
);
const TarefasView = dynamic(() => import("./tarefas-view").then((m) => m.TarefasView), {
  loading: () => <VzLoading label="Abrindo tarefas…" />,
});

const AUTOSAVE_MS = 700;

const labels: Record<ProjectSection, string> = {
  gestao: "Guia e cadastro",
  informacoes: "Visão geral",
  linha_do_tempo: "Linha do tempo",
  onboard: "Onboarding",
  calendario: "Tarefas",
  planos: "Planos",
  arquivos: "Arquivos",
  resultados: "Resultados",
  atendimento: "Atendimento",
  pesquisas: "Pesquisas",
  documentos: "Contratos",
  acessos: "Acessos",
  equipe: "Equipe",
  comunicacao: "Comunicação",
};

const CAMPOS: ClientField[] = ["razaoSocial", "documento", "endereco", "representanteNome", "representanteCpf", "cidade", "segmento", "site", "responsavelNome", "responsavelTelefone", "responsavelEmail"];

export function ProjectProfileView({
  project,
  initialProfile,
  initialCredentials,
  canManageCredentials,
  canViewCredentials,
  secretsConfigured,
  initialTasks,
  satisfactionScores,
  canEditProfile,
  isOwner = false,
  canEditTasks,
  abas,
  initialTeam,
  formatTags,
  channelTags,
  categoryTags,
  members,
  initialPlans,
  initialSurveys,
  initialContracts,
  initialSources,
  aiEnabled,
  tab = "informacoes",
  preview = false,
  onPreviewProject,
  colors = [],
  preferences,
  currentUserId = "",
  owner = false,
  approvalDays,
  stats,
  planTasks = initialTasks,
  timeline,
  previewResults,
  resultsView,
  service,
  traffic,
  trafficProblem,
  resultsNotice,
  previewServiceHours,
  onPreviewTasks,
  request,
  previewFiles,
}: {
  project: Project;
  initialProfile: ProjectProfile | null;
  initialCredentials: ProjectCredential[];
  canManageCredentials: boolean;
  canViewCredentials: boolean;
  secretsConfigured: boolean;
  initialTasks: Task[];
  satisfactionScores: ClientSatisfactionScore[];
  canEditProfile: boolean;
  isOwner?: boolean;
  canEditTasks: boolean;
  abas: ProjectTab[];
  initialTeam: string[];
  formatTags: TaskTag[];
  channelTags: TaskTag[];
  categoryTags: TaskTag[];
  members: Member[];
  initialPlans: Plan[];
  initialSurveys: Survey[];
  initialContracts: Contract[];
  initialSources: ProjectSource[];
  aiEnabled: boolean;
  tab?: ProjectSection;
  preview?: boolean;
  onPreviewProject?: (project: Project) => void;
  colors?: StatusColor[];
  preferences?: MemberPreferences;
  currentUserId?: string;
  owner?: boolean;
  approvalDays?: number;
  stats?: ReturnType<typeof projectStats>;
  planTasks?: PlanTask[];
  timeline?: { itens: TimelineItem[]; hoje: string };
  previewResults?: ProjectResult[];
  /** O mês e o caminho abertos em Resultados. */
  resultsView?: ResultsView;
  /** Números do atendimento. Ausente quando o cliente não tem conta no Tintim. */
  service?: ServiceState;
  /** Os anúncios do mês. Ausente quando o projeto não tem conta de anúncios escolhida. */
  traffic?: TrafficMonth;
  trafficProblem?: string;
  resultsNotice?: string;
  previewServiceHours?: (hours: OpeningHours) => void;
  onPreviewTasks?: (tasks: Task[]) => void;
  /** Na prévia, quem responde no lugar do servidor. */
  request?: SendRequest;
  previewFiles?: { request: SendRequest; fileUrl: (id: string) => string };
}) {
  const [profile, setProfile] = useState<Partial<ProjectProfile>>(initialProfile ?? {});
  useEffect(() => {
    if (preview) sessionStorage.setItem("demo-profile-" + project.id, JSON.stringify(profile));
  }, [project.id, preview, profile]);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [credentials, setCredentials] = useState(() =>
    preview ? (demoAccounts.get(project.id) ?? initialCredentials) : initialCredentials,
  );
  useEffect(() => {
    if (preview) demoAccounts.set(project.id, credentials);
  }, [credentials, preview, project.id]);
  const [error, setError] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [changing, setChanging] = useState("");
  const [equipe, setEquipe] = useState<string[]>(initialTeam);
  const [equipeState, setEquipeState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  // Marcar e desmarcar salva na hora: uma lista de gente com botão "salvar" no
  // fim é o tipo de tela em que se esquece de clicar e a permissão fica errada.
  async function salvarEquipe(memberIds: string[]) {
    const previous = equipe;
    setError("");
    setEquipe(memberIds);
    if (preview) {
      sessionStorage.setItem("demo-team-" + project.id, JSON.stringify(memberIds));
      setEquipeState("saved");
      return;
    }
    setEquipeState("saving");
    try {
      const response = await fetch(`/api/projects/${project.id}/team`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberIds }),
      });
      if (!response.ok) throw new Error(await responseError(response, "salvar a equipe"));
      setEquipeState("saved");
    } catch {
      setEquipe(previous);
      setError(networkError("salvar a equipe"));
      setEquipeState("error");
    }
  }
  const debounceRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const { confirm, ConfirmDialog } = useConfirm();
  const base = preview ? "/design-system/os/projetos" : "/projetos";
  const destinations = [
    ["gestao", BookOpen],
    ["documentos", FileCheck2],
    ["acessos", KeyRound],
    ["equipe", Users],
    ["comunicacao", MessageCircle],
    ["pesquisas", ListChecks],
  ] as const;
  const adminTabs = destinations
    .filter(([t]) => t === "gestao" || abas.includes(t))
    .map(([t]) => t) as ProjectSection[];
  const management = adminTabs.includes(tab);
  function link(t: ProjectSection, label = labels[t], active = tab === t) {
    const Icon = destinations.find(([key]) => key === t)?.[1];
    return (
      <Link
        key={t}
        scroll={false}
        prefetch={false}
        href={base + "/" + project.id + (t === "informacoes" ? "" : "?aba=" + t)}
        aria-current={active ? "page" : undefined}
      >
        {Icon && label !== "Gestão" && <Icon size={16} />}
        {label}
      </Link>
    );
  }
  const nps = satisfactionScores.length
    ? Math.round(
        ((satisfactionScores.filter((item) => item.score >= 9).length -
          satisfactionScores.filter((item) => item.score <= 6).length) /
          satisfactionScores.length) *
          100,
      )
    : null;

  async function persist(next: Partial<ProjectProfile>) {
    if (preview) {
      setSaveState("saved");
      return;
    }
    setSaveState("saving");
    try {
      const response = await fetch(`/api/projects/${project.id}/profile`, {
        keepalive: true,
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!response.ok) {
        setSaveState("error");
        return setError(await responseError(response, "salvar o perfil"));
      }
      setError("");
      setSaveState("saved");
    } catch {
      setSaveState("error");
      setError(networkError("salvar o perfil"));
    }
  }

  function setCampo(key: keyof ProjectProfile, value: string) {
    setProfile((atual) => ({ ...atual, [key]: value }));
    if (!canEditProfile) return;
    clearTimeout(debounceRef.current.get(key));
    debounceRef.current.set(
      key,
      setTimeout(() => persist({ [key]: value }), AUTOSAVE_MS),
    );
  }

  async function removerCredencial(credential: ProjectCredential) {
    const kindLabel = CREDENTIAL_KINDS.find((item) => item.value === credential.kind)?.label || credential.kind;
    if (
      !(await confirm({
        title: "Excluir acesso",
        message: `Excluir o acesso de ${kindLabel}? A senha guardada some junto.`,
        confirmLabel: "Excluir",
        danger: true,
      }))
    )
      return;
    if (preview) {
      demoPasswords.delete(credential.id);
      setCredentials((list) => list.filter((c) => c.id !== credential.id));
      return;
    }
    const response = await fetch(`/api/credentials/${credential.id}`, { method: "DELETE" });
    if (!response.ok) return setError(await responseError(response, "excluir a credencial"));
    setCredentials((atual) => atual.filter((item) => item.id !== credential.id));
  }

  return (
    <>
      <main className="admin-page dashboard os-dashboard pc-page">
        <Link className="pc-back" prefetch={false} href={base}>
          <ArrowLeft size={15} /> Projetos
        </Link>
        <header className="os-title pc-title">
          <div className="pc-profile">
            <Avatar name={project.name} imageUrl={project.avatarUrl} size={59} />
            <div>
              <h1>{project.name}</h1>
              <div className="pc-muted">
                <span className="pc-state" data-state={project.status}>
                  {project.status === "ativo" ? "Ativo" : project.status === "pausado" ? "Pausado" : "Concluído"}
                </span>
                {[project.clientCity || profile.cidade, project.clientInstagram].filter(Boolean).join(" · ")}
              </div>
            </div>
          </div>
        </header>
        {project.setupStep && canEditProfile && (
          <div className="ct-resume">
            <span>O cadastro deste projeto ainda não terminou.</span>
            <Link href={base + "/novo?projeto=" + project.id}>Continuar cadastro</Link>
          </div>
        )}
        <nav className="os-tabs pc-nav" aria-label="Projeto">
          {abas
            .filter((t) => ["informacoes", "onboard", "calendario", "planos", "arquivos", "resultados"].includes(t))
            .map((t) => link(t))}
          {link("gestao", "Gestão", management)}
        </nav>
        {error && (
          <p className="form-message" role="alert">
            {error}
          </p>
        )}
        {management && (
          <nav className="mg-nav" aria-label="Gestão">
            {adminTabs.map((t) => link(t))}
          </nav>
        )}
        {tab === "informacoes" && (
          <ProjectTimelinePanel
            projectId={project.id}
            projectName={project.name}
            canEdit={canEditProfile}
            canDelete={canEditProfile}
            initial={timeline}
            preview={preview}
            overview={(data) => (
              <ProjectReading
                items={data.itens}
                today={data.hoje || todayIso()}
                project={project}
                profile={profile}
                stats={stats ?? projectStats(initialTasks)}
                team={members.filter((m) => equipe.includes(m.id))}
                approvalDays={approvalDays}
              />
            )}
          />
        )}
        {tab === "gestao" ? (
          <>
            <ClientGuideView
              projectId={project.id}
              initialProfile={profile}
              initialSources={initialSources}
              canEdit={canEditProfile}
              aiEnabled={aiEnabled}
              preview={preview}
              onProfileChange={(patch) => setProfile((current) => ({ ...current, ...patch }))}
              identificacao={
                canEditProfile && (!preview || onPreviewProject) ? (
                  <ProjectIdentityForm project={project} onPreviewProject={onPreviewProject} />
                ) : null
              }
              acesso={owner || preview ? <ClientAccessPanel projectId={project.id} projectName={project.name} request={request} /> : null}
              cadastro={
                <div className="project-fields-grid">
                  {CAMPOS.map((campo) => (
                    <ClientDataField
                      key={campo}
                      field={campo}
                      disabled={!canEditProfile}
                      value={profile[campo] || ""}
                      change={(value) => setCampo(campo, value)}
                    />
                  ))}
                  <span className="mg-save-data" aria-live="polite">
                    {saveState === "saving"
                      ? "Salvando…"
                      : saveState === "saved"
                        ? preview
                          ? "Salvo nesta aba"
                          : "Salvo"
                        : saveState === "error"
                          ? "Erro ao salvar"
                          : ""}
                  </span>
                </div>
              }
            />
          </>
        ) : null}
        {tab === "onboard" && (
          <ProjectOnboardPanel
            preview={preview}
            projectId={project.id}
            projectName={project.name}
            canEdit={canEditProfile}
          />
        )}
        {tab === "calendario" && (
          <TarefasView
            fixedProject={project}
            preview={preview}
            onPreviewTasks={onPreviewTasks}
            initialTasks={initialTasks}
            initialProjects={[project]}
            initialMembers={members}
            initialChannelTags={channelTags}
            categoryTags={categoryTags}
            initialFormatTags={formatTags}
            initialStatusColors={colors}
            initialPreferences={{
              ...defaultPreferences(),
              ...preferences,
              taskFilters: defaultPreferences().taskFilters,
            }}
            canEdit={canEditTasks}
            canDelete={canEditProfile}
            canEditStatusColors={owner}
            currentUserId={currentUserId}
          />
        )}
        {tab === "planos" && (
          <ClientPlans
            plans={initialPlans}
            tasks={planTasks}
            projectId={project.id}
            canEdit={canEditProfile}
            preview={preview}
          />
        )}
        {tab === "pesquisas" && (
          <ProjectSurveyResults surveys={initialSurveys} nps={nps} count={satisfactionScores.length} />
        )}
        {tab === "documentos" && (
          <ProjectDocuments
            contracts={initialContracts}
            project={project}
            canEdit={owner || preview}
            base={preview ? "/design-system/os" : ""}
            request={request}
          />
        )}
        {tab === "equipe" && <TeamDirectory members={members} ids={equipe} save={salvarEquipe} state={equipeState} />}
        {tab === "arquivos" ? <ProjectFiles project={project} canLink={isOwner} base={preview ? "/design-system/os" : ""} {...previewFiles} /> : null}
        {tab === "resultados" && resultsView ? (
          <ProjectResultsView
            view={resultsView}
            today={timeline?.hoje ?? todayIso()}
            service={service}
            traffic={traffic}
            trafficProblem={trafficProblem}
            notice={resultsNotice}
            canSeeService={abas.includes("atendimento")}
            previewResults={previewResults}
            previewHours={previewServiceHours}
            canShare={canEditProfile}
            canSendReading={isOwner && !preview}
            projectId={project.id}
            projectName={project.name}
          />
        ) : null}
        {tab === "comunicacao" ? (
          <ProjectCommunicationPanel
            preview={preview}
            projectId={project.id}
            projectName={project.name}
            canEdit={canEditProfile}
          />
        ) : null}
        {tab === "acessos" && (
          <section className="mg-paper mg-vault">
            <ManagementTitle
              title="Acessos do cliente"
              description={
                preview
                  ? "Use apenas dados fictícios. Os acessos de teste são apagados ao recarregar."
                  : "Consulte as contas e ferramentas usadas pela equipe."
              }
            >
              {canManageCredentials && !isAdding && (
                <button className="os-new" onClick={() => setIsAdding(true)}>
                  <Plus size={16} />
                  Adicionar acesso
                </button>
              )}
            </ManagementTitle>
            {!canViewCredentials ? (
              <ManagementEmpty
                icon={ShieldAlert}
                title="Acesso restrito"
                detail="Seu perfil não tem permissão para consultar este cofre."
              />
            ) : (
              <>
                {!secretsConfigured && canManageCredentials && (
                  <p className="mg-hint mg-vault-info">
                    O cofre está indisponível. A gravação de senhas está desativada.
                  </p>
                )}
                {isAdding ? (
                  <CredentialForm
                    preview={preview}
                    projectId={project.id}
                    secretsConfigured={secretsConfigured}
                    onCancel={() => {
                      setError("");
                      setIsAdding(false);
                    }}
                    onSaved={(credential) => {
                      setError("");
                      setCredentials((atual) => [...atual, credential]);
                      setIsAdding(false);
                    }}
                  />
                ) : null}

                {credentials.length ? (
                  <ul className="mg-accounts">
                    {credentials.map((credential) => canManageCredentials && changing === credential.id ? (
                      <li key={credential.id}>
                        <CredentialForm
                          preview={preview}
                          projectId={project.id}
                          credential={credential}
                          secretsConfigured={secretsConfigured}
                          onCancel={() => setChanging("")}
                          onSaved={(saved) => {
                            setCredentials((atual) => atual.map((item) => (item.id === saved.id ? saved : item)));
                            setChanging("");
                          }}
                        />
                      </li>
                    ) : (
                      <CredentialRow
                        preview={preview}
                        key={credential.id}
                        credential={credential}
                        canManage={canManageCredentials}
                        onChange={() => setChanging(credential.id)}
                        onRemove={() => removerCredencial(credential)}
                        onError={setError}
                      />
                    ))}
                  </ul>
                ) : !isAdding ? (
                  <ManagementEmpty
                    icon={KeyRound}
                    title="Nenhuma conta vinculada"
                    detail={
                      canManageCredentials
                        ? "Clique em Adicionar acesso para registrar uma conta deste cliente."
                        : "As contas cadastradas pela equipe vão aparecer aqui."
                    }
                  />
                ) : null}
                <footer className="mg-hint">
                  <LockKeyhole size={17} />
                  Confirme seu login a cada consulta. A senha volta a ficar oculta após 30 segundos ou ao sair da
                  janela.
                </footer>
              </>
            )}
          </section>
        )}
      </main>
      {ConfirmDialog}
    </>
  );
}

// A senha nunca vem junto com a lista. Ela é buscada no momento em que alguém
// pede, e some da tela quando a linha é fechada.
function CredentialRow({
  preview,
  credential,
  canManage,
  onChange,
  onRemove,
  onError,
}: {
  preview: boolean;
  credential: ProjectCredential;
  canManage: boolean;
  onChange: () => void;
  onRemove: () => void;
  onError: (message: string) => void;
}) {
  const [copied, copy] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [confirming, ask] = useState(false);
  useEffect(() => {
    if (secret === null) return;
    const hide = () => setSecret(null);
    const timer = setTimeout(hide, 30000);
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [secret]);
  const ServiceIcon = {
    site: Globe,
    meta: InfinityIcon,
    instagram: Camera,
    api: KeyRound,
    outro: LockKeyhole,
    google: null,
  }[credential.kind];
  const kindLabel = CREDENTIAL_KINDS.find((item) => item.value === credential.kind)?.label || credential.kind;

  return (
    <li>
      <div className="mg-account">
        <span className="mg-service" data-kind={credential.kind}>
          {ServiceIcon ? <ServiceIcon size={22} aria-hidden /> : kindLabel.slice(0, 1)}
        </span>
        <div>
          <strong>{credential.label && credential.label !== kindLabel ? credential.label : kindLabel}</strong>
          <small>{credential.username || kindLabel}</small>
        </div>
        <div className="mg-account-buttons">
          {credential.username && (
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(credential.username!);
                  copy(true);
                  setTimeout(() => copy(false), 1800);
                } catch {
                  onError("Não foi possível copiar o usuário.");
                }
              }}
              title="Copiar usuário"
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
            </button>
          )}
          {credential.hasSecret && (
            <button
              aria-pressed={secret !== null}
              onClick={() => (secret === null ? ask(true) : setSecret(null))}
              title={secret === null ? "Mostrar senha" : "Ocultar senha"}
            >
              {secret === null ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
          )}
          {canManage && (
            <>
              <button onClick={onChange} title="Editar acesso">
                <Pencil size={16} />
              </button>
              <button onClick={onRemove} title="Excluir acesso">
                <Trash2 size={16} />
              </button>
            </>
          )}
        </div>
      </div>
      {confirming && (
        <CredentialConfirm
          credential={credential}
          preview={preview}
          onClose={() => ask(false)}
          onReveal={(value) => {
            ask(false);
            setSecret(value);
          }}
        />
      )}
      {secret !== null && <code className="mg-secret">{secret || "Sem senha guardada"}</code>}
      {credential.url && /^https?:\/\//i.test(credential.url) && (
        <a href={credential.url} target="_blank" rel="noreferrer">
          {credential.url}
        </a>
      )}
      {credential.notes && <p>{credential.notes}</p>}
    </li>
  );
}

function CredentialForm({
  preview,
  projectId,
  credential,
  secretsConfigured,
  onCancel,
  onSaved,
}: {
  preview: boolean;
  projectId: string;
  /** O acesso que está sendo mudado. Sem ele, é um novo. */
  credential?: ProjectCredential;
  secretsConfigured: boolean;
  onCancel: () => void;
  onSaved: (credential: ProjectCredential) => void;
}) {
  const [form, setForm] = useState({
    label: credential?.label ?? "",
    kind: (credential?.kind ?? "instagram") as string,
    username: credential?.username ?? "",
    secret: "",
    url: credential?.url ?? "",
    notes: credential?.notes ?? "",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [problem, onError] = useState("");

  async function salvar(event: React.FormEvent) {
    event.preventDefault();
    onError("");
    if (!credential?.hasSecret && ![form.username, form.secret, form.url, form.notes].some((value) => value.trim()))
      return onError("Informe pelo menos usuário, senha, link ou observação.");
    if (preview) {
      const id = credential?.id ?? crypto.randomUUID();
      const now = new Date().toISOString();
      const service = CREDENTIAL_KINDS.find((c) => c.value === form.kind)!;
      if (form.secret) demoPasswords.set(id, form.secret);
      onSaved({
        id,
        projectId,
        kind: service.value,
        label: form.label.trim() || service.label,
        username: form.username,
        notes: form.notes,
        url: form.url,
        hasSecret: !!form.secret || !!credential?.hasSecret,
        createdAt: credential?.createdAt ?? now,
        updatedAt: now,
      });
      return;
    }
    setIsSaving(true);
    try {
      const response = await fetch(credential ? `/api/credentials/${credential.id}` : `/api/projects/${projectId}/credentials`, {
        method: credential ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        // Sem nome, vale o do serviço, igual ao cadastro.
        body: JSON.stringify({ ...form, label: form.label.trim() || CREDENTIAL_KINDS.find((c) => c.value === form.kind)?.label }),
      });
      if (!response.ok) return onError(await responseError(response, "salvar o acesso"));
      onSaved((await response.json()).credential);
    } catch {
      onError(networkError("salvar o acesso"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form className="credencial-form" onSubmit={salvar}>
      <div className="contrato-campos">
        <label className="contrato-campo">
          <span>Tipo</span>
          <ProjectSelect
            label="Serviço"
            options={CREDENTIAL_KINDS}
            value={form.kind}
            change={(kind) => setForm({ ...form, kind })}
          />
        </label>
        <label className="contrato-campo">
          <span>Nome do acesso</span>
          <input
            placeholder={
              form.kind === "outro" ? "Ex. TikTok" : CREDENTIAL_KINDS.find((c) => c.value === form.kind)?.label
            }
            maxLength={80}
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
          />
        </label>
        <label className="contrato-campo">
          <span>Usuário</span>
          <input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
        </label>
        <label className="contrato-campo">
          <span>Senha</span>
          <input
            type="password"
            autoComplete="new-password"
            value={form.secret}
            disabled={!secretsConfigured}
            onChange={(e) => setForm({ ...form, secret: e.target.value })}
            placeholder={!secretsConfigured ? "Chave de criptografia não configurada" : credential?.hasSecret ? "Em branco, continua a mesma" : ""}
          />
        </label>
        <label className="contrato-campo" style={{ gridColumn: "1 / -1" }}>
          <span>Link</span>
          <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://" />
        </label>
        <label className="mg-field" style={{ gridColumn: "1/-1" }}>
          <strong>Observações</strong>
          <InlineNotes
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Anote quem é o titular e onde chega o código de verificação…"
          />
        </label>
      </div>
      {problem ? <p role="alert" className="pc-danger">{problem}</p> : null}
      <div className="credencial-form-acoes">
        <button type="button" className="pc-manage" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="os-new" disabled={isSaving}>
          {isSaving ? "Salvando…" : credential ? "Salvar" : "Guardar acesso"}
        </button>
      </div>
    </form>
  );
}
