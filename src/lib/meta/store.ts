import { getSupabase } from "../supabase-client";
import type { TrafficMonth } from "../results/traffic";
import type { AdAccount } from "./types";

export async function getProjectAdAccount(projectId: string): Promise<AdAccount | null> {
  const { data, error } = await getSupabase().from("project_ad_account").select("account_id, account_name").eq("project_id", projectId).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { id: data.account_id, name: data.account_name } : null;
}
export async function setProjectAdAccount(projectId: string, account: AdAccount | null) {
  const table = getSupabase().from("project_ad_account");
  const { error } = account
    ? await table.upsert({ project_id: projectId, account_id: account.id, account_name: account.name, updated_at: new Date().toISOString() })
    : await table.delete().eq("project_id", projectId);
  if (error) throw new Error(error.message);
}
/** A conta de cada projeto que já escolheu uma. */
export async function listProjectAdAccounts(): Promise<Record<string, string>> {
  const { data, error } = await getSupabase().from("project_ad_account").select("project_id, account_id");
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map((row) => [row.project_id, row.account_id]));
}

export type StoredTraffic = { accountId: string; rules: number; readAt: string; data: TrafficMonth };
export async function readStoredTraffic(projectId: string, month: string): Promise<StoredTraffic | null> {
  const { data, error } = await getSupabase().from("project_traffic").select("account_id, rules, read_at, data").eq("project_id", projectId).eq("month", month).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { accountId: data.account_id, rules: data.rules, readAt: data.read_at, data: data.data as TrafficMonth } : null;
}
export async function storeTraffic(projectId: string, month: string, { accountId, rules, readAt, data }: StoredTraffic) {
  const { error } = await getSupabase().from("project_traffic").upsert({ project_id: projectId, month, account_id: accountId, rules, read_at: readAt, data });
  if (error) throw new Error(error.message);
}
