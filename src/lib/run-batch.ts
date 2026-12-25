export type BatchResult = { ok: string[]; failed: Map<string, string> };

/** Faz o mesmo trabalho em várias tarefas, algumas por vez. `work` devolve o
 * motivo quando não deu; uma falha não para as outras. */
export async function runBatch(
  ids: string[],
  limit: number,
  work: (id: string) => Promise<string>,
  onProgress?: (done: number) => void,
): Promise<BatchResult> {
  const ok: string[] = [];
  const failed = new Map<string, string>();
  const queue = [...ids];
  async function next(): Promise<void> {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      const reason = await work(id).catch(() => "Sem conexão.");
      if (reason) failed.set(id, reason);
      else ok.push(id);
      onProgress?.(ok.length + failed.size);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, ids.length) }, next));
  return { ok, failed };
}

export const countTasks = (n: number) => (n === 1 ? "1 tarefa" : `${n} tarefas`);

/** "8 tarefas alteradas." ou, quando sobrou alguma, quantas ficaram e por quê. */
export function batchMessage({ ok, failed }: BatchResult, verb: "alterada" | "excluída"): string {
  const done = ok.length ? `${countTasks(ok.length)} ${verb}${ok.length === 1 ? "" : "s"}.` : "";
  if (!failed.size) return done;
  const reasons = [...new Set(failed.values())];
  const rest = reasons.length > 1 ? ` E mais ${reasons.length - 1} ${reasons.length === 2 ? "motivo" : "motivos"}.` : "";
  return `${done} ${countTasks(failed.size)} não ${failed.size === 1 ? "foi" : "foram"}: ${reasons[0]}${rest}`.trim();
}
