"use client";

import { ChevronRight, ExternalLink, Plus, PlugZap, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Avatar } from "@/components/avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { ProjectSelect } from "@/components/project-choice";
import { CompletionMark } from "@/components/project-controls";
import type { People } from "@/components/settings-members";
import type { Ask } from "@/components/settings-view";
import { memberOptions } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { VzLoading } from "@/components/vz/loading";
import { Switch } from "@/components/whatsapp-parts";
import { formatDateTime } from "@/lib/dates";
import { AI_PROVIDERS, MCP_PATH, type AiAccess, type AiConnection, type AiProvider } from "@/lib/knowledge/connections";
import { jsonBody } from "@/lib/send-request";

type Data = { connections: AiConnection[]; access: AiAccess[] };
const provider = (value: AiProvider) => AI_PROVIDERS.find((item) => item.value === value)!.label;

const READS = ["Documentos liberados da base", "Guia e momento atual de cada cliente", "Planos, tarefas e aprovações do escopo da pessoa", "Contratos e financeiro (somente quando o cargo permite)"];
const NEVER = ["Senhas e acessos de clientes", "Exclusão de projetos ou planos", "Alterações no financeiro", "Nossa opinião sobre o cliente"];

const STEPS: Record<AiProvider, { steps: string[]; note: string }> = {
  claude: {
    steps: ["No Claude Code, rode o comando da página MCP; ou no Claude Web, abra Personalizar e depois Conectores.", "Escolha conector personalizado e cole o endereço.", "No tipo de acesso, escolha chave de API com o cabeçalho Authorization no formato Bearer e cole a chave.", "Adicione, conecte e peça: “prepare um conteúdo para…”."],
    note: "No Claude Code e Claude Desktop funciona direto em localhost. No Claude Web exige o sistema publicado em HTTPS.",
  },
  chatgpt: {
    steps: ["No ChatGPT, abra Plugins e clique em +.", "Escolha adicionar um servidor MCP personalizado e cole o endereço.", "Na autenticação, use a chave como Bearer.", "Confirme o aviso e crie o plugin."],
    note: "Só nos planos Business, Enterprise e Edu. A ajuda da OpenAI não diz se esse tipo de chave é aceito. Se não for, use “Ver o que a IA recebe”, copie e cole na conversa.",
  },
  gemini: {
    steps: ["No Gemini CLI, abra ~/.gemini/settings.json.", "Em mcpServers, adicione a entrada vizantu com httpUrl e o cabeçalho Authorization: Bearer <chave>.", "Reinicie o Gemini CLI e use /mcp para conferir as ferramentas carregadas."],
    note: "Funciona direto com localhost no Gemini CLI.",
  },
  outra: {
    steps: ["Procure por servidor MCP remoto nas configurações da IA.", "Cole o endereço.", "Use a chave no cabeçalho Authorization, no formato Bearer."],
    note: "Se a IA não aceitar MCP, use “Ver o que a IA recebe”, copie e cole na conversa.",
  },
};

export function AiConnections({ people, ask, preview, openBase }: { people: People; ask: Ask; preview: boolean; openBase: () => void }) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState("");
  const { confirm, ConfirmDialog } = useConfirm();
  const load = useCallback(async () => {
    const result = await ask<Data>("/api/ai-connections", "abrir as conexões");
    setError(result.error);
    if (result.data) setData(result.data);
  }, [ask]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const memberOf = (id: string) => people.members.find((member) => member.id === id);
  const projectOf = (id?: string) => people.projects.find((project) => project.id === id);
  async function patch(id: string, values: { active?: boolean; canSuggest?: boolean; canWrite?: boolean }) {
    const result = await ask(`/api/ai-connections/${id}`, "mudar a conexão", jsonBody("PATCH", values));
    if (result.error) return setError(result.error);
    await load();
  }
  async function remove(connection: AiConnection) {
    if (!(await confirm({ title: `Desligar ${connection.name}?`, message: "A chave para de funcionar na hora. Para ligar de novo, será preciso criar outra.", confirmLabel: "Desligar", danger: true }))) return;
    const result = await ask(`/api/ai-connections/${connection.id}`, "desligar a IA", { method: "DELETE" });
    if (result.error) return setError(result.error);
    setOpen("");
    await load();
  }
  function told({ action, detail, projectId }: AiAccess) {
    const client = projectOf(projectId)?.name;
    if (action === "leu") return `leu ${client ?? detail ?? "um cliente"}${client && detail ? ` (${detail})` : ""}`;
    if (action === "buscou") return `buscou “${detail}”`;
    if (action === "sugeriu") return `sugeriu um aprendizado${client ? ` de ${client}` : ""}`;
    if (action === "criou") return `criou demanda “${detail}”${client ? ` em ${client}` : ""}`;
    if (action === "editou") return `editou demanda “${detail}”${client ? ` em ${client}` : ""}`;
    if (action === "apagou") return `apagou demanda “${detail}”${client ? ` em ${client}` : ""}`;
    if (action === "comentou") return `comentou: “${detail}”`;
    if (action === "financeiro") return `consultou financeiro (${detail})`;
    if (action === "prompt") return `usou o fluxo ${detail}`;
    return detail ? `listou ${detail.toLowerCase()}` : "viu a lista de clientes";
  }
  const current = data?.connections.find((item) => item.id === open);
  return (
    <>
      {preview ? <div className="rl-alert"><span>Conexões simuladas. Uma IA de verdade só alcança o sistema depois que ele estiver publicado.</span></div> : null}
      {error ? <div className="rl-alert" role="alert"><span>{error}</span><button type="button" onClick={() => void load()}>Tentar de novo</button></div> : null}
      {!data ? (error ? null : <VzLoading label="Abrindo as conexões…" />) : data.connections.length ? (
        <>
          <header className="st-gets"><div><h2>IAs ligadas</h2><p>Cada uma enxerga só os clientes de quem usa.</p></div><button type="button" className="os-new" onClick={() => setCreating(true)}><Plus size={17} /> Ligar uma IA</button></header>
          <div className="pl-surface">
            <div className="pl-grid pl-head st-ai"><span>IA</span><span>Quem usa</span><span>Último uso</span><span>Situação</span><span /></div>
            {data.connections.map((item) => {
              const member = memberOf(item.memberId);
              const working = item.active && member?.active;
              return (
                <button type="button" className="pl-grid pl-entry st-ai" key={item.id} onClick={() => setOpen(item.id)}>
                  <span className="cm-cell"><strong>{item.name}</strong><small>Chave final {item.keyHint}</small></span>
                  <span className="pl-person"><Avatar name={member?.name ?? "?"} imageUrl={member?.avatarUrl} size={30} /><span>{member?.name ?? "Pessoa removida"}</span></span>
                  <span className="cm-cell">{item.lastUsedAt ? formatDateTime(item.lastUsedAt) : <small>Ainda não usou</small>}</span>
                  <span className="st-tags"><span className="rl-tag" data-tone={working ? "green" : undefined}>{working ? "Ligada" : item.active ? "Pessoa sem acesso" : "Pausada"}</span></span>
                  <ChevronRight size={17} />
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="rl-empty pl-surface"><PlugZap size={30} /><h2>Nenhuma IA ligada</h2><p>Ligue o Claude ou o ChatGPT e, antes de criar, eles leem a base sozinhos.</p><button type="button" className="os-new" onClick={() => setCreating(true)}><Plus size={17} /> Ligar uma IA</button></div>
      )}
      <div className="st-areas">
        <section className="pl-surface st-block">
          <header className="st-head">
            <h2>O que elas leem</h2>
            <div className="pl-actions">
              <button type="button" className="pl-text" onClick={openBase}>Ver o texto <ChevronRight size={14} /></button>
              <Link className="pl-text" href={preview ? "/design-system/os/mcp" : "/mcp"}>Central MCP <ExternalLink size={13} /></Link>
            </div>
          </header>
          <ul className="st-reach">{READS.map((item) => <li key={item}><CompletionMark done filled />{item}</li>)}</ul>
          <h3>O que nunca leem</h3>
          <ul className="st-reach">{NEVER.map((item) => <li key={item}><X size={17} aria-hidden="true" />{item}</li>)}</ul>
        </section>
        <section className="pl-surface st-block">
          <h2>Últimos acessos</h2>
          {data?.access.length ? <ol className="st-access">{data.access.slice(0, 12).map((item) => { const connection = data.connections.find((one) => one.id === item.connectionId); return <li key={item.id}><span><strong>{connection?.name ?? "IA desligada"}</strong> {told(item)}</span><small>{formatDateTime(item.createdAt)}</small></li>; })}</ol> : <p className="st-note">Cada leitura e cada sugestão de uma IA aparecem aqui.</p>}
        </section>
      </div>
      {creating ? <Connect people={people} ask={ask} preview={preview} done={load} close={() => setCreating(false)} /> : null}
      {current ? (
        <Dialog open onOpenChange={(next) => !next && setOpen("")}>
          <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[460px]">
            <DialogTitle>{current.name}</DialogTitle>
            <p>{memberOf(current.memberId)?.name ?? "Pessoa removida"}, desde {formatDateTime(current.createdAt)}</p>
            <div className="st-option"><span><strong>Ligada</strong><small>Pausada, a chave deixa de abrir a base até você ligar de novo.</small></span><Switch label="Ligada" checked={current.active} change={(active) => void patch(current.id, { active })} /></div>
            <div className="st-option"><span><strong>Pode criar, editar e apagar tarefas</strong><small>Respeita sempre o cargo e os clientes da pessoa dona da chave.</small></span><Switch label="Pode criar, editar e apagar tarefas" checked={current.canWrite !== false} change={(canWrite) => void patch(current.id, { canWrite })} /></div>
            <div className="st-option"><span><strong>Pode sugerir aprendizados</strong><small>As sugestões esperam a sua aprovação.</small></span><Switch label="Pode sugerir aprendizados" checked={current.canSuggest} change={(canSuggest) => void patch(current.id, { canSuggest })} /></div>
            <footer><button type="button" className="pc-manage" data-danger onClick={() => void remove(current)}>Desligar de vez</button><button type="button" className="os-new" onClick={() => setOpen("")}>Pronto</button></footer>
          </DialogContent>
        </Dialog>
      ) : null}
      {ConfirmDialog}
    </>
  );
}

function Connect({ people, ask, preview, done, close }: { people: People; ask: Ask; preview: boolean; done: () => Promise<void>; close: () => void }) {
  const [form, setForm] = useState<{ provider: AiProvider; memberId: string; canSuggest: boolean; canWrite: boolean }>({ provider: "claude", memberId: "", canSuggest: true, canWrite: true });
  const [created, setCreated] = useState<{ connection: AiConnection; key: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const person = people.members.find((member) => member.id === form.memberId);
  async function save() {
    if (!person) return setError("Escolha quem vai usar.");
    setBusy(true);
    const result = await ask<{ connection: AiConnection; key: string }>("/api/ai-connections", "criar a conexão", jsonBody("POST", { ...form, name: `${provider(form.provider)} de ${person.name.split(" ")[0]}` }));
    setBusy(false);
    if (!result.data) return setError(result.error);
    setCreated(result.data);
    void done();
  }
  if (created) {
    const { steps, note } = STEPS[created.connection.provider];
    const address = window.location.origin + MCP_PATH;
    return (
      <Dialog open onOpenChange={(open) => !open && close()}>
        <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[560px]">
          <DialogTitle>Ligue no {provider(created.connection.provider)}</DialogTitle>
          <p>A chave aparece só agora. Se perder, desligue esta conexão e crie outra.</p>
          <dl className="st-secret">
            <div><dt>Endereço</dt><dd>{address}</dd><CopyButton compact label="Copiar endereço" text={() => address} /></div>
            <div><dt>Chave{preview ? " de exemplo" : ""}</dt><dd>{created.key}</dd><CopyButton compact label="Copiar chave" text={() => created.key} /></div>
          </dl>
          <ol className="st-steps">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
          <p className="st-note">{note}</p>
          <footer><span /><button type="button" className="os-new" onClick={close}>Já copiei</button></footer>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[460px]">
        <DialogTitle>Ligar uma IA</DialogTitle>
        <div className="st-field">Qual IA<ProjectSelect label="Qual IA" value={form.provider} options={AI_PROVIDERS} change={(value) => setForm({ ...form, provider: value as AiProvider })} /></div>
        <div className="st-field">Quem vai usar
          <ProjectSelect label="Escolher pessoa" value={form.memberId} options={memberOptions(people.members.filter((member) => member.active)).map(({ id, ...option }) => ({ ...option, value: id }))} change={(memberId) => { setForm({ ...form, memberId }); setError(""); }} />
          <small>A IA enxerga os mesmos clientes que essa pessoa. Se ela perder o acesso, a IA para junto.</small>
        </div>
        <div className="st-option"><span><strong>Pode criar, editar e apagar tarefas</strong><small>Respeita o cargo e os clientes dessa pessoa.</small></span><Switch label="Pode criar, editar e apagar tarefas" checked={form.canWrite} change={(canWrite) => setForm({ ...form, canWrite })} /></div>
        <div className="st-option"><span><strong>Pode sugerir aprendizados</strong><small>As sugestões esperam a sua aprovação.</small></span><Switch label="Pode sugerir aprendizados" checked={form.canSuggest} change={(canSuggest) => setForm({ ...form, canSuggest })} /></div>
        {error ? <p role="alert">{error}</p> : null}
        <footer><button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button><button type="button" className="os-new" onClick={() => void save()} disabled={busy}>{busy ? "Criando…" : "Criar chave"}</button></footer>
      </DialogContent>
    </Dialog>
  );
}
