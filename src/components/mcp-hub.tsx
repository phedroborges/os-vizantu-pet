"use client";

import {
  Check,
  ChevronRight,
  Lock,
  Play,
  PlugZap,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Avatar } from "@/components/avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { ProjectSelect } from "@/components/project-choice";
import { CompletionMark } from "@/components/project-controls";
import type { People } from "@/components/settings-members";
import { memberOptions } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { VzLoading } from "@/components/vz/loading";
import { Switch } from "@/components/whatsapp-parts";
import type { CurrentUser } from "@/lib/current-user";
import { formatDateTime } from "@/lib/dates";
import { AI_PROVIDERS, MCP_PATH, type AiAccess, type AiConnection, type AiProvider } from "@/lib/knowledge/connections";
import { CONTENT_FIELD_RULES, EASY_LANGUAGE_RULE, PLAIN_TEXT_RULE, TITLE_RULE } from "@/lib/content-fields";
import { MCP_PROMPTS, MCP_TOOLS, toolsForRole, type McpPromptSpec, type McpToolSpec } from "@/lib/knowledge/mcp";
import { podePlanejar } from "@/lib/permissions";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import { USER_ROLES, type UserRole } from "@/lib/types";
import { useCurrentTab } from "@/lib/use-current-tab";

type Tab = "conexoes" | "ferramentas" | "testar" | "acessos";
type ConnectionsData = { connections: AiConnection[]; access: AiAccess[] };
type ClientSetupTab = "claude_code" | "claude_desktop" | "claude_web" | "chatgpt" | "gemini";

const TABS: { id: Tab; label: string }[] = [
  { id: "conexoes", label: "Conexões" },
  { id: "ferramentas", label: "Ferramentas e permissões" },
  { id: "testar", label: "Testar MCP" },
  { id: "acessos", label: "Acessos recentes" },
];

const GROUP_LABELS: Record<McpToolSpec["group"], { title: string; hint: string }> = {
  conhecimento: { title: "Base de conhecimento e clientes", hint: "Diretrizes da Vizantu, guia do cliente, linha do tempo e equipe." },
  operacao: { title: "Operação: planos e tarefas", hint: "Planos mensais, pacotes, prazos, comentários e aprovações." },
  escrita: { title: "Ações em demandas e aprendizados", hint: "Criação (com nomenclatura automática), edição, comentários e exclusão simples." },
};

const NEVER_EXPOSED = [
  "Senhas e acessos de clientes (credenciais de redes/ferramentas)",
  "Contratos e valores dos clientes",
  "Financeiro da agência e o extrato de cada pessoa",
  "Exclusão de projetos inteiros ou planos mensais",
  "Nossa opinião interna sobre o cliente",
];

const ROLE_LABEL = new Map(USER_ROLES.map((item) => [item.value, item.label]));
const providerLabel = (value: AiProvider) => AI_PROVIDERS.find((item) => item.value === value)?.label ?? value;

function roleSummary(role: UserRole): string {
  if (role === "dono") return "Todos os clientes, base, planos e tarefas. Pode criar, editar e apagar tarefas e pacotes.";
  if (role === "gestor") return "Todos os clientes, base, planos e tarefas. Pode criar, editar e apagar tarefas e pacotes.";
  if (role === "social_media") return "Apenas os clientes da equipe dele, base, planos e tarefas. Pode criar, editar e apagar tarefas e pacotes nos seus clientes.";
  if (role === "diretor_criativo") return "Apenas os clientes e tarefas dele. Não apaga tarefas.";
  return "Todos os clientes, base, planos e tarefas. Pode criar, comentar e apagar só demandas criadas por ele.";
}

function describeAccess(item: AiAccess, projectName?: string): string {
  const client = projectName ? ` em ${projectName}` : "";
  switch (item.action) {
    case "leu": return `leu ${item.detail || projectName || "dados"}${item.detail && projectName ? ` (${projectName})` : ""}`;
    case "buscou": return `buscou “${item.detail}” na base`;
    case "sugeriu": return `sugeriu um aprendizado${client}`;
    case "criou": return `criou a demanda “${item.detail}”${client}`;
    case "editou": return `editou a demanda “${item.detail}”${client}`;
    case "apagou": return `apagou a demanda “${item.detail}”${client}`;
    case "comentou": return `comentou em uma tarefa: “${item.detail}”`;
    case "financeiro": return `consultou financeiro (${item.detail})`;
    case "prompt": return `abriu o fluxo ${item.detail}`;
    default: return item.detail ? `listou ${item.detail.toLowerCase()}` : "viu a lista de clientes";
  }
}

function buildSnippets(endpoint: string, key: string) {
  const claudeCode = `claude mcp add --transport http vizantu ${endpoint} --header "Authorization: Bearer ${key}"`;
  const claudeDesktop = JSON.stringify(
    {
      mcpServers: {
        vizantu: {
          command: "npx",
          args: ["-y", "mcp-remote", endpoint, "--header", `Authorization:Bearer ${key}`],
        },
      },
    },
    null,
    2,
  );
  const geminiCli = JSON.stringify(
    {
      mcpServers: {
        vizantu: {
          httpUrl: endpoint,
          headers: { Authorization: `Bearer ${key}` },
        },
      },
    },
    null,
    2,
  );
  return { claudeCode, claudeDesktop, geminiCli };
}

const noopSubscribe = () => () => {};

export function McpHub({
  user,
  people,
  request = sendRequest,
  preview = false,
}: {
  user: CurrentUser;
  people: People;
  request?: SendRequest;
  preview?: boolean;
}) {
  const [tab, setTab] = useState<Tab>("conexoes");
  const [data, setData] = useState<ConnectionsData>();
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState("");
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "http://localhost:31111");
  const bar = useCurrentTab(tab);
  const { confirm, ConfirmDialog } = useConfirm();

  const endpoint = `${origin}${MCP_PATH}`;

  const ask = useCallback(
    async <T,>(url: string, action: string, init?: RequestInit): Promise<{ data?: T; error: string }> => {
      try {
        const response = await request(url, { cache: "no-store", ...init });
        if (!response.ok) return { error: await responseError(response, action) };
        return { data: (await response.json()) as T, error: "" };
      } catch {
        return { error: networkError(action) };
      }
    },
    [request],
  );

  const load = useCallback(async () => {
    const result = await ask<ConnectionsData>("/api/ai-connections", "abrir as conexões MCP");
    setError(result.error);
    if (result.data) setData(result.data);
  }, [ask]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const memberOf = (id: string) => people.members.find((item) => item.id === id);
  const projectOf = (id?: string) => people.projects.find((item) => item.id === id);
  const current = data?.connections.find((item) => item.id === editingId);
  const activeCount = (data?.connections ?? []).filter((item) => item.active && memberOf(item.memberId)?.active).length;

  async function patch(id: string, values: { active?: boolean; canSuggest?: boolean; canWrite?: boolean }) {
    const result = await ask(`/api/ai-connections/${id}`, "atualizar a conexão", jsonBody("PATCH", values));
    if (result.error) return setError(result.error);
    await load();
  }

  async function remove(connection: AiConnection) {
    if (
      !(await confirm({
        title: `Desligar ${connection.name}?`,
        message: "A chave para de funcionar imediatamente no Claude, ChatGPT ou Gemini. Para reconectar, crie uma chave nova.",
        confirmLabel: "Desligar",
        danger: true,
      }))
    ) {
      return;
    }
    const result = await ask(`/api/ai-connections/${connection.id}`, "desligar a conexão", { method: "DELETE" });
    if (result.error) return setError(result.error);
    setEditingId("");
    await load();
  }

  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page st-page mcp-page">
      <header className="os-title mcp-header">
        <div>
          <h1>MCP</h1>
          <p className="st-note">
            Conecte sua assinatura do Claude, ChatGPT ou Gemini direto ao Vizantu OS. Cada chave herda em tempo real o cargo e os clientes de quem usa.
          </p>
        </div>
        <div className="pl-actions">
          <Link className="pc-manage" href={preview ? "/design-system/os/configuracoes?aba=conhecimento" : "/configuracoes?aba=conhecimento"}>
            Base de conhecimento
          </Link>
          <button type="button" className="os-new" onClick={() => setCreating(true)}>
            <Plus size={17} /> Nova conexão
          </button>
        </div>
      </header>

      {preview ? (
        <div className="rl-alert">
          <span>Modo prévia local com dados simulados. Para conectar o Claude Code / Desktop ao seu banco real, abra o sistema em desenvolvimento (`pnpm dev`) ou publicado.</span>
        </div>
      ) : null}

      <section className="pl-surface st-block mcp-hero">
        <div className="mcp-hero-main">
          <div className="mcp-hero-status">
            <span className="rl-tag" data-tone="green">Servidor MCP ativo</span>
            <span className="rl-tag">{MCP_TOOLS.length} ferramentas</span>
            <span className="rl-tag">{MCP_PROMPTS.length} fluxos prontos</span>
            <span className="rl-tag">{activeCount} {activeCount === 1 ? "conexão ativa" : "conexões ativas"}</span>
          </div>
          <div className="mcp-endpoint">
            <code>POST {endpoint}</code>
            <CopyButton compact label="Copiar endereço" text={() => endpoint} />
          </div>
          <p className="st-note">
            Autenticação via cabeçalho <code>Authorization: Bearer vz_...</code> · Compatível com Claude Code, Claude Desktop, Claude Web, ChatGPT e Gemini CLI.
          </p>
        </div>
      </section>

      <nav className="os-tabs" aria-label="MCP" ref={bar}>
        {TABS.map((item) => (
          <button type="button" key={item.id} aria-current={tab === item.id ? "page" : undefined} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </nav>

      {error ? (
        <div className="rl-alert" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void load()}>Tentar de novo</button>
        </div>
      ) : null}

      {tab === "conexoes" ? (
        <section className="mcp-section">
          {!data ? (
            error ? null : <VzLoading label="Carregando conexões MCP…" />
          ) : data.connections.length ? (
            <div className="pl-surface">
              <div className="pl-grid pl-head mcp-conn-grid">
                <span>Conexão</span>
                <span>Quem usa e cargo</span>
                <span>Permissões</span>
                <span>Último uso</span>
                <span>Situação</span>
                <span />
              </div>
              {data.connections.map((item) => {
                const member = memberOf(item.memberId);
                const working = item.active && Boolean(member?.active);
                const role = member?.role;
                return (
                  <button type="button" className="pl-grid pl-entry mcp-conn-grid" key={item.id} onClick={() => setEditingId(item.id)}>
                    <span className="cm-cell">
                      <strong>{item.name}</strong>
                      <small>{providerLabel(item.provider)} · chave final {item.keyHint}</small>
                    </span>
                    <span className="pl-person">
                      <Avatar name={member?.name ?? "?"} imageUrl={member?.avatarUrl} size={30} />
                      <span className="cm-cell">
                        <strong>{member?.name ?? "Pessoa removida"}</strong>
                        <small>{role ? ROLE_LABEL.get(role) ?? role : "Sem acesso"}</small>
                      </span>
                    </span>
                    <span className="st-tags">
                      <span className="rl-tag">{item.canWrite !== false ? "Lê + edita" : "Só leitura"}</span>
                      {item.canSuggest ? <span className="rl-tag">Sugere</span> : null}
                    </span>
                    <span className="cm-cell">{item.lastUsedAt ? formatDateTime(item.lastUsedAt) : <small>Ainda não usou</small>}</span>
                    <span className="st-tags">
                      <span className="rl-tag" data-tone={working ? "green" : undefined}>
                        {working ? "Ligada" : item.active ? "Pessoa sem acesso" : "Pausada"}
                      </span>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rl-empty pl-surface">
              <PlugZap size={30} />
              <h2>Nenhuma conexão MCP criada</h2>
              <p>Crie a sua primeira chave para conectar o Claude Code, Claude Desktop, ChatGPT ou Gemini direto ao Vizantu OS.</p>
              <button type="button" className="os-new" onClick={() => setCreating(true)}>
                <Plus size={17} /> Nova conexão
              </button>
            </div>
          )}

          <div className="st-areas mcp-info-grid">
            <section className="pl-surface st-block">
              <header className="st-head">
                <h2><ShieldCheck size={18} style={{ display: "inline", verticalAlign: "-3px", marginRight: 7 }} />Permissões por cargo</h2>
              </header>
              <ul className="st-reach">
                <li><CompletionMark done filled /><span><strong>Dono:</strong> todos os clientes, base, planos e tarefas. Cria, edita e apaga tarefas e pacotes.</span></li>
                <li><CompletionMark done filled /><span><strong>Gestor:</strong> todos os clientes, base, planos e tarefas. Cria, edita e apaga tarefas e pacotes.</span></li>
                <li><CompletionMark done filled /><span><strong>Social media:</strong> apenas os clientes dele, base, planos e tarefas.</span></li>
                <li><CompletionMark done filled /><span><strong>Diretor criativo:</strong> apenas tarefas dos clientes dele. Não apaga tarefas.</span></li>
              </ul>
            </section>

            <section className="pl-surface st-block">
              <header className="st-head">
                <h2><Lock size={18} style={{ display: "inline", verticalAlign: "-3px", marginRight: 7 }} />Bloqueado para todos os cargos</h2>
              </header>
              <ul className="st-reach">
                {NEVER_EXPOSED.map((item) => (
                  <li key={item}><X size={17} aria-hidden="true" /><span>{item}</span></li>
                ))}
              </ul>
            </section>
          </div>
        </section>
      ) : null}

      {tab === "ferramentas" ? <ToolsCatalog /> : null}

      {tab === "testar" ? <McpTester user={user} people={people} ask={ask} /> : null}

      {tab === "acessos" ? (
        <section className="pl-surface st-block">
          <header className="st-head">
            <div>
              <h2>Histórico de acessos das IAs</h2>
              <p>Cada leitura, busca, criação, edição ou exclusão feita via MCP aparece registrada aqui.</p>
            </div>
            <button type="button" className="pc-manage" onClick={() => void load()}>
              <RefreshCw size={15} /> Atualizar
            </button>
          </header>
          {data?.access.length ? (
            <ol className="st-access">
              {data.access.map((item) => {
                const connection = data.connections.find((one) => one.id === item.connectionId);
                return (
                  <li key={item.id}>
                    <span>
                      <strong>{connection?.name ?? "IA desligada"}</strong> {describeAccess(item, projectOf(item.projectId)?.name)}
                    </span>
                    <small>{formatDateTime(item.createdAt)}</small>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="st-note">Ainda não houve nenhum acesso via MCP. Crie uma chave ou use a aba “Testar MCP”.</p>
          )}
        </section>
      ) : null}

      {creating ? (
        <CreateConnectionDialog
          people={people}
          endpoint={endpoint}
          preview={preview}
          ask={ask}
          done={load}
          close={() => setCreating(false)}
        />
      ) : null}

      {current ? (
        <Dialog open onOpenChange={(next) => !next && setEditingId("")}>
          <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[490px]">
            <DialogTitle>{current.name}</DialogTitle>
            <p>
              {memberOf(current.memberId)?.name ?? "Pessoa removida"}
              {memberOf(current.memberId) ? ` (${ROLE_LABEL.get(memberOf(current.memberId)!.role)})` : ""} · desde {formatDateTime(current.createdAt)}
            </p>
            {memberOf(current.memberId) ? (
              <p className="mcp-role-box">{roleSummary(memberOf(current.memberId)!.role)}</p>
            ) : null}
            <div className="st-option">
              <span><strong>Ligada</strong><small>Pausada, a chave para de responder até você ligar de novo.</small></span>
              <Switch label="Ligada" checked={current.active} change={(active) => void patch(current.id, { active })} />
            </div>
            <div className="st-option">
              <span><strong>Pode criar, editar e apagar tarefas e pacotes</strong><small>Segue sempre as regras de nomenclatura e o cargo dessa pessoa.</small></span>
              <Switch label="Pode criar, editar e apagar tarefas e pacotes" checked={current.canWrite !== false} change={(canWrite) => void patch(current.id, { canWrite })} />
            </div>
            <div className="st-option">
              <span><strong>Pode sugerir aprendizados</strong><small>As sugestões ficam pendentes esperando sua aprovação.</small></span>
              <Switch label="Pode sugerir aprendizados" checked={current.canSuggest} change={(canSuggest) => void patch(current.id, { canSuggest })} />
            </div>
            <footer>
              <button type="button" className="pc-manage" data-danger onClick={() => void remove(current)}>Desligar de vez</button>
              <button type="button" className="os-new" onClick={() => setEditingId("")}>Pronto</button>
            </footer>
          </DialogContent>
        </Dialog>
      ) : null}

      {ConfirmDialog}
    </main>
  );
}

function ToolsCatalog() {
  const [role, setRole] = useState<UserRole>("dono");
  const allowedTools = useMemo(() => new Set(toolsForRole(role).map((item) => item.name)), [role]);
  const allowedPrompts = useMemo(
    () => MCP_PROMPTS.filter((prompt) => prompt.roles === "all" || prompt.roles.includes(role)),
    [role],
  );
  const groups: McpToolSpec["group"][] = ["conhecimento", "operacao", "escrita"];

  return (
    <div className="mcp-catalog">
      <section className="pl-surface st-block">
        <header className="st-head">
          <div>
            <h2>Simular permissões por cargo</h2>
            <p>{roleSummary(role)}</p>
          </div>
        </header>
        <div className="mcp-role-pills" role="group" aria-label="Filtrar por cargo">
          {USER_ROLES.map((item) => (
            <button
              key={item.value}
              type="button"
              className="mcp-pill"
              aria-pressed={role === item.value}
              onClick={() => setRole(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <div className="mcp-groups">
        {groups.map((group) => {
          const items = MCP_TOOLS.filter((tool) => tool.group === group);
          const meta = GROUP_LABELS[group];
          return (
            <section className="pl-surface st-block" key={group}>
              <header className="st-head">
                <div>
                  <h2><Wrench size={17} style={{ display: "inline", verticalAlign: "-3px", marginRight: 7 }} />{meta.title}</h2>
                  <p>{meta.hint}</p>
                </div>
              </header>
              <ul className="mcp-tool-list">
                {items.map((tool) => {
                  const enabled = allowedTools.has(tool.name);
                  return (
                    <li key={tool.name} data-disabled={!enabled || undefined}>
                      <div>
                        <div className="mcp-tool-title">
                          <strong>{tool.title}</strong>
                          <code>{tool.name}</code>
                        </div>
                        <p>{tool.description}</p>
                      </div>
                      <span className="rl-tag" data-tone={enabled ? "green" : undefined}>
                        {enabled ? (tool.annotations.readOnlyHint ? "Leitura" : tool.annotations.destructiveHint ? "Exclusão" : "Escrita") : "Bloqueada"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <section className="pl-surface st-block">
        <header className="st-head">
          <div>
            <h2>O que vai em cada campo do conteúdo</h2>
            <p>{TITLE_RULE} {PLAIN_TEXT_RULE} {EASY_LANGUAGE_RULE} O que chega fora da regra é recusado antes de gravar.</p>
          </div>
        </header>
        <ul className="mcp-tool-list">
          {CONTENT_FIELD_RULES.map((item) => (
            <li key={item.field}><div><div className="mcp-tool-title"><strong>{item.field}</strong></div><p>{item.rule}</p></div></li>
          ))}
        </ul>
      </section>

      <section className="pl-surface st-block">
        <header className="st-head">
          <div>
            <h2><Sparkles size={17} style={{ display: "inline", verticalAlign: "-3px", marginRight: 7 }} />Fluxos prontos (MCP Prompts)</h2>
            <p>Atalhos que o servidor entrega direto para o Claude/ChatGPT já com as diretrizes oficiais da Vizantu.</p>
          </div>
        </header>
        <ul className="mcp-tool-list">
          {MCP_PROMPTS.map((prompt) => {
            const enabled = allowedPrompts.some((item) => item.name === prompt.name);
            return (
              <li key={prompt.name} data-disabled={!enabled || undefined}>
                <div>
                  <div className="mcp-tool-title">
                    <strong>{prompt.title}</strong>
                    <code>/{prompt.name}</code>
                  </div>
                  <p>{prompt.description}</p>
                </div>
                <span className="rl-tag" data-tone={enabled ? "green" : undefined}>{enabled ? "Disponível" : "Só Dono"}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

type TestResponse = {
  status: number;
  durationMs: number;
  member: { id: string; name: string; role: UserRole };
  body: {
    result?: {
      content?: { text?: string }[];
      isError?: boolean;
      messages?: { content?: { text?: string } }[];
      tools?: { name: string; title?: string }[];
      instructions?: string;
    };
    error?: { message?: string };
  };
};

function McpTester({
  user,
  people,
  ask,
}: {
  user: CurrentUser;
  people: People;
  ask: <T>(url: string, action: string, init?: RequestInit) => Promise<{ data?: T; error: string }>;
}) {
  const activeMembers = useMemo(() => people.members.filter((item) => item.active), [people.members]);
  const [memberId, setMemberId] = useState(activeMembers.find((item) => item.id === user.id)?.id ?? activeMembers[0]?.id ?? "");
  const [mode, setMode] = useState<"tool" | "prompt" | "discover">("tool");
  const [allowWrite, setAllowWrite] = useState(false);
  const selectedMember = activeMembers.find((item) => item.id === memberId) ?? activeMembers[0];
  const memberRole: UserRole = selectedMember?.role ?? "dono";

  const availableTools = useMemo(() => toolsForRole(memberRole, { canWrite: allowWrite, canSuggest: true }), [memberRole, allowWrite]);
  const availablePrompts = useMemo(
    () => MCP_PROMPTS.filter((item) => item.roles === "all" || item.roles.includes(memberRole)),
    [memberRole],
  );

  const [toolName, setToolName] = useState<string>("quem_sou");
  const [promptName, setPromptName] = useState<string>("criar_conteudo");
  const [args, setArgs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TestResponse>();

  const activeTool = availableTools.find((item) => item.name === toolName) ?? availableTools[0];
  const activePrompt = availablePrompts.find((item) => item.name === promptName) ?? availablePrompts[0];

  const toolFields = useMemo(() => {
    const schema = activeTool?.inputSchema as { properties?: Record<string, { type?: string; description?: string; enum?: string[] }>; required?: string[] } | undefined;
    const props = schema?.properties ?? {};
    const required = new Set(schema?.required ?? []);
    return Object.entries(props).map(([key, def]) => ({
      key,
      type: def.type ?? "string",
      description: def.description ?? "",
      enumValues: def.enum,
      required: required.has(key),
    }));
  }, [activeTool]);

  const promptFields: McpPromptSpec["arguments"] = activePrompt?.arguments ?? [];

  async function run() {
    if (!selectedMember) return;
    setBusy(true);
    setError("");
    let method = "initialize";
    let params: Record<string, unknown> = { protocolVersion: "2025-11-25" };

    if (mode === "tool" && activeTool) {
      method = "tools/call";
      const parsed: Record<string, unknown> = {};
      for (const field of toolFields) {
        const raw = (args[field.key] ?? "").trim();
        if (!raw) continue;
        if (field.type === "boolean") parsed[field.key] = raw === "true";
        else if (field.type === "integer") parsed[field.key] = Number(raw);
        else parsed[field.key] = raw;
      }
      params = { name: activeTool.name, arguments: parsed };
    } else if (mode === "prompt" && activePrompt) {
      method = "prompts/get";
      const parsed: Record<string, string> = {};
      for (const field of promptFields) {
        const raw = (args[field.name] ?? "").trim();
        if (raw) parsed[field.name] = raw;
      }
      params = { name: activePrompt.name, arguments: parsed };
    }

    const res = await ask<TestResponse>(
      "/api/mcp/test",
      "executar o teste do MCP",
      jsonBody("POST", { memberId: selectedMember.id, method, params, canWrite: allowWrite, canSuggest: true }),
    );
    setBusy(false);
    if (res.error) return setError(res.error);
    setResult(res.data);
  }

  const outputText = useMemo(() => {
    if (!result?.body) return "";
    if (result.body.error?.message) return `Erro MCP: ${result.body.error.message}`;
    const r = result.body.result;
    if (!r) return JSON.stringify(result.body, null, 2);
    if (r.content?.[0]?.text !== undefined) return r.content.map((item) => item.text).join("\n\n");
    if (r.messages?.[0]?.content?.text !== undefined) return r.messages.map((item) => item.content?.text).join("\n\n");
    if (r.instructions) return r.instructions;
    return JSON.stringify(r, null, 2);
  }, [result]);

  return (
    <div className="st-areas mcp-tester">
      <section className="pl-surface st-block">
        <header className="st-head">
          <div>
            <h2><Terminal size={17} style={{ display: "inline", verticalAlign: "-3px", marginRight: 7 }} />Simulador ao vivo</h2>
            <p>Teste exatamente o que o Claude/ChatGPT recebe para cada pessoa e cargo — sem precisar sair daqui.</p>
          </div>
        </header>

        <div className="mcp-tester-form">
          <div className="st-field">
            Simular como
            <ProjectSelect
              label="Escolher pessoa"
              value={memberId}
              options={memberOptions(activeMembers).map(({ id, ...option }) => ({ ...option, value: id }))}
              change={(next) => {
                setMemberId(next);
                setArgs({});
                setResult(undefined);
              }}
            />
            <small>{ROLE_LABEL.get(memberRole)} · {availableTools.length} ferramentas liberadas {allowWrite ? "(com escrita)" : "(somente leitura)"}</small>
          </div>

          <div className="st-option">
            <span>
              <strong>Liberar escrita neste teste</strong>
              <small>Ligue se quiser testar criar, editar, comentar ou apagar uma tarefa real.</small>
            </span>
            <Switch label="Liberar escrita neste teste" checked={allowWrite} change={setAllowWrite} />
          </div>

          <div className="mcp-role-pills" role="group" aria-label="Tipo de teste">
            <button type="button" className="mcp-pill" aria-pressed={mode === "tool"} onClick={() => { setMode("tool"); setArgs({}); }}>Ferramenta</button>
            <button type="button" className="mcp-pill" aria-pressed={mode === "prompt"} onClick={() => { setMode("prompt"); setArgs({}); }}>Fluxo (Prompt)</button>
            <button type="button" className="mcp-pill" aria-pressed={mode === "discover"} onClick={() => setMode("discover")}>Instruções do servidor</button>
          </div>

          {mode === "tool" ? (
            <>
              <div className="st-field">
                Ferramenta
                <ProjectSelect
                  label="Escolher ferramenta"
                  value={activeTool?.name ?? ""}
                  options={availableTools.map((item) => ({ value: item.name, label: `${item.title} (${item.name})` }))}
                  change={(next) => { setToolName(next); setArgs({}); }}
                />
                {activeTool ? <small>{activeTool.description}</small> : null}
              </div>
              {toolFields.map((field) => (
                <label className="st-field" key={field.key}>
                  <span>{field.key}{field.required ? " *" : ""}</span>
                  {field.type === "boolean" ? (
                    <select className="vz-input" value={args[field.key] ?? ""} onChange={(e) => setArgs({ ...args, [field.key]: e.target.value })}>
                      <option value="">(padrão)</option>
                      <option value="true">Sim (true)</option>
                      <option value="false">Não (false)</option>
                    </select>
                  ) : field.enumValues ? (
                    <select className="vz-input" value={args[field.key] ?? ""} onChange={(e) => setArgs({ ...args, [field.key]: e.target.value })}>
                      <option value="">(qualquer)</option>
                      {field.enumValues.map((val) => <option key={val} value={val}>{val}</option>)}
                    </select>
                  ) : (
                    <input
                      className="vz-input"
                      placeholder={field.description}
                      value={args[field.key] ?? ""}
                      onChange={(e) => setArgs({ ...args, [field.key]: e.target.value })}
                    />
                  )}
                </label>
              ))}
            </>
          ) : null}

          {mode === "prompt" ? (
            <>
              <div className="st-field">
                Fluxo pronto
                <ProjectSelect
                  label="Escolher fluxo"
                  value={activePrompt?.name ?? ""}
                  options={availablePrompts.map((item) => ({ value: item.name, label: `${item.title} (/${item.name})` }))}
                  change={(next) => { setPromptName(next); setArgs({}); }}
                />
                {activePrompt ? <small>{activePrompt.description}</small> : null}
              </div>
              {promptFields.map((field) => (
                <label className="st-field" key={field.name}>
                  <span>{field.name}{field.required ? " *" : ""}</span>
                  <input
                    className="vz-input"
                    placeholder={field.description}
                    value={args[field.name] ?? ""}
                    onChange={(e) => setArgs({ ...args, [field.name]: e.target.value })}
                  />
                </label>
              ))}
            </>
          ) : null}

          {error ? <p className="st-problem" role="alert">{error}</p> : null}

          <button type="button" className="os-new" disabled={busy || !selectedMember} onClick={() => void run()}>
            <Play size={16} /> {busy ? "Executando…" : "Executar teste"}
          </button>
        </div>
      </section>

      <section className="pl-surface st-block">
        <header className="st-head">
          <div>
            <h2>Resposta do servidor MCP</h2>
            <p>
              {result
                ? `${result.member.name} (${ROLE_LABEL.get(result.member.role)}) · ${result.durationMs} ms`
                : "Execute uma ferramenta ao lado para ver o retorno exato que a IA recebe."}
            </p>
          </div>
          {outputText ? <CopyButton compact label="Copiar saída" text={() => outputText} /> : null}
        </header>
        {result ? (
          <div className="mcp-output" data-error={result.body.result?.isError || Boolean(result.body.error) || undefined}>
            <div className="mcp-output-meta">
              <span className="rl-tag" data-tone={result.body.result?.isError || result.body.error ? undefined : "green"}>
                {result.body.result?.isError || result.body.error ? "Recusado / Aviso" : "Sucesso"}
              </span>
              <small>HTTP {result.status} · {result.durationMs} ms</small>
            </div>
            <pre>{outputText}</pre>
          </div>
        ) : (
          <div className="mcp-empty-output">
            <p className="st-note">Dica: teste <code>quem_sou</code> como <strong>Dono</strong> e depois troque para um <strong>Social media</strong> ou <strong>Diretor criativo</strong> para conferir o que cada cargo alcança.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function CreateConnectionDialog({
  people,
  endpoint,
  preview,
  ask,
  done,
  close,
}: {
  people: People;
  endpoint: string;
  preview: boolean;
  ask: <T>(url: string, action: string, init?: RequestInit) => Promise<{ data?: T; error: string }>;
  done: () => Promise<void>;
  close: () => void;
}) {
  const activeMembers = people.members.filter((item) => item.active);
  const [form, setForm] = useState<{ provider: AiProvider; memberId: string; canWrite: boolean; canSuggest: boolean }>({
    provider: "claude",
    memberId: activeMembers[0]?.id ?? "",
    canWrite: true,
    canSuggest: true,
  });
  const [created, setCreated] = useState<{ connection: AiConnection; key: string }>();
  const [setupTab, setSetupTab] = useState<ClientSetupTab>("claude_code");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const person = activeMembers.find((item) => item.id === form.memberId);

  async function save() {
    if (!person) return setError("Escolha quem vai usar.");
    setBusy(true);
    const result = await ask<{ connection: AiConnection; key: string }>(
      "/api/ai-connections",
      "criar a conexão MCP",
      jsonBody("POST", {
        ...form,
        name: `${providerLabel(form.provider)} de ${person.name.split(" ")[0]}`,
      }),
    );
    setBusy(false);
    if (!result.data) return setError(result.error);
    setCreated(result.data);
    setSetupTab(form.provider === "chatgpt" ? "chatgpt" : form.provider === "gemini" ? "gemini" : "claude_code");
    void done();
  }

  if (created) {
    const snippets = buildSnippets(endpoint, created.key);
    return (
      <Dialog open onOpenChange={(open) => !open && close()}>
        <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[640px]">
          <DialogTitle>Chave criada — conecte agora</DialogTitle>
          <p>A chave aparece só esta vez. Copie o comando pronto para o app que você vai usar agora:</p>

          <dl className="st-secret">
            <div>
              <dt>Endereço do servidor MCP</dt>
              <dd>{endpoint}</dd>
              <CopyButton compact label="Copiar endereço" text={() => endpoint} />
            </div>
            <div>
              <dt>Chave{preview ? " de exemplo" : ""} (Bearer)</dt>
              <dd>{created.key}</dd>
              <CopyButton compact label="Copiar chave" text={() => created.key} />
            </div>
          </dl>

          <div className="mcp-role-pills" role="group" aria-label="Como conectar">
            <button type="button" className="mcp-pill" aria-pressed={setupTab === "claude_code"} onClick={() => setSetupTab("claude_code")}>Claude Code</button>
            <button type="button" className="mcp-pill" aria-pressed={setupTab === "claude_desktop"} onClick={() => setSetupTab("claude_desktop")}>Claude Desktop</button>
            <button type="button" className="mcp-pill" aria-pressed={setupTab === "claude_web"} onClick={() => setSetupTab("claude_web")}>Claude Web</button>
            <button type="button" className="mcp-pill" aria-pressed={setupTab === "chatgpt"} onClick={() => setSetupTab("chatgpt")}>ChatGPT</button>
            <button type="button" className="mcp-pill" aria-pressed={setupTab === "gemini"} onClick={() => setSetupTab("gemini")}>Gemini CLI</button>
          </div>

          {setupTab === "claude_code" ? (
            <div className="mcp-snippet">
              <div className="mcp-snippet-head">
                <strong>Rode este comando no Terminal (funciona direto em localhost):</strong>
                <CopyButton compact label="Copiar comando" text={() => snippets.claudeCode} />
              </div>
              <pre>{snippets.claudeCode}</pre>
              <p className="st-note">Depois abra o <code>claude</code> e digite <code>/mcp</code> para confirmar que <code>vizantu</code> apareceu conectado.</p>
            </div>
          ) : null}

          {setupTab === "claude_desktop" ? (
            <div className="mcp-snippet">
              <div className="mcp-snippet-head">
                <strong>Cole em ~/Library/Application Support/Claude/claude_desktop_config.json:</strong>
                <CopyButton compact label="Copiar JSON" text={() => snippets.claudeDesktop} />
              </div>
              <pre>{snippets.claudeDesktop}</pre>
              <p className="st-note">Reinicie o Claude Desktop. Ele se conecta direto no seu localhost com o cabeçalho Bearer.</p>
            </div>
          ) : null}

          {setupTab === "claude_web" ? (
            <ol className="st-steps">
              <li>No Claude Web (claude.ai), abra <strong>Configurações → Conectores</strong> (ou Personalizar → Conectores).</li>
              <li>Clique em <strong>Adicionar conector personalizado</strong> e cole o endereço HTTPS público do sistema.</li>
              <li>Na autenticação, use <strong>Bearer token</strong> com a chave acima e clique em Conectar.</li>
            </ol>
          ) : null}

          {setupTab === "chatgpt" ? (
            <ol className="st-steps">
              <li>No ChatGPT, abra <strong>Configurações → Apps / Conectores → Adicionar servidor MCP personalizado</strong>.</li>
              <li>Cole o endereço HTTPS público do sistema e informe a chave acima como Bearer.</li>
              <li>Confirme e teste pedindo: “chame quem_sou no Vizantu OS”.</li>
            </ol>
          ) : null}

          {setupTab === "gemini" ? (
            <div className="mcp-snippet">
              <div className="mcp-snippet-head">
                <strong>Adicione em ~/.gemini/settings.json:</strong>
                <CopyButton compact label="Copiar JSON" text={() => snippets.geminiCli} />
              </div>
              <pre>{snippets.geminiCli}</pre>
              <p className="st-note">Abra o Gemini CLI e digite <code>/mcp</code> para conferir as ferramentas do Vizantu OS.</p>
            </div>
          ) : null}

          <footer>
            <span />
            <button type="button" className="os-new" onClick={close}><Check size={16} /> Já copiei</button>
          </footer>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[490px]">
        <DialogTitle>Nova conexão MCP</DialogTitle>
        <div className="st-field">
          Qual IA vai conectar
          <ProjectSelect
            label="Qual IA"
            value={form.provider}
            options={AI_PROVIDERS}
            change={(value) => setForm({ ...form, provider: value as AiProvider })}
          />
        </div>
        <div className="st-field">
          Quem vai usar
          <ProjectSelect
            label="Escolher pessoa"
            value={form.memberId}
            options={memberOptions(activeMembers).map(({ id, ...option }) => ({ ...option, value: id }))}
            change={(memberId) => { setForm({ ...form, memberId }); setError(""); }}
          />
          {person ? <p className="mcp-role-box">{roleSummary(person.role)}</p> : null}
        </div>
        <div className="st-option">
          <span>
            <strong>Pode criar, editar e apagar tarefas e pacotes</strong>
            <small>
              {person && !podePlanejar(person.role) && person.role !== "agente"
                ? "Cria, edita e comenta demandas. Exclusão de tarefa fica bloqueada para este cargo."
                : "Cria (com código automático), edita, comenta e apaga tarefas e pacotes. Nunca apaga projetos."}
            </small>
          </span>
          <Switch label="Pode criar, editar e apagar tarefas e pacotes" checked={form.canWrite} change={(canWrite) => setForm({ ...form, canWrite })} />
        </div>
        <div className="st-option">
          <span>
            <strong>Pode sugerir aprendizados</strong>
            <small>As sugestões esperam a sua aprovação na Base de conhecimento.</small>
          </span>
          <Switch label="Pode sugerir aprendizados" checked={form.canSuggest} change={(canSuggest) => setForm({ ...form, canSuggest })} />
        </div>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
          <button type="button" className="os-new" onClick={() => void save()} disabled={busy}>{busy ? "Criando…" : "Criar chave"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
