import { getSupabase } from "../supabase-client";
import { createNotifications, listContracts, listMembers, listProjects, listTags, listTasks } from "../storage";
import type { BookData } from "./book";
import { brl, contractEntries, monthAdd, monthName, productionLines, produz, teamClosingsFromLines, validDate, type ProductionLine } from "./calculations";
import { DEFAULT_SETTINGS, RATE_LABELS, type Closing, type ClosingLine, type Entry, type EntryInput, type FinanceData, type RateKey, type Settings } from "./types";

function checked<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
// PostgREST tem limite por página. Histórico financeiro não pode ser truncado.
async function allRows(table: string, order = "id", category?: string) {
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 1000) {
    let query = getSupabase().from(table).select("*").order(order).range(offset, offset + 999);
    if (category) query = query.eq("category", category);
    const result = await query;
    if (result.error) throw new Error(`${table}: ${result.error.message}`);
    const page = result.data ?? [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
const mapEntry = (r: Record<string, unknown>): Entry => ({ id: String(r.id), direction: r.direction as Entry["direction"], category: r.category as Entry["category"], description: String(r.description), amount: Number(r.amount), competence: String(r.competence), projectId: r.project_id as string | null, memberId: r.member_id as string | null, recurring: Boolean(r.recurring), seriesId: r.series_id as string | null, sourceKey: r.source_key as string | null, cancelled: Boolean(r.cancelled), notes: String(r.notes || ""), createdAt: String(r.created_at) });
const mapClosing = (r: Record<string, unknown>): Closing => ({ id: String(r.id), number: Number(r.number), memberId: String(r.member_id), competence: String(r.competence), total: Number(r.total), lines: (r.lines ?? []) as ClosingLine[], taskIds: (r.task_ids ?? []) as string[], closedAt: String(r.closed_at), closedBy: (r.closed_by as string | null) ?? null, paidOn: (r.paid_on as string | null) ?? null, invoiceName: (r.invoice_name as string | null) ?? null, invoiceUploadedAt: (r.invoice_uploaded_at as string | null) ?? null });
const toRow = (e: EntryInput, actor: string | null) => ({ direction: e.direction, category: e.category, description: e.description, amount: e.amount, due_date: `${e.competence}-01`, competence: e.competence, project_id: e.projectId, member_id: e.memberId, recurring: e.recurring, series_id: e.seriesId, source_key: e.sourceKey, notes: e.notes, updated_by: actor });

const readSettings = (row: { data?: Partial<Settings> } | null): Settings => ({ ...DEFAULT_SETTINGS, ...row?.data, rates: { ...DEFAULT_SETTINGS.rates, ...row?.data?.rates } });

// Só leitura: o valor de cada mês é calculado do próprio contrato (book.ts). Os
// lançamentos vêm junto pelo que foi cadastrado ou ajustado à mão no passado.
export async function loadFinanceContracts(): Promise<BookData> {
  const [contracts, projects, settings, rows] = await Promise.all([
    listContracts(), listProjects(), getSupabase().from("finance_settings").select("data").eq("id", true).maybeSingle().then(checked), allRows("finance_entries"),
  ]);
  return { contracts, projects, settings: readSettings(settings), entries: rows.map(mapEntry).filter((entry) => entry.direction === "income") };
}

// Produção não depende dos contratos: falha lá não impede fechar o mês da equipe.
export async function loadFinanceProduction(): Promise<FinanceData> {
  const [projects, members, tasks, tags, settingsRow, entryRows, closingRows] = await Promise.all([
    listProjects(), listMembers(), listTasks({ all: true, projection: "production", includeArchivedPlans: true }), listTags(),
    getSupabase().from("finance_settings").select("data").eq("id", true).maybeSingle().then(checked),
    allRows("finance_entries", "id", "producao"), allRows("finance_closings", "competence"),
  ]);
  return { projects, members, tasks, tags, settings: readSettings(settingsRow), entries: entryRows.map(mapEntry), closings: closingRows.map(mapClosing) };
}

export class FinanceInputError extends Error {}
function requireText(value: unknown, label: string, max = 500): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new FinanceInputError(`Informe ${label}.`);
  return value.trim();
}
function uuid(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new FinanceInputError("Identificador inválido.");
  return value;
}
function cents(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) <= 0 || Number(value) > 100000000000) throw new FinanceInputError("Informe um valor monetário positivo e válido.");
  return Number(value);
}
function date(value: unknown): string {
  if (typeof value !== "string" || !validDate(value)) throw new FinanceInputError("Data inválida.");
  return value;
}
export function validateRates(raw: unknown): Settings["rates"] {
  const rates = raw && typeof raw === "object" ? (raw as Partial<Settings["rates"]>) : {};
  return Object.fromEntries(Object.entries(DEFAULT_SETTINGS.rates).map(([key, standard]) => {
    const rate = rates[key as RateKey];
    if (!rate) throw new FinanceInputError("Tabela de preços incompleta.");
    // Formato que não tem pacote continua sem pacote.
    return [key, { unit: cents(rate.unit), pack: standard.pack === null ? null : cents(rate.pack) }];
  })) as Settings["rates"];
}

export async function mutateFinance(body: Record<string, unknown>, actor: string): Promise<void> {
  const db = getSupabase();
  if (body.action === "rates") {
    const rates = validateRates(body.rates);
    await updatePreferences(actor, (current) => ({ ...current, rates }));
  } else if (body.action === "compensation") {
    // Quem estava com salário fixo volta a receber por produção.
    const memberId = uuid(body.memberId);
    const fromMonth = String(body.fromMonth || ""); date(`${fromMonth}-01`);
    const member = (await listMembers()).find((person) => person.id === memberId);
    if (!member || !produz(member)) throw new FinanceInputError("Escolha um diretor criativo.");
    await updatePreferences(actor, (current) => ({ ...current, compensationRules: [...(current.compensationRules ?? []).filter((rule) => rule.memberId !== memberId || rule.fromMonth < fromMonth), { memberId, fromMonth, mode: "demand", salary: 0 }] }));
  } else if (body.action === "importContract") {
    const contractId = uuid(body.contractId);
    const contract = (await listContracts()).find((item) => item.id === contractId);
    if (!contract) throw new FinanceInputError("Contrato não encontrado.");
    const settings = await updatePreferences(actor, (current) => {
      const result = contractEntries(contract, current);
      if (!result.entries.length) throw new FinanceInputError(result.warning || "Somente contratos assinados e completos podem ser adicionados.");
      return { ...current, importedContractIds: [...new Set([...(current.importedContractIds ?? []), contractId])], excludedContractIds: (current.excludedContractIds ?? []).filter((id) => id !== contractId) };
    });
    const existing = new Set((await allRows("finance_entries")).map((row) => row.source_key));
    const missing = contractEntries(contract, settings).entries.filter((entry) => !existing.has(entry.sourceKey));
    if (missing.length) checked(await db.from("finance_entries").upsert(missing.map((entry) => toRow(entry, actor)), { onConflict: "source_key", ignoreDuplicates: true }));
    if (body.restore === true) checked(await db.from("finance_entries").update({ cancelled: false, updated_by: actor, updated_at: new Date().toISOString() }).eq("series_id", contractId).eq("cancelled", true));
    // Contrato corrigido e assinado de novo: as mensalidades passam a valer o que
    // está no texto atual. As que sobraram do prazo antigo seguem canceladas.
    if (body.resync === true) for (const entry of contractEntries(contract, settings).entries) {
      checked(await db.from("finance_entries").update({ ...toRow(entry, actor), cancelled: false }).eq("source_key", entry.sourceKey));
    }
  } else if (body.action === "removeContract") {
    const seriesId = uuid(body.seriesId);
    const rows = (await allRows("finance_entries")).map(mapEntry).filter((entry) => entry.seriesId === seriesId && entry.direction === "income").sort((a, b) => a.competence.localeCompare(b.competence));
    if (!rows.length) throw new FinanceInputError("Contrato financeiro não encontrado.");
    await updatePreferences(actor, (current) => ({ ...current, excludedContractIds: [...new Set([...(current.excludedContractIds ?? []), seriesId])] }));
    const first = rows.find((entry) => !entry.cancelled);
    if (first) checked(await db.rpc("finance_cancel_series", { p_entry: first.id, p_actor: actor }));
  } else if (body.action === "stopManual") {
    // Receita cadastrada à mão antes dos contratos: deixa de contar deste mês em diante.
    checked(await db.rpc("finance_cancel_series", { p_entry: uuid(body.entryId), p_actor: actor }));
  } else if (body.action === "closeMonth") {
    await closeMonth(body, actor);
  } else if (body.action === "adjustClosing") {
    await adjustClosing(body, actor);
  } else if (body.action === "markPaid") {
    const closingId = uuid(body.closingId);
    const paidOn = String(body.paidOn || ""); date(paidOn);
    const [row] = checked(await db.from("finance_closings").update({ paid_on: paidOn, paid_by: actor }).eq("id", closingId).select("*")) ?? [];
    if (!row) throw new FinanceInputError("Fechamento não encontrado.");
    const closing = mapClosing(row);
    await createNotifications([{ recipientMemberId: closing.memberId, actorMemberId: actor, type: "finance_closing",
      title: `Pagamento de ${monthName(closing.competence)} feito`,
      body: `${brl(closing.total)}${closing.invoiceName ? "" : ". Emita a nota fiscal neste valor e envie em Meu financeiro."}`,
      actionUrl: "/meu-financeiro", dedupeKey: `closing-paid:${closing.id}:${paidOn}` }]);
  } else {
    throw new FinanceInputError("Ação financeira inválida.");
  }
}

function adjustmentsOf(value: unknown): { description: string; amount: number }[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) throw new FinanceInputError("Ajustes inválidos.");
  return value.map((item) => {
    const amount = Number(item?.amount);
    if (!Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 100000000000) throw new FinanceInputError("Informe o valor de cada ajuste.");
    return { description: requireText(item?.description, "o motivo de cada ajuste", 200), amount };
  });
}

const KIND_ORDER: ClosingLine["kind"][] = ["peca", "salario", "outro", "ajuste"];

// O comprovante é o que ficou lançado para a pessoa no mês, e não a estimativa.
function closingItems(booked: Entry[], lines: ProductionLine[], data: FinanceData): ClosingLine[] {
  const projectName = new Map(data.projects.map((project) => [project.id, project.name]));
  const lineByTask = new Map(lines.map((line) => [line.taskId, line]));
  return booked.map((entry): ClosingLine => {
    const taskId = entry.sourceKey?.startsWith("production:") ? entry.sourceKey.slice("production:".length) : undefined;
    const line = taskId ? lineByTask.get(taskId) : undefined;
    const kind = taskId ? "peca" : entry.sourceKey?.startsWith("salary:") ? "salario" : entry.sourceKey?.startsWith("ajuste:") ? "ajuste" : "outro";
    return { kind, description: line?.name ?? entry.description.replace(/^(Produção|Ajuste) · /, ""), amount: entry.amount, taskId, projectName: entry.projectId ? projectName.get(entry.projectId) : undefined, deliveredDate: line?.deliveredDate ?? undefined, ...(line?.rateKey ? { format: RATE_LABELS[line.rateKey] } : {}) };
  }).sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (a.deliveredDate ?? "").localeCompare(b.deliveredDate ?? "") || a.description.localeCompare(b.description, "pt-BR"));
}
async function bookedFor(memberId: string, competence: string): Promise<Entry[]> {
  return (await allRows("finance_entries", "id", "producao")).map(mapEntry).filter((entry) => !entry.cancelled && entry.memberId === memberId && entry.competence === competence);
}
const adjustmentRows = (adjustments: { description: string; amount: number }[], memberId: string, competence: string, requestId: string, actor: string | null) =>
  adjustments.map((adjustment, index) => toRow({ direction: "expense", category: "producao", description: `Ajuste · ${adjustment.description}`, amount: adjustment.amount, competence, projectId: null, memberId, recurring: false, seriesId: null, sourceKey: `ajuste:${requestId}:${index}`, notes: `Combinado no fechamento de ${competence}.` }, actor));

// O mês fecha sozinho quando termina: no primeiro dia do mês seguinte o
// sistema fecha quem tem valor a receber no mês anterior. Se o servidor estiver
// fora nesse dia, fecha na próxima varredura. Devolve quem foi fechado agora.
export async function closeFinishedMonth(today: string): Promise<{ name: string; total: number }[]> {
  const competence = monthAdd(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
  const data = await loadFinanceProduction();
  const lines = productionLines(data.tasks, data.tags, data.settings, data.members, data.closings, data.entries);
  const open = teamClosingsFromLines(lines, data.entries, data.members, data.settings, competence)
    .filter((closing) => closing.total > 0 && !data.closings.some((item) => item.memberId === closing.producerId && item.competence === competence));
  // Fechamento já existente e não pago só é tocado quando alguém ajusta.
  const closed: { name: string; total: number }[] = [];
  for (const closing of open) {
    try {
      const total = await closeMonth({ memberId: closing.producerId, competence, requestId: crypto.randomUUID() }, null);
      closed.push({ name: data.members.find((member) => member.id === closing.producerId)?.name ?? "Equipe", total });
    } catch (error) {
      // Outra réplica já fechou, ou esta pessoa falhou: as outras seguem.
      if (!(error instanceof FinanceInputError)) console.error(`[fechamento] ${closing.producerId} ${competence}:`, error);
    }
  }
  return closed;
}

// Fechar o mês de uma pessoa: lança o que faltava (peças ou salário), grava os
// ajustes combinados e congela o comprovante com tudo que ficou lançado para
// ela no mês. Depois disso o mês não muda: peça aprovada atrasada vai para o
// próximo mês aberto. Sem ator, foi o fechamento automático.
async function closeMonth(body: Record<string, unknown>, actor: string | null): Promise<number> {
  const db = getSupabase();
  const memberId = uuid(body.memberId);
  const competence = String(body.competence || ""); date(`${competence}-01`);
  const requestId = uuid(body.requestId);
  const adjustments = adjustmentsOf(body.adjustments);
  const data = await loadFinanceProduction();
  const person = data.members.find((member) => member.id === memberId);
  if (!person) throw new FinanceInputError("Pessoa não encontrada.");
  const existing = data.closings.find((closing) => closing.memberId === memberId && closing.competence === competence);
  if (existing?.paidOn) throw new FinanceInputError(`O mês de ${person.name} já foi pago. O comprovante não muda mais.`);
  const lines = productionLines(data.tasks, data.tags, data.settings, data.members, data.closings, data.entries);
  const closing = teamClosingsFromLines(lines, data.entries, data.members, data.settings, competence).find((item) => item.producerId === memberId);
  const rows: ReturnType<typeof toRow>[] = [];
  if (closing?.paymentMode === "salary") {
    if (closing.pending) rows.push(toRow({ direction: "expense", category: "producao", description: `Salário fixo · ${person.name}`, amount: closing.pending, competence, projectId: null, memberId, recurring: false, seriesId: null, sourceKey: `salary:${memberId}:${competence}`, notes: `Salário mensal configurado: ${closing.salary} centavos. Complemento após despesas já registradas para esta pessoa na competência.` }, actor));
  } else if (closing) {
    for (const line of closing.lines.filter((item) => closing.pendingTaskIds.includes(item.taskId))) {
      rows.push(toRow({ direction: "expense", category: "producao", description: `Produção · ${line.name}`, amount: line.total, competence, projectId: line.projectId, memberId, recurring: false, seriesId: null, sourceKey: `production:${line.taskId}`, notes: `Base ${line.base} centavos.` }, actor));
    }
  }
  rows.push(...adjustmentRows(adjustments, memberId, competence, requestId, actor));
  if (rows.length) checked(await db.from("finance_entries").upsert(rows, { onConflict: "source_key", ignoreDuplicates: true }));

  const booked = await bookedFor(memberId, competence);
  if (!booked.length) throw new FinanceInputError(`Nada a fechar para ${person.name} em ${monthName(competence)}.`);
  const items = closingItems(booked, lines, data);
  // No salário as peças estão incluídas; por demanda, só as que foram pagas.
  // Peça sem valor fica de fora e segue para o próximo mês quando for corrigida.
  const taskIds = closing?.paymentMode === "salary" ? closing.lines.map((line) => line.taskId) : items.flatMap((item) => item.taskId ? [item.taskId] : []);
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  if (existing) {
    const updated = checked(await db.from("finance_closings").update({ lines: items, task_ids: taskIds, total }).eq("id", existing.id).is("paid_on", null).select("id"));
    if (!updated?.length) throw new FinanceInputError(`O mês de ${person.name} foi pago enquanto você ajustava. Atualize a página.`);
    return total;
  }
  const inserted = await db.from("finance_closings").insert({ member_id: memberId, competence, total, lines: items, task_ids: taskIds, closed_by: actor }).select("*");
  if (inserted.error?.code === "23505") throw new FinanceInputError(`O mês de ${person.name} já foi fechado.`);
  const [row] = checked(inserted) ?? [];
  await createNotifications([{ recipientMemberId: memberId, actorMemberId: actor ?? undefined, type: "finance_closing",
    title: `Seu fechamento de ${monthName(competence)} está pronto`, body: `${brl(total)}. O comprovante está em Meu financeiro.`,
    actionUrl: "/meu-financeiro", dedupeKey: `closing:${row?.id ?? `${memberId}:${competence}`}` }]);
  return total;
}

// Mês fechado e não pago: entram os ajustes combinados e as peças do mês que
// ficaram prontas depois (formato corrigido, por exemplo). Depois de pago, não
// muda mais.
async function adjustClosing(body: Record<string, unknown>, actor: string) {
  const closing = await getClosing(uuid(body.closingId));
  if (!closing) throw new FinanceInputError("Fechamento não encontrado.");
  await closeMonth({ ...body, memberId: closing.memberId, competence: closing.competence }, actor);
}

// ---------- Nota fiscal do fechamento ----------
// Área privada: o arquivo só abre por link temporário gerado aqui.
const INVOICE_BUCKET = "notas-fiscais";
const INVOICE_TYPES: Record<string, string> = { "application/pdf": "pdf", "application/xml": "xml", "text/xml": "xml", "image/png": "png", "image/jpeg": "jpg" };
export const MAX_INVOICE_BYTES = 10 * 1024 * 1024;

export async function getClosing(id: string): Promise<Closing | null> {
  const row = checked(await getSupabase().from("finance_closings").select("*").eq("id", id).maybeSingle());
  return row ? mapClosing(row) : null;
}

export async function attachInvoice(closing: Closing, file: File, actorId: string): Promise<void> {
  const mime = file.type.split(";")[0].trim().toLowerCase();
  const extension = INVOICE_TYPES[mime] ?? (/\.xml$/i.test(file.name) ? "xml" : undefined);
  if (!extension) throw new FinanceInputError("Envie a nota em PDF, XML, PNG ou JPG.");
  if (!file.size || file.size > MAX_INVOICE_BYTES) throw new FinanceInputError("A nota precisa ter até 10MB.");
  const db = getSupabase();
  const path = `${closing.memberId}/${closing.competence}-${closing.number}-${crypto.randomUUID()}.${extension}`;
  const { error } = await db.storage.from(INVOICE_BUCKET).upload(path, file, { contentType: extension === "xml" ? "application/xml" : mime });
  if (error) throw new Error(error.message);
  const previous = checked(await db.from("finance_closings").select("invoice_path").eq("id", closing.id).maybeSingle()) as { invoice_path: string | null } | null;
  checked(await db.from("finance_closings").update({ invoice_path: path, invoice_name: file.name.slice(0, 200) || `nota.${extension}`, invoice_uploaded_at: new Date().toISOString() }).eq("id", closing.id));
  // Trocar a nota não deixa a antiga perdida na área privada.
  if (previous?.invoice_path) await db.storage.from(INVOICE_BUCKET).remove([previous.invoice_path]);
  const members = await listMembers();
  const person = members.find((member) => member.id === closing.memberId);
  await createNotifications(members.filter((member) => member.role === "dono" && member.active && member.id !== actorId).map((dono) => ({
    recipientMemberId: dono.id, actorMemberId: actorId, type: "finance_closing" as const,
    title: `Nota fiscal recebida · ${person?.name ?? "Equipe"}`, body: `${monthName(closing.competence)} · ${brl(closing.total)}`,
    actionUrl: `/financeiro?aba=equipe&mes=${closing.competence}&pessoa=${closing.memberId}`, dedupeKey: `invoice:${path}:${dono.id}`,
  })));
}

export async function invoiceLink(closing: Closing): Promise<string | null> {
  const row = checked(await getSupabase().from("finance_closings").select("invoice_path").eq("id", closing.id).maybeSingle()) as { invoice_path: string | null } | null;
  if (!row?.invoice_path) return null;
  const { data, error } = await getSupabase().storage.from(INVOICE_BUCKET).createSignedUrl(row.invoice_path, 300);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

// Preferences and numerical settings share the existing audited JSON row.
// The timestamp comparison prevents silently overwriting another owner's save.
async function updatePreferences(actor: string, change: (settings: Settings) => Settings) {
  const db = getSupabase();
  const row = checked(await db.from("finance_settings").select("data,updated_at").eq("id", true).maybeSingle());
  const current = readSettings(row);
  const values = { data: change(current), updated_by: actor, updated_at: new Date().toISOString() };
  if (row?.updated_at) {
    const updated = checked(await db.from("finance_settings").update(values).eq("id", true).eq("updated_at", row.updated_at).select("id"));
    if (!updated?.length) throw new FinanceInputError("O financeiro foi atualizado em outra sessão. Atualize a página e tente novamente.");
  } else checked(await db.from("finance_settings").upsert({ id: true, ...values }));
  return values.data;
}
