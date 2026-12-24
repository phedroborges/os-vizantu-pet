"use client";
import { useState, type ReactNode } from "react";
import { Check, Users, Plus, Search, ShieldCheck, type LucideIcon } from "lucide-react";
import { Avatar } from "./avatar";
import { foldText } from "./task-options";
import { USER_ROLES, type Member } from "@/lib/types";

export function ManagementTitle({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <header className="mg-heading">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {children}
    </header>
  );
}
export function ManagementEmpty({ icon: Icon, title, detail }: { icon: LucideIcon; title: string; detail: string }) {
  return (
    <div className="mg-empty">
      <div>
        <Icon size={31} />
      </div>
      <h3>{title}</h3>
      <p>{detail}</p>
    </div>
  );
}
export function TeamDirectory({
  members,
  ids,
  save,
  state,
}: {
  members: Member[];
  ids: string[];
  save: (ids: string[]) => void;
  state: string;
}) {
  const [term, search] = useState("");
  const available = members.filter((m) => m.active);
  const selected = available.filter((m) => ids.includes(m.id));
  const roleOf = (m: Member) => USER_ROLES.find((r) => r.value === m.role)?.label || m.role;
  const results = available.filter((m) =>
    foldText([m.name, m.email, roleOf(m)].join(" ")).includes(foldText(term.trim())),
  );
  return (
    <section className="mg-paper">
      <ManagementTitle
        title="Equipe do projeto"
        description={
          selected.length
            ? selected.length + " de " + available.length + " pessoas selecionadas"
            : "Todos os membros ativos têm acesso"
        }
      >
        <div className="mg-stack">
          {selected.map((m) => (
            <span key={m.id} title={m.name}>
              <Avatar name={m.name} imageUrl={m.avatarUrl} size={34} />
            </span>
          ))}
        </div>
      </ManagementTitle>
      <div className="mg-directory">
        <div className="mg-line">
          <label className="mg-search">
            <Search size={16} />
            <input
              type="search"
              value={term}
              onChange={(e) => search(e.target.value)}
              aria-label="Buscar pessoa"
              placeholder="Buscar nome, e-mail ou função"
            />
          </label>
          <small role="status">
            {state === "saving"
              ? "Salvando…"
              : state === "error"
                ? "Falha ao salvar"
                : state === "saved"
                  ? "Equipe salva"
                  : ""}
          </small>
        </div>
        {results.map((m) => {
          const chosen = ids.includes(m.id);
          return (
            <button
              key={m.id}
              className="mg-person"
              aria-pressed={chosen}
              disabled={state === "saving"}
              onClick={() => save(chosen ? ids.filter((id) => id !== m.id) : [...ids, m.id])}
            >
              <Avatar name={m.name} imageUrl={m.avatarUrl} size={39} />
              <span>
                <strong>{m.name}</strong>
                <small>{m.email}</small>
              </span>
              <span className="mg-role">{roleOf(m)}</span>
              <span className="mg-action">
                {chosen ? <Check size={15} /> : <Plus size={15} />}
                {chosen ? "Na equipe" : "Adicionar"}
              </span>
            </button>
          );
        })}
        {!results.length && (
          <ManagementEmpty
            icon={Users}
            title="Nenhum membro encontrado"
            detail="Confira a busca ou a lista de membros ativos."
          />
        )}
      </div>
      <footer className="mg-hint">
        <ShieldCheck size={18} />
        <span>
          {ids.length
            ? "Só as pessoas selecionadas, o dono e os gestores podem abrir este projeto. Se remover todos, o acesso volta a ser geral."
            : "Selecione uma pessoa para restringir o projeto à equipe escolhida. O dono e os gestores mantêm acesso."}
        </span>
      </footer>
    </section>
  );
}
