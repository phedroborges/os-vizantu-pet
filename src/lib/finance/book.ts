// Quanto a Vizantu tem de contrato em cada mês.
//
// O valor sai do contrato assinado, sem ninguém digitar nada no Financeiro. O
// contrato mensal continua contando depois do prazo, mês a mês, até alguém
// encerrar: cliente que segue pagando não some da conta. Não é fluxo de caixa: vencimento e pagamento ficam no Asaas.

import { contractFigures, keepsGoing, valueAt } from "../contract-client";
import { contractTemplate } from "../contract-templates";
import type { Contract, Project } from "../types";
import { contractEntries, monthAdd } from "./calculations";
import type { Entry, Settings } from "./types";

export type BookData = { contracts: Contract[]; projects: Project[]; entries: Entry[]; settings: Settings };

export type BookRow = {
  key: string;
  projectId: string;
  /** Nome do serviço, ou a descrição do que foi lançado à mão. */
  service: string;
  contractId?: string;
  /** Centavos neste mês. */
  amount: number;
  /** Já assinado para este mês. Falso quando o contrato só segue mês a mês. */
  secured: boolean;
  /** Parcela de projeto fechado: a segunda de três. */
  part?: { number: number; of: number };
  /** Dia em que o prazo (ou o prazo mínimo) termina. */
  ends?: string;
  openEnded?: boolean;
  closedOn?: string;
  /** Cadastrado à mão antes dos contratos: o lançamento por onde parar de contar. */
  entryId?: string;
};
export type BookMonth = {
  month: string;
  /** Mensalidades, da maior para a menor. */
  rows: BookRow[];
  total: number;
  secured: number;
  /** Projeto fechado e valor avulso: fora do valor mensal. */
  extras: BookRow[];
  extraTotal: number;
};

const LONGEST = 120;
const sum = (rows: { amount: number }[]) => rows.reduce((total, row) => total + row.amount, 0);
const stripPart = (description: string) => description.replace(/ · \d+\/\d+$/, "");

/** Último dia em que o contrato valeu, quando ele foi encerrado. */
export const closedOn = (contract: Pick<Contract, "status" | "fields" | "updatedAt">) =>
  contract.status === "encerrado" ? contract.fields.encerrado_em || contract.updatedAt.slice(0, 10) : undefined;

const inForce = (contract: Contract) => contract.status === "assinado" || contract.status === "encerrado";

function contractRows(contract: Contract, data: BookData, stored: Map<string, Entry>): Map<string, BookRow> {
  const rows = new Map<string, BookRow>();
  const signed = { ...contract, status: "assinado" as const };
  const parcels = contractEntries(signed, data.settings).entries;
  if (!parcels.length) return rows;
  const openEnded = keepsGoing(contract);
  const project = !openEnded;
  // Passado o prazo, vale o último valor; no valor fixo, o reajuste anual segue contando.
  const later = !openEnded ? [] : contract.paymentStructure === "escalonado" ? [] : contractEntries({ ...signed, fields: { ...contract.fields, vigencia_meses: String(LONGEST) } }, data.settings).entries;
  const start = contract.fields.vigencia_inicio;
  const last = closedOn(contract);
  for (let i = 0; i < (openEnded ? LONGEST : parcels.length); i++) {
    // Cada mensalidade cobre o mês que começa neste dia.
    if (last && monthAdd(start, i) >= last) break;
    const kept = stored.get(`contract:${contract.id}:${i}`);
    if (kept?.cancelled) continue;
    const month = kept?.competence ?? monthAdd(start, i).slice(0, 7);
    const amount = (project ? undefined : valueAt(contract.fields, month)?.cents) ?? kept?.amount ?? (parcels[i] ?? later[i] ?? parcels.at(-1)!).amount;
    rows.set(month, {
      key: contract.id, contractId: contract.id, projectId: contract.projectId!, amount: amount + (rows.get(month)?.amount ?? 0),
      service: contractTemplate(contract.templateId)?.label || contract.title, secured: i < parcels.length, openEnded, closedOn: last,
      ends: project ? undefined : contractFigures(contract).end, part: project ? { number: i + 1, of: parcels.length } : undefined,
    });
  }
  return rows;
}

function readBook(data: BookData) {
  const stored = new Map(data.entries.flatMap((entry) => (entry.sourceKey ? [[entry.sourceKey, entry] as const] : [])));
  const excluded = new Set(data.settings.excludedContractIds);
  const contracts = data.contracts.filter((contract) => inForce(contract) && contract.projectId && !excluded.has(contract.id)).map((contract) => ({ contract, rows: contractRows(contract, data, stored) }));
  const manual = data.entries.filter((entry) => entry.direction === "income" && !entry.cancelled && entry.projectId && !entry.sourceKey?.startsWith("contract:"));
  return { contracts, manual };
}

export function contractBook(data: BookData, months: string[]): BookMonth[] {
  const { contracts, manual } = readBook(data);
  return months.map((month) => {
    const rows: BookRow[] = [];
    const extras: BookRow[] = [];
    for (const { contract, rows: byMonth } of contracts) {
      const row = byMonth.get(month);
      if (row) (contract.paymentStructure === "projeto" ? extras : rows).push(row);
    }
    // O que foi cadastrado à mão antes dos contratos continua valendo, menos
    // para o cliente que já tem contrato: contar os dois dobraria o valor.
    const covered = new Set(rows.map((row) => row.projectId));
    for (const entry of manual) {
      if (entry.competence !== month || (entry.recurring && covered.has(entry.projectId!))) continue;
      (entry.recurring ? rows : extras).push({ key: entry.seriesId || entry.id, projectId: entry.projectId!, service: stripPart(entry.description), amount: entry.amount, secured: true, entryId: entry.id });
    }
    rows.sort((a, b) => b.amount - a.amount);
    extras.sort((a, b) => b.amount - a.amount);
    return { month, rows, extras, total: sum(rows), secured: sum(rows.filter((row) => row.secured)), extraTotal: sum(extras) };
  });
}

/** Quem entrou e quem saiu de um mês para o outro, por cliente. */
export function bookMoves(previous: BookMonth, current: BookMonth) {
  const before = new Set(previous.rows.map((row) => row.projectId));
  const now = new Set(current.rows.map((row) => row.projectId));
  return { joined: new Set([...now].filter((id) => !before.has(id))), left: previous.rows.filter((row) => !now.has(row.projectId)) };
}

export type BookIssue = { kind: "incompleto" | "dois" | "fora"; id: string; projectId?: string; name: string };

/** O que ficou fora da conta e por quê: nada some em silêncio. */
export function bookIssues(data: BookData, today: string): BookIssue[] {
  const issues: BookIssue[] = [];
  for (const contract of data.contracts) {
    if (contract.status !== "assinado") continue;
    const base = { id: contract.id, projectId: contract.projectId, name: contract.title };
    if (data.settings.excludedContractIds?.includes(contract.id)) issues.push({ ...base, kind: "fora" });
    else if (!contractEntries(contract, data.settings).entries.length) issues.push({ ...base, kind: "incompleto" });
    // Renovou com um contrato novo e deixou o antigo aberto: os dois somariam.
    else if (keepsGoing(contract) && contractFigures(contract).end <= today && data.contracts.some((other) => other.id !== contract.id && other.status === "assinado" && keepsGoing(other) && other.projectId === contract.projectId && other.fields.vigencia_inicio > contract.fields.vigencia_inicio)) issues.push({ ...base, kind: "dois" });
  }
  return issues;
}
