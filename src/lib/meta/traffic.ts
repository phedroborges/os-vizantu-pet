import { after } from "next/server";
import { todayIso } from "../dates";
import { shiftDay } from "../dashboard-period";
import { coversFor } from "../results/store";
import { previewFor } from "../results/ad-media";
import type { TrafficMonth } from "../results/traffic";
import { readTraffic } from "./insights";
import { MetaError } from "./oauth";
import { readMetaConnection } from "./connection";
import { daysLeft, WARN_DAYS } from "./types";
import { getProjectAdAccount, readStoredTraffic, storeTraffic } from "./store";

/** Mudou a conta em insights.ts? Aumente: os meses guardados são lidos de novo. */
const RULES = 1;
const EVERY = 10 * 60_000;
/** Passou disto, a tela espera a leitura nova em vez de mostrar a guardada. */
const OLD = 60 * 60_000;
/** Depois disto a Meta não mexe mais no mês, e ele nunca mais é lido. */
const SETTLES = 4;

// Cada rota pode ter a sua cópia deste arquivo.
type Memory = { running: Map<string, Promise<TrafficMonth>>; problems: Map<string, string> };
const memory = globalThis as { metaTraffic?: Memory };
const state = () => (memory.metaTraffic ??= { running: new Map(), problems: new Map() });

export type TrafficState = { month?: TrafficMonth; problem?: string };

function settled(month: string, readAt: string) {
  const next = shiftDay(`${month}-28`, 4).slice(0, 7);
  return Date.parse(readAt) >= Date.parse(`${shiftDay(`${next}-01`, SETTLES)}T03:00:00Z`);
}

/** Duas pessoas abrindo a mesma tela fazem uma leitura só. */
function refresh(projectId: string, accountId: string, month: string): Promise<TrafficMonth> {
  const key = `${projectId}:${accountId}:${month}`;
  const going = state().running.get(key);
  if (going) return going;
  const job = (async () => {
    const readAt = new Date().toISOString();
    const data = { ...(await readTraffic(accountId, month)), readAt };
    // Se não guardar, a leitura ainda aparece agora e é feita de novo na próxima vez.
    await storeTraffic(projectId, month, { accountId, rules: RULES, readAt, data }).catch((error) => console.error("[meta] não guardou a leitura:", error instanceof Error ? error.message : "erro"));
    state().problems.delete(projectId);
    return data;
  })().catch((error) => {
    state().problems.set(projectId, explain(error));
    throw error;
  }).finally(() => state().running.delete(key));
  state().running.set(key, job);
  return job;
}
function explain(error: unknown) {
  if (error instanceof MetaError) return error.message;
  console.error("[meta] leitura:", error instanceof Error ? error.message : "erro");
  return "A Meta não respondeu. Tente de novo em alguns minutos.";
}

/** Os anúncios do mês. Nada quando o projeto não tem conta escolhida. */
export async function getTraffic(projectId: string, month: string): Promise<TrafficState | undefined> {
  // Sem a tabela no banco, a tela segue como se a conta não estivesse ligada.
  const account = await getProjectAdAccount(projectId).catch(() => null);
  if (!account || month > todayIso().slice(0, 7)) return undefined;
  try {
    const [kept, connection] = await Promise.all([readStoredTraffic(projectId, month), readMetaConnection()]);
    const left = daysLeft(connection?.expiresAt);
    const ending = left > 0 && left <= WARN_DAYS ? `A conexão com a Meta vence em ${left === 1 ? "1 dia" : `${left} dias`}. O dono da conta precisa conectar de novo em Configurações, na aba Integrações.` : undefined;
    const valid = kept && kept.accountId === account.id && kept.rules === RULES;
    if (!valid) return { month: await withPreviews(projectId, await refresh(projectId, account.id, month)), problem: ending };
    const age = settled(month, kept.readAt) ? 0 : Date.now() - Date.parse(kept.readAt);
    // Se a Meta falhar, vale o que já estava guardado, com o aviso.
    const fresh = age > OLD ? await refresh(projectId, account.id, month).catch(() => undefined) : undefined;
    if (fresh) return { month: await withPreviews(projectId, fresh), problem: ending };
    // Mostra o que já tem e atualiza depois de responder.
    if (age > EVERY && age <= OLD) after(() => refresh(projectId, account.id, month).catch(() => undefined));
    return { month: await withPreviews(projectId, { ...kept.data, readAt: kept.readAt }), problem: (age > EVERY ? state().problems.get(projectId) : undefined) ?? ending };
  } catch (error) {
    return { problem: explain(error) };
  }
}

async function withPreviews(projectId: string, month: TrafficMonth): Promise<TrafficMonth> {
  const attach = <T extends TrafficMonth["ads"][number] | TrafficMonth["profile"][number]>(list: T[]) => list.map((ad) => ({ ...ad, preview: previewFor(ad, "meta", ad.name) ?? undefined }));
  const next = { ...month, ads: attach(month.ads), profile: attach(month.profile) };
  await coversFor(projectId, [...next.ads, ...next.profile].flatMap((ad) => (ad.preview ? [ad.preview] : [])));
  return next;
}
