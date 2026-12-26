import { cache } from "react";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { createClient } from "./supabase/server-client";
import { getSupabase } from "./supabase-client";
import { canEnter } from "./launch";
import { projetosDoMembro, veTodosOsProjetos } from "./permissions";
import type { TaskListKind, UserRole } from "./types";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  aiEnabled: boolean;
  active: boolean;
  avatarUrl?: string | null;
  accessibleProjectIds: string[] | "all";
  accessibleListKinds: TaskListKind[] | "all";
};

/** Os clientes e as listas que a pessoa enxerga. Vale para quem está logado e
 * para a IA ligada em nome dela. */
export async function memberScope(id: string, role: UserRole): Promise<Pick<CurrentUser, "accessibleProjectIds" | "accessibleListKinds">> {
  if (veTodosOsProjetos(role)) return { accessibleProjectIds: "all", accessibleListKinds: "all" };
  const db = getSupabase();
  const [equipes, projetos, listGrants] = (await Promise.all([
    db.from("project_access").select("project_id, member_id"),
    db.from("projects").select("id"),
    db.from("member_list_access").select("list_kind").eq("member_id", id),
  ])).map(({ data, error }) => {
    // Lista vazia quer dizer "aberto para todos". Sem resposta do banco, parar é o
    // certo: seguir com vazio mostraria todos os clientes.
    if (error) throw new Error(`Não foi possível conferir os acessos: ${error.message}`);
    return data as Record<string, string>[];
  });
  // Sem restrição gravada, enxerga as duas listas.
  const listas = listGrants.map((g) => g.list_kind as TaskListKind);
  return {
    accessibleProjectIds: projetosDoMembro(
      id,
      equipes.map((linha) => ({ projectId: linha.project_id, memberId: linha.member_id })),
      projetos.map((projeto) => projeto.id),
    ),
    accessibleListKinds: listas.length ? listas : "all",
  };
}

// cache() deduplica dentro de UMA requisição — chamar getCurrentUser() várias
// vezes na mesma página/rota custa 1 round-trip de auth + 1 query em members,
// não N durante a renderização de Server Components. Route Handlers fazem
// sua própria verificação; não dependem de memoização entre chamadas.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: failure,
  } = await supabase.auth.getUser();
  // O serviço de contas não respondeu: não é a mesma coisa que estar sem login.
  if (isAuthRetryableFetchError(failure)) throw new Error("O serviço de contas não respondeu.");
  if (!user || !canEnter(user.email)) return null;

  const db = getSupabase();
  const { data: member, error } = await db.from("members").select("id, name, email, role, active, ai_enabled, avatar_url").eq("id", user.id).maybeSingle();
  if (error) throw new Error(`Não foi possível conferir a conta: ${error.message}`);
  if (!member || !member.active) return null; // conta desativada = tratada como deslogada

  const role = member.role as UserRole;
  return {
    id: member.id,
    name: member.name,
    email: member.email ?? user.email ?? "",
    role,
    aiEnabled: member.ai_enabled,
    active: member.active,
    avatarUrl: member.avatar_url,
    ...(await memberScope(user.id, role)),
  };
});
