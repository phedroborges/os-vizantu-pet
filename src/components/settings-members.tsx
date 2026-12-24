"use client";

import { ChevronRight, Plus, Search, UserPlus, X } from "lucide-react";
import { useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { AvatarPicker } from "@/components/avatar-picker";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { ProjectSelect } from "@/components/project-choice";
import { CompletionMark } from "@/components/project-controls";
import type { Ask } from "@/components/settings-view";
import { foldText } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/whatsapp-parts";
import { projetosDoMembro, veTodosOsProjetos } from "@/lib/permissions";
import { jsonBody } from "@/lib/send-request";
import { TASK_LIST_KINDS, USER_ROLES, type Member, type Project, type TaskListKind, type UserRole } from "@/lib/types";

export type People = { members: Member[]; projects: Project[]; projectAccess: Record<string, string[]>; listAccess: Record<string, TaskListKind[]> };
type Change = (update: (current: People | undefined) => People | undefined) => void;

const roleOf = (role: string) => USER_ROLES.find((item) => item.value === role);
const ROLE_OPTIONS = USER_ROLES.map((role) => ({ value: role.value, label: role.label, hint: role.description }));
const byName = (a: Member, b: Member) => a.name.localeCompare(b.name, "pt-BR");

/** Sem letras que se confundem, para poder ditar. */
function temporaryPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(12)), (n, i) => (i && i % 4 === 0 ? "-" : "") + letters[n % letters.length]).join("");
}

function clientsText(member: Member, people: People): string {
  if (veTodosOsProjetos(member.role)) return "Todos os clientes";
  const teams = Object.entries(people.projectAccess).flatMap(([memberId, ids]) => ids.map((projectId) => ({ projectId, memberId })));
  const count = projetosDoMembro(member.id, teams, people.projects.map((project) => project.id)).length;
  return count === people.projects.length ? "Todos os clientes" : count ? `${count} de ${people.projects.length} clientes` : "Nenhum cliente";
}

export function SettingsMembers({ people, change, userId, ask, preview }: { people: People; change: Change; userId: string; ask: Ask; preview: boolean }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("");
  const [creating, setCreating] = useState(false);
  const member = people.members.find((item) => item.id === open);
  const shown = people.members.filter((item) => foldText(`${item.name} ${item.email} ${roleOf(item.role)?.label ?? ""}`).includes(foldText(query)))
    .sort((a, b) => Number(b.active) - Number(a.active) || byName(a, b));
  return (
    <>
      <div className="pl-line pl-filters">
        <label className="pl-search sv-search">
          <Search size={16} />
          <input type="search" placeholder="Buscar pessoa" aria-label="Buscar pessoa" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query ? <button type="button" aria-label="Limpar busca" onClick={() => setQuery("")}><X size={14} /></button> : null}
        </label>
        <button type="button" className="os-new" onClick={() => setCreating(true)}><Plus size={17} /> Novo membro</button>
      </div>
      {shown.length ? (
        <div className="pl-surface">
          <div className="pl-grid pl-head st-members"><span>Pessoa</span><span>Cargo</span><span>Vê</span><span>Situação</span><span /></div>
          {shown.map((item) => (
            <button type="button" className="pl-grid pl-entry st-members" key={item.id} onClick={() => setOpen(item.id)}>
              <span className="pl-person"><Avatar name={item.name} imageUrl={item.avatarUrl} size={40} /><span><strong>{item.name}</strong><small>{item.email}</small></span></span>
              <span className="cm-cell">{roleOf(item.role) ? roleOf(item.role)!.label : <span className="rl-tag" data-tone="amber">Cargo antigo</span>}</span>
              <span className="cm-cell">{clientsText(item, people)}</span>
              <span className="st-tags"><span className="rl-tag" data-tone={item.active ? "green" : undefined}>{item.active ? "Ativo" : "Sem acesso"}</span>{item.aiEnabled ? <span className="rl-tag" data-tone="violet">IA liberada</span> : null}</span>
              <ChevronRight size={17} />
            </button>
          ))}
        </div>
      ) : <div className="rl-empty pl-surface"><h2>Ninguém com esse nome</h2><p>Confira a busca ou cadastre um novo membro.</p></div>}
      {member ? <MemberDialog key={member.id} member={member} people={people} change={change} self={member.id === userId} ask={ask} preview={preview} close={() => setOpen("")} /> : null}
      {creating ? <NewMember change={change} ask={ask} close={() => setCreating(false)} openMember={(id) => { setCreating(false); setOpen(id); }} /> : null}
    </>
  );
}

function MemberDialog({ member, people, change, self, ask, preview, close }: { member: Member; people: People; change: Change; self: boolean; ask: Ask; preview: boolean; close: () => void }) {
  const [error, setError] = useState("");
  const { confirm, ConfirmDialog } = useConfirm();
  // Cliques seguidos viram gravações em fila: a última lista é a que fica.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const everything = veTodosOsProjetos(member.role);
  const projectIds = people.projectAccess[member.id] ?? [];
  const lists = people.listAccess[member.id] ?? [];
  const teamed = new Set(Object.values(people.projectAccess).flat());

  async function patch(values: Partial<Pick<Member, "role" | "aiEnabled" | "active" | "avatarUrl">>) {
    setError("");
    const { data, error: problem } = await ask<{ member: Member }>(`/api/members/${member.id}`, "atualizar a pessoa", jsonBody("PATCH", values));
    if (!data) return setError(problem);
    change((current) => current && { ...current, members: current.members.map((item) => (item.id === member.id ? data.member : item)) });
  }
  function grant(kind: "projectAccess" | "listAccess", next: string[]) {
    const before = people[kind][member.id] ?? [];
    const set = (value: string[]) => change((current) => current && { ...current, [kind]: { ...current[kind], [member.id]: value } });
    set(next);
    setError("");
    queue.current = queue.current.then(async () => {
      const { error: problem } = await ask(`/api/members/${member.id}/${kind === "projectAccess" ? "projects" : "lists"}`, "mudar o acesso", jsonBody("PUT", kind === "projectAccess" ? { projectIds: next } : { listKinds: next }));
      if (problem) { set(before); setError(problem); }
    });
  }
  const toggled = <T extends string>(ids: T[], id: T) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]);
  async function changeRole(role: UserRole) {
    if (role === "dono" && !(await confirm({ title: `Tornar ${member.name} dono?`, message: "Dono vê tudo: financeiro, contratos, senhas de clientes e esta tela de membros.", confirmLabel: "Tornar dono" }))) return;
    await patch({ role });
  }
  async function toggleActive() {
    if (member.active && !(await confirm({ title: `Tirar o acesso de ${member.name}?`, message: "A pessoa não entra mais no sistema e as IAs ligadas em nome dela param. O que ela já fez continua no histórico, e dá para devolver o acesso depois.", confirmLabel: "Tirar o acesso", danger: true }))) return;
    await patch({ active: !member.active });
  }

  return (
    <Dialog open onOpenChange={(next) => !next && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[560px]">
        <DialogTitle>{member.name}</DialogTitle>
        <p>{member.email}{member.active ? "" : ". Está sem acesso ao sistema."}</p>
        <AvatarPicker name={member.name} imageUrl={member.avatarUrl} preview={preview} onChange={({ avatarUrl }) => void patch({ avatarUrl: avatarUrl ?? null })} />
        <div className="st-field">Cargo
          <ProjectSelect label={roleOf(member.role) ? "Cargo" : "Cargo antigo, escolha um"} value={member.role} options={ROLE_OPTIONS} change={(role) => void changeRole(role as UserRole)} disabled={self} />
          <small>{self ? "Você não pode mudar o próprio cargo de dono." : roleOf(member.role)?.description ?? "O cargo gravado não existe mais. Até você escolher outro, a pessoa só vê o básico."}</small>
        </div>
        <div className="st-option"><span><strong>Usar a IA do sistema</strong><small>Montar o guia do cliente e ajustar contratos com ajuda da IA.</small></span><Switch label={`IA para ${member.name}`} checked={member.aiEnabled} change={(aiEnabled) => void patch({ aiEnabled })} /></div>
        {everything ? <p className="st-note">{roleOf(member.role)?.label} vê todos os clientes e todas as listas.</p> : (
          <>
            <fieldset className="st-checks">
              <legend>Clientes da pessoa</legend>
              <small>Cliente sem ninguém na equipe aparece para todo mundo.</small>
              <div>{people.projects.map((project) => (
                <button type="button" key={project.id} role="checkbox" aria-checked={projectIds.includes(project.id)} onClick={() => grant("projectAccess", toggled(projectIds, project.id))}>
                  <CompletionMark done={projectIds.includes(project.id)} filled /><Avatar name={project.name} imageUrl={project.avatarUrl} color={project.avatarColor} size={26} /><span>{project.name}{teamed.has(project.id) ? null : <small>Sem equipe</small>}</span>
                </button>
              ))}</div>
            </fieldset>
            <fieldset className="st-checks">
              <legend>Listas de tarefas</legend>
              <small>Sem nenhuma marcada, a pessoa vê as duas.</small>
              <div>{TASK_LIST_KINDS.map((kind) => (
                <button type="button" key={kind.value} role="checkbox" aria-checked={lists.includes(kind.value)} onClick={() => grant("listAccess", toggled(lists, kind.value))}><CompletionMark done={lists.includes(kind.value)} filled /><span>{kind.label}</span></button>
              ))}</div>
            </fieldset>
          </>
        )}
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          {self ? <span /> : <button type="button" className="pc-manage" data-danger={member.active ? true : undefined} onClick={() => void toggleActive()}>{member.active ? "Tirar o acesso" : "Devolver o acesso"}</button>}
          <button type="button" className="os-new" onClick={close}>Pronto</button>
        </footer>
        {ConfirmDialog}
      </DialogContent>
    </Dialog>
  );
}

function NewMember({ change, ask, close, openMember }: { change: Change; ask: Ask; close: () => void; openMember: (id: string) => void }) {
  const [form, setForm] = useState({ name: "", email: "", role: "" });
  const [password] = useState(temporaryPassword);
  const [created, setCreated] = useState<Member>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form.name.trim() || !/^\S+@\S+\.\S+$/.test(form.email.trim())) return setError("Preencha o nome e um e-mail válido.");
    if (!form.role) return setError("Escolha o cargo.");
    setBusy(true);
    setError("");
    const { data, error: problem } = await ask<{ member: Member }>("/api/members", "criar o membro", jsonBody("POST", { ...form, password }));
    setBusy(false);
    if (!data) return setError(problem);
    change((current) => current && { ...current, members: [...current.members, data.member].sort(byName) });
    setCreated(data.member);
  }
  if (created) return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[460px]">
        <DialogTitle>{created.name} já pode entrar</DialogTitle>
        <p>Mande o acesso para a pessoa agora: a senha não aparece de novo. Ela troca por outra em Meu perfil.</p>
        <dl className="st-secret"><div><dt>E-mail</dt><dd>{created.email}</dd></div><div><dt>Senha temporária</dt><dd>{password}</dd></div></dl>
        <CopyButton label="Copiar acesso" text={() => `Seu acesso ao Vizantu OS\n${window.location.origin}\nE-mail: ${created.email}\nSenha temporária: ${password}`} />
        <footer>
          {veTodosOsProjetos(created.role) ? <span /> : <button type="button" className="pc-manage" onClick={() => openMember(created.id)}>Escolher clientes</button>}
          <button type="button" className="os-new" onClick={close}>Pronto</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[460px]">
        <DialogTitle>Novo membro</DialogTitle>
        <form onSubmit={save} noValidate>
          <label className="st-field">Nome<input className="vz-input" autoFocus maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="st-field">E-mail<input className="vz-input" type="email" maxLength={160} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <div className="st-field">Cargo<ProjectSelect label="Escolher cargo" value={form.role} options={ROLE_OPTIONS} change={(role) => setForm({ ...form, role })} /><small>{roleOf(form.role)?.description ?? "O cargo define o que a pessoa vê."}</small></div>
          {error ? <p role="alert">{error}</p> : null}
          <footer>
            <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
            <button type="submit" className="os-new" disabled={busy}><UserPlus size={16} /> {busy ? "Criando…" : "Criar acesso"}</button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}
