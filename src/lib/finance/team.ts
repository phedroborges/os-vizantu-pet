// O mês de cada pessoa do criativo: o que ela entregou e quanto recebe.
//
// O dono (Financeiro) e a pessoa (Meu financeiro) leem daqui, então o número é
// sempre o mesmo nas duas telas, no PDF e no fechamento gravado.

import type { Member } from "../types";
import { compensationFor, competenceOf, productionLines, produz, teamClosingsFromLines, type ProductionLine } from "./calculations";
import { RATE_LABELS, type Closing, type ClosingLine, type FinanceData, type RateKey } from "./types";

export type Piece = {
  id: string;
  taskId?: string;
  name: string;
  client: string;
  format: string;
  /** Dia em que foi aprovada. */
  date: string;
  /** Centavos. Nulo quando a peça não está gerando valor; `issue` diz por quê. */
  amount: number | null;
  /** Saiu pelo preço de pacote de cinco. */
  pack?: boolean;
  issue?: string;
};
export type MonthState = "aberto" | "fechado" | "pago";
export type PersonMonth = {
  month: string;
  state: MonthState;
  total: number;
  pieces: Piece[];
  /** Ajustes combinados e outros valores que não são peça. */
  others: { description: string; amount: number }[];
  /** Peças deste mês que ficaram prontas depois do fechamento: ainda fora do total. */
  late: Piece[];
  /** Quem ainda está com salário fixo configurado de antes. */
  salary: boolean;
  closing?: Closing;
};
export type TaskRef = { id: string; name: string; client: string };
/** Trabalho da pessoa que ainda não virou valor. */
export type Waiting = { adjusting: TaskRef[]; undated: TaskRef[]; inProgress: number };
export type PersonFinance = { member: Pick<Member, "id" | "name" | "role" | "avatarUrl">; months: PersonMonth[]; waiting: Waiting; rates: FinanceData["settings"]["rates"] };

const NO_FORMAT = "Sem formato reconhecido";
const byDate = (a: Piece, b: Piece) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, "pt-BR");

export function readTeam(data: FinanceData) {
  const lines = productionLines(data.tasks, data.tags, data.settings, data.members, data.closings, data.entries);
  const byTask = new Map(lines.map((line) => [line.taskId, line]));
  const clients = new Map(data.projects.map((project) => [project.id, project.name]));
  const client = (id: string) => clients.get(id) || "Projeto removido";
  const format = (key: RateKey | null | undefined) => (key ? RATE_LABELS[key] : "");
  const cancelled = new Set(data.entries.filter((entry) => entry.cancelled && entry.sourceKey?.startsWith("production:")).map((entry) => entry.sourceKey!.slice("production:".length)));

  const fromLine = (line: ProductionLine, amount: number | null, issue?: string): Piece => ({
    id: line.taskId, taskId: line.taskId, name: line.name, client: client(line.projectId), format: format(line.rateKey), date: line.deliveredDate ?? "",
    amount, ...(amount !== null && line.rule?.pack ? { pack: true } : {}), ...(issue ? { issue } : {}),
  });
  const fromClosing = (item: ClosingLine, i: number): Piece => {
    const line = item.taskId ? byTask.get(item.taskId) : undefined;
    return { id: item.taskId ?? `item-${i}`, taskId: line?.taskId, name: item.description, client: item.projectName ?? "", format: item.format ?? format(line?.rateKey), date: item.deliveredDate ?? "", amount: item.amount, ...(line?.rule?.pack ? { pack: true } : {}) };
  };

  function month(member: Pick<Member, "id" | "role">, competence: string): PersonMonth {
    const closing = data.closings.find((item) => item.memberId === member.id && item.competence === competence);
    const sums = teamClosingsFromLines(lines, data.entries, data.members, data.settings, competence).find((item) => item.producerId === member.id);
    const salary = compensationFor(data.settings, member, competence).mode === "salary";
    const pendingIds = new Set(sums?.pendingTaskIds);
    const pending = (sums?.lines ?? []).filter((line) => pendingIds.has(line.taskId)).map((line) => fromLine(line, line.total));
    const pieces: Piece[] = [];
    const others: PersonMonth["others"] = [];
    if (closing) {
      closing.lines.forEach((item, i) => (item.kind === "peca" ? pieces.push(fromClosing(item, i)) : others.push({ description: item.description, amount: item.amount })));
    } else {
      // O mesmo que o fechamento vai somar: o que já está lançado mais o que falta.
      for (const entry of data.entries) {
        if (entry.cancelled || entry.direction !== "expense" || entry.category !== "producao" || entry.memberId !== member.id || entry.competence !== competence) continue;
        const taskId = entry.sourceKey?.startsWith("production:") ? entry.sourceKey.slice("production:".length) : undefined;
        const line = taskId ? byTask.get(taskId) : undefined;
        const name = entry.description.replace(/^(Produção|Ajuste) · /, "");
        if (!taskId) others.push({ description: name, amount: entry.amount });
        else pieces.push(line ? fromLine(line, entry.amount) : { id: taskId, name, client: entry.projectId ? client(entry.projectId) : "", format: "", date: "", amount: entry.amount });
      }
      pieces.push(...pending);
      if (salary && sums?.pending) others.push({ description: "Salário fixo", amount: sums.pending });
    }
    const listed = new Set(pieces.map((piece) => piece.id));
    for (const line of sums?.lines ?? []) {
      if (listed.has(line.taskId) || pendingIds.has(line.taskId)) continue;
      pieces.push(fromLine(line, null, salary ? "Incluída no salário" : cancelled.has(line.taskId) ? "Retirada do pagamento" : NO_FORMAT));
    }
    const total = closing ? closing.total : [...pieces, ...others].reduce((sum, item) => sum + (item.amount ?? 0), 0);
    return { month: competence, state: closing?.paidOn ? "pago" : closing ? "fechado" : "aberto", total, pieces: pieces.sort(byDate), others, late: closing ? pending : [], salary, ...(closing ? { closing } : {}) };
  }

  /** Quem aparece no mês: o criativo ativo, e quem saiu mas tem valor nele. */
  const people = (competence: string) =>
    data.members
      .map((member) => ({ member, month: month(member, competence) }))
      .filter(({ member, month }) => (produz(member) && member.active) || month.closing || (produz(member) && month.pieces.length))
      .sort((a, b) => b.month.total - a.month.total || a.member.name.localeCompare(b.member.name, "pt-BR"));

  function waiting(memberId: string): Waiting {
    const ref = (task: { id: string; name: string; projectId: string }): TaskRef => ({ id: task.id, name: task.name, client: client(task.projectId) });
    const own = data.tasks.filter((task) => task.assigneeId === memberId);
    const paid = (status?: string) => status === "aprovado" || status === "finalizado";
    return {
      adjusting: own.filter((task) => task.status === "ajuste").map(ref),
      undated: own.filter((task) => paid(task.status) && !byTask.get(task.id)?.deliveredDate).map(ref),
      inProgress: own.filter((task) => !paid(task.status) && task.status !== "problema").length,
    };
  }

  /** Tudo de uma pessoa só, do mês atual para trás. É o que vai para a tela dela. */
  function person(member: Member, today: string): PersonFinance {
    const known = new Set([today.slice(0, 7), ...lines.flatMap((line) => (line.producerId === member.id && line.counted ? [competenceOf(line)!] : [])), ...data.closings.flatMap((item) => (item.memberId === member.id ? [item.competence] : []))]);
    const { id, name, role, avatarUrl } = member;
    return { member: { id, name, role, avatarUrl }, months: [...known].sort().reverse().map((competence) => month(member, competence)), waiting: waiting(member.id), rates: data.settings.rates };
  }
  return { month, people, waiting, person };
}

/** "8 reels, 4 estáticos": o resumo do que a pessoa fez. */
export function formatCounts(pieces: Pick<Piece, "format">[]) {
  const counts = new Map<string, number>();
  for (const piece of pieces) counts.set(piece.format || "Sem formato", (counts.get(piece.format || "Sem formato") ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count }));
}
