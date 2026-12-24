import type { Member, Project, Tag, Task } from "../types";

export const CATEGORIES = {
  servicos: "Serviços recorrentes", campanha: "Campanha / receita avulsa", outras_receitas: "Outras receitas",
  producao: "Produção da equipe", operacional: "Operacional", ferramentas: "Ferramentas", marketing: "Aquisição / marketing",
  prolabore: "Pró-labore", impostos: "Impostos pagos", retiradas: "Distribuição de lucros / retiradas", outros_custos: "Outros custos",
} as const;
export type Category = keyof typeof CATEGORIES;
export type Entry = {
  id: string; direction: "income" | "expense"; category: Category; description: string;
  amount: number; competence: string; projectId: string | null;
  memberId: string | null; recurring: boolean; seriesId: string | null;
  sourceKey: string | null; cancelled: boolean; notes: string; createdAt: string;
};
export type RateKey = "reels" | "estatico" | "carrossel" | "manual" | "canva";
export const RATE_LABELS: Record<RateKey, string> = { reels: "Reels", estatico: "Estático", carrossel: "Carrossel", manual: "Manual de marca", canva: "Apresentação" };
export const RATE_DETAILS: Partial<Record<RateKey, string>> = { estatico: "Feed ou story", carrossel: "Até 8 cards", canva: "Animada, até 15 slides" };
export type CompensationRule = { memberId: string; fromMonth: string; mode: "demand" | "salary" | "none"; salary: number };
export type Settings = {
  taxRate: number | null; taxRegime: string; targetMargin: number;
  deadlineMode: "calendar" | "business"; penaltyMode: "both" | "either";
  soloDays: number; packageDays: number;
  // Percentual aplicado a cada 12 meses de contrato. É uma taxa fixa, não um índice.
  annualAdjustment: number;
  rates: Record<RateKey, { unit: number; pack: number | null }>; extraCard: number;
  compensationRules?: CompensationRule[];
  importedContractIds?: string[];
  excludedContractIds?: string[];
};
export const DEFAULT_SETTINGS: Settings = {
  // 6% sobre o faturamento, informado pela Vizantu. Alíquota efetiva: não há
  // apuração de Simples nem envio fiscal aqui.
  taxRate: 6, taxRegime: "", targetMargin: 30,
  deadlineMode: "calendar", penaltyMode: "both", soloDays: 1, packageDays: 3, extraCard: 2000, annualAdjustment: 0,
  rates: { reels: { unit: 7000, pack: 28000 }, estatico: { unit: 5000, pack: 20000 }, carrossel: { unit: 10000, pack: 40000 }, manual: { unit: 35000, pack: null }, canva: { unit: 30000, pack: null } },
};
// Quem recebe por produção. O estratégico (social media, gestor) tem salário
// fechado e não entra no Financeiro.
export const CARGOS_QUE_PRODUZEM = ["diretor_criativo"] as const;

// Um item do comprovante, gravado como estava no dia do fechamento.
export type ClosingLine = { kind: "peca" | "salario" | "ajuste" | "outro"; description: string; amount: number; taskId?: string; projectName?: string; deliveredDate?: string; format?: string };
export type Closing = {
  id: string; number: number; memberId: string; competence: string; total: number; lines: ClosingLine[]; taskIds: string[];
  closedAt: string; closedBy: string | null; paidOn: string | null; invoiceName: string | null; invoiceUploadedAt: string | null;
};
/** O que a produção da equipe precisa para calcular e fechar o mês. */
export type FinanceData = {
  closings: Closing[];
  entries: Entry[]; settings: Settings;
  projects: Project[]; members: Member[]; tasks: Task[]; tags: Tag[];
};
export type EntryInput = Omit<Entry, "id" | "createdAt" | "cancelled">;
