import { createHash, randomBytes } from "node:crypto";
import { getSupabase } from "../supabase-client";
import type { AiAccess, AiAction, AiConnection, AiProvider } from "./connections";
import type { Learning, LearningArea, LearningSource, LearningStatus, ReviewEvent } from "./model";

function check<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

type LearningRow = {
  id: string; area: LearningArea; project_id: string | null; text: string; status: LearningStatus; source: LearningSource; origin: string;
  source_key: string | null; created_by: string | null; created_at: string; decided_at: string | null;
};
const toLearning = (row: LearningRow): Learning => ({
  id: row.id, area: row.area, projectId: row.project_id ?? undefined, text: row.text, status: row.status, source: row.source, origin: row.origin,
  sourceKey: row.source_key ?? undefined, createdBy: row.created_by ?? undefined, createdAt: row.created_at, decidedAt: row.decided_at ?? undefined,
});

export async function listLearnings(): Promise<Learning[]> {
  return (check(await getSupabase().from("knowledge_learnings").select("*").order("created_at", { ascending: false })) as LearningRow[]).map(toLearning);
}

export type NewLearning = Pick<Learning, "area" | "projectId" | "text" | "origin" | "status" | "source" | "sourceKey"> & { createdBy?: string; decidedBy?: string; connectionId?: string };
export async function createLearning(input: NewLearning): Promise<Learning> {
  const row = {
    area: input.area, project_id: input.projectId ?? null, text: input.text, origin: input.origin, status: input.status, source: input.source,
    source_key: input.sourceKey ?? null, created_by: input.createdBy ?? null, connection_id: input.connectionId ?? null,
    decided_by: input.decidedBy ?? null, decided_at: input.decidedBy ? new Date().toISOString() : null,
  };
  const table = getSupabase().from("knowledge_learnings");
  // Sugestão do sistema só vira registro quando alguém decide; decidir de novo muda o mesmo.
  return toLearning(check(await (input.sourceKey ? table.upsert(row, { onConflict: "source_key" }) : table.insert(row)).select("*").single()) as LearningRow);
}

export async function updateLearning(id: string, patch: Partial<Pick<Learning, "text" | "area" | "projectId" | "status">>, decidedBy: string): Promise<Learning | undefined> {
  const row: Record<string, unknown> = { decided_by: decidedBy, decided_at: new Date().toISOString() };
  if (patch.text !== undefined) row.text = patch.text;
  if (patch.area !== undefined) Object.assign(row, { area: patch.area, project_id: patch.projectId ?? null });
  if (patch.status !== undefined) row.status = patch.status;
  const data = check(await getSupabase().from("knowledge_learnings").update(row).eq("id", id).select("*").maybeSingle());
  return data ? toLearning(data as LearningRow) : undefined;
}

export async function deleteLearning(id: string): Promise<void> {
  check(await getSupabase().from("knowledge_learnings").delete().eq("id", id));
}

export async function countPendingFrom(connectionId: string): Promise<number> {
  const { count, error } = await getSupabase().from("knowledge_learnings").select("id", { count: "exact", head: true }).eq("connection_id", connectionId).eq("status", "pendente");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Ajustes e reprovações dos últimos seis meses, com o conteúdo e o cliente. */
export async function listReviewEvents(now = Date.now()): Promise<ReviewEvent[]> {
  const db = getSupabase();
  const events = check(await db.from("plan_approval_events").select("task_id, action, comment, created_at").in("action", ["changes_requested", "rejected"])
    .not("comment", "is", null).gte("created_at", new Date(now - 180 * 86_400_000).toISOString()).order("created_at", { ascending: false }).limit(1000)) as { task_id: string; action: ReviewEvent["action"]; comment: string; created_at: string }[];
  const ids = [...new Set(events.map((event) => event.task_id))];
  const tasks = new Map<string, { name: string; project_id: string }>();
  // Em blocos: a lista de ids vai no endereço do pedido.
  for (let at = 0; at < ids.length; at += 100) {
    const rows = check(await db.from("tasks").select("id, name, project_id").in("id", ids.slice(at, at + 100))) as { id: string; name: string; project_id: string }[];
    for (const row of rows) tasks.set(row.id, row);
  }
  return events.flatMap((event) => {
    const task = tasks.get(event.task_id);
    return task ? [{ taskId: event.task_id, taskName: task.name, projectId: task.project_id, action: event.action, comment: event.comment, createdAt: event.created_at }] : [];
  });
}

// ---------- Conexões de IA ----------

type ConnectionRow = {
  id: string; name: string; provider: AiProvider; member_id: string; key_hint: string; can_suggest: boolean; can_write?: boolean; active: boolean; created_at: string; last_used_at: string | null;
};
// A lista de colunas é de propósito: o resumo da chave não sai daqui.
const COLUMNS = "id, name, provider, member_id, key_hint, can_suggest, can_write, active, created_at, last_used_at";
const toConnection = (row: ConnectionRow): AiConnection => ({
  id: row.id, name: row.name, provider: row.provider, memberId: row.member_id, keyHint: row.key_hint,
  canSuggest: row.can_suggest, canWrite: row.can_write !== false, active: row.active,
  createdAt: row.created_at, lastUsedAt: row.last_used_at ?? undefined,
});
const hash = (key: string) => createHash("sha256").update(key).digest("hex");

export async function listConnections(): Promise<AiConnection[]> {
  return (check(await getSupabase().from("ai_connections").select(COLUMNS).order("created_at", { ascending: false })) as ConnectionRow[]).map(toConnection);
}

/** A chave só existe nesta resposta. Perdeu, cria outra. */
export async function createConnection(input: { name: string; provider: AiProvider; memberId: string; canSuggest: boolean; canWrite?: boolean }, createdBy: string): Promise<{ connection: AiConnection; key: string }> {
  const key = "vz_" + randomBytes(32).toString("base64url");
  const row = {
    name: input.name, provider: input.provider, member_id: input.memberId,
    can_suggest: input.canSuggest, can_write: input.canWrite !== false,
    created_by: createdBy, key_hash: hash(key), key_hint: key.slice(-4),
  };
  return { connection: toConnection(check(await getSupabase().from("ai_connections").insert(row).select(COLUMNS).single()) as ConnectionRow), key };
}

export async function updateConnection(id: string, patch: { active?: boolean; canSuggest?: boolean; canWrite?: boolean }): Promise<AiConnection | undefined> {
  const row: Record<string, unknown> = {};
  if (patch.active !== undefined) row.active = patch.active;
  if (patch.canSuggest !== undefined) row.can_suggest = patch.canSuggest;
  if (patch.canWrite !== undefined) row.can_write = patch.canWrite;
  const data = check(await getSupabase().from("ai_connections").update(row).eq("id", id).select(COLUMNS).maybeSingle());
  return data ? toConnection(data as ConnectionRow) : undefined;
}

export async function deleteConnection(id: string): Promise<void> {
  check(await getSupabase().from("ai_connections").delete().eq("id", id));
}

export async function connectionByKey(key: string): Promise<AiConnection | undefined> {
  if (!/^vz_[\w-]{43}$/.test(key)) return undefined;
  const data = check(await getSupabase().from("ai_connections").select(COLUMNS).eq("key_hash", hash(key)).eq("active", true).maybeSingle());
  return data ? toConnection(data as ConnectionRow) : undefined;
}

export async function logAccess(connectionId: string, action: AiAction, detail: string, projectId?: string): Promise<void> {
  const db = getSupabase();
  check(await db.from("ai_access_log").insert({ connection_id: connectionId, action, detail: detail.slice(0, 200), project_id: projectId ?? null }));
  check(await db.from("ai_connections").update({ last_used_at: new Date().toISOString() }).eq("id", connectionId));
}

export async function listAccess(limit = 30): Promise<AiAccess[]> {
  const rows = check(await getSupabase().from("ai_access_log").select("*").order("created_at", { ascending: false }).limit(limit)) as { id: number; connection_id: string; action: AiAction; detail: string; project_id: string | null; created_at: string }[];
  return rows.map((row) => ({ id: String(row.id), connectionId: row.connection_id, action: row.action, detail: row.detail, projectId: row.project_id ?? undefined, createdAt: row.created_at }));
}
