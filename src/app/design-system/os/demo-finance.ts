// Financeiro da prévia: a conta é a mesma do sistema, em cima dos contratos e
// das tarefas inventadas. O que se fecha ou paga aqui fica só nesta aba.
import { currentMonthKey, moveMonth } from "@/lib/dates";
import type { BookData } from "@/lib/finance/book";
import { readTeam } from "@/lib/finance/team";
import { DEFAULT_SETTINGS, type Closing, type Entry, type FinanceData, type Settings } from "@/lib/finance/types";
import type { SendRequest } from "@/lib/send-request";
import { FORMATOS, MEMBROS } from "../previa/mock";
import { demoContracts, demoProjects } from "./demo-contracts";
import { readDemo, writeDemo } from "./demo-store";
import { demoTasks } from "./demo-tasks";

const KEY = "demo-finance";
type State = { settings: Settings; closings: Closing[]; manual: Entry[] };

const entryOf = (patch: Partial<Entry> & Pick<Entry, "id" | "description" | "amount" | "competence">): Entry => ({ direction: "income", category: "servicos", projectId: null, memberId: null, recurring: false, seriesId: null, sourceKey: null, cancelled: false, notes: "", createdAt: `${patch.competence}-01T12:00:00Z`, ...patch });

/** As peças de um mês fechado contam como lançadas, igual ao sistema. */
const booked = (closings: Closing[]) =>
  closings.flatMap((closing) => closing.lines.map((line, i) => entryOf({ id: `${closing.id}-${i}`, direction: "expense", category: "producao", description: line.description, amount: line.amount, competence: closing.competence, memberId: closing.memberId, sourceKey: line.taskId ? "production:" + line.taskId : `ajuste:${closing.id}:${i}` })));

const production = (state: State): FinanceData => ({ closings: state.closings, entries: booked(state.closings), settings: state.settings, projects: demoProjects(), members: MEMBROS, tasks: demoTasks(), tags: FORMATOS });

function closeOf(state: State, memberId: string, month: string, number: number, closedAt: string, extra: { description: string; amount: number }[] = []): Closing | undefined {
  const data = production(state);
  const member = data.members.find((item) => item.id === memberId);
  if (!member) return;
  const current = readTeam(data).month(member, month);
  const pieces = [...current.pieces.filter((piece) => piece.amount !== null), ...current.late];
  const others = [...current.others, ...extra];
  if (!pieces.length && !others.length) return;
  const lines: Closing["lines"] = [
    ...pieces.map((piece) => ({ kind: "peca" as const, description: piece.name, amount: piece.amount!, taskId: piece.taskId, projectName: piece.client, deliveredDate: piece.date, format: piece.format })),
    ...others.map((item) => ({ kind: "ajuste" as const, ...item })),
  ];
  return { id: `demo-fechamento-${memberId}-${month}`, number, memberId, competence: month, lines, total: lines.reduce((sum, line) => sum + line.amount, 0), taskIds: pieces.flatMap((piece) => (piece.taskId ? [piece.taskId] : [])), closedAt, closedBy: null, paidOn: null, invoiceName: null, invoiceUploadedAt: null };
}

function sampleState(): State {
  const now = currentMonthKey();
  const state: State = { settings: DEFAULT_SETTINGS, closings: [], manual: Array.from({ length: 14 }, (_, i) => entryOf({ id: "demo-antigo-" + i, description: "Gestão de redes sociais", amount: 180000, competence: moveMonth(now, i - 8), projectId: "pet-4", recurring: true, seriesId: "demo-antigo", sourceKey: "manual:demo-antigo:" + i })) };
  for (const back of [2, 1])
    for (const memberId of ["m2", "m5"]) {
      const month = moveMonth(now, -back);
      const closing = closeOf(state, memberId, month, state.closings.length + 1, `${moveMonth(month, 1)}-01T11:00:00.000Z`, back === 1 && memberId === "m2" ? [{ description: "Gravação extra no sábado", amount: 15000 }] : []);
      if (!closing) continue;
      // Uma peça que ficou pronta depois do fechamento, para mostrar o aviso.
      if (back === 1 && memberId === "m5") closing.total -= closing.lines.shift()!.amount;
      const invoiced = back === 2 || memberId === "m2";
      state.closings.push({ ...closing, taskIds: closing.lines.flatMap((line) => (line.taskId ? [line.taskId] : [])), paidOn: back === 2 ? `${moveMonth(month, 1)}-05` : null, ...(invoiced ? { invoiceName: "nota-de-exemplo.pdf", invoiceUploadedAt: `${moveMonth(month, 1)}-02T14:00:00.000Z` } : {}) });
    }
  return state;
}
const read = () => readDemo<State | null>(KEY, null) ?? sampleState();
const files = new Map<string, string>();

export const demoPerson = (memberId: string, today: string) => readTeam(production(read())).person(MEMBROS.find((member) => member.id === memberId)!, today);

/** Abre a nota enviada nesta aba, ou uma folha de exemplo. */
export async function openDemoInvoice(closing: Closing) {
  let url = files.get(closing.id);
  if (!url) {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF();
    pdf.setFontSize(18);
    pdf.text("Nota fiscal de exemplo", 20, 30);
    pdf.setFontSize(12);
    pdf.text("Documento fictício, criado só para a prévia.", 20, 42);
    url = URL.createObjectURL(pdf.output("blob"));
    files.set(closing.id, url);
  }
  window.open(url, "_blank", "noopener");
}

export const financeRequest: SendRequest = async (url, init) => {
  await new Promise((resolve) => window.setTimeout(resolve, 180));
  const ok = (value: unknown) => Response.json(value);
  const fail = (error: string, status = 400) => Response.json({ error }, { status });
  const state = read();
  const save = (patch: Partial<State>) => {
    writeDemo(KEY, { ...state, ...patch });
    return ok({ ok: true });
  };
  const invoice = url.match(/fechamentos\/(.+)\/nota$/)?.[1];
  if (invoice) {
    const file = init?.body instanceof FormData ? init.body.get("file") : null;
    if (!(file instanceof File)) return fail("Envie o arquivo da nota fiscal.");
    files.set(invoice, URL.createObjectURL(file));
    return save({ closings: state.closings.map((item) => (item.id === invoice ? { ...item, invoiceName: file.name, invoiceUploadedAt: new Date().toISOString() } : item)) });
  }
  if ((init?.method || "GET") === "GET") {
    if (url.includes("production")) return ok(production(state));
    const book: BookData = { contracts: demoContracts(), projects: demoProjects(), settings: state.settings, entries: state.manual };
    return ok(book);
  }
  const body = JSON.parse(String(init?.body || "{}"));
  const change = (id: string, next: (closing: Closing) => Closing) => save({ closings: state.closings.map((item) => (item.id === id ? next(item) : item)) });
  if (body.action === "rates") return save({ settings: { ...state.settings, rates: body.rates } });
  if (body.action === "stopManual") {
    const from = state.manual.find((entry) => entry.id === body.entryId);
    return save({ manual: state.manual.map((entry) => (from && entry.seriesId === from.seriesId && entry.competence >= from.competence ? { ...entry, cancelled: true } : entry)) });
  }
  if (body.action === "markPaid") return change(body.closingId, (item) => ({ ...item, paidOn: body.paidOn }));
  if (body.action === "closeMonth" || body.action === "adjustClosing") {
    const old = state.closings.find((item) => item.id === body.closingId);
    if (old?.paidOn) return fail("Esse mês já foi pago. O comprovante não muda mais.");
    const closing = closeOf(state, old?.memberId ?? body.memberId, old?.competence ?? body.competence, old?.number ?? state.closings.length + 1, old?.closedAt ?? new Date().toISOString(), body.adjustments);
    if (!closing) return fail("Nada a fechar neste mês.");
    return old ? change(old.id, (item) => ({ ...closing, invoiceName: item.invoiceName, invoiceUploadedAt: item.invoiceUploadedAt })) : save({ closings: [...state.closings, closing] });
  }
  return fail("Não existe na prévia.", 404);
};
