// A leitura de um mês de conversas: o que só dá para saber lendo o texto (o que foi venda,
// quanto valeu, como cada pessoa atendeu). Ela chega pronta, fica guardada junto do
// atendimento e vale até o dia em que foi feita. Dali em diante conta o que vier do Tintim.

import { shiftDay, type DashboardPeriod } from "../dashboard-period";
import type { TrafficSales } from "../results/traffic";
import type { StoredAttendance } from "./analysis";
import type { EvidenceFile } from "./evidence";
import type { ServiceClient, ServiceContact } from "./report";
import type { ServiceReview } from "./review";

export type MonthReading = {
  projectId: string;
  /** "2026-12" */
  month: string;
  readAt: string;
  review: ServiceReview;
  /** Os contatos com o código do Tintim, para casar com os que chegam ao vivo. */
  contacts: ServiceContact[];
  /** Ausente quando o cliente não anuncia. */
  sales?: TrafficSales;
  /** Contatos que a leitura viu que não são clientes: fornecedor, equipe, engano. */
  ignore?: string[];
};
export type ReadingFile = MonthReading & { evidence: EvidenceFile & { leads: Record<string, string> } };

/** Confere o arquivo antes de guardar. Nulo quando não é a leitura deste projeto. */
export function checkReading(value: unknown, projectId: string): ReadingFile | null {
  const file = value as Partial<ReadingFile> | null;
  const review = file?.review;
  const evidence = file?.evidence;
  const ok =
    file?.projectId === projectId &&
    typeof file.month === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(file.month) &&
    typeof file.readAt === "string" && !Number.isNaN(Date.parse(file.readAt)) &&
    typeof review?.read === "number" && typeof review.grade === "number" && !!review.sales && !!review.care &&
    [review.criteria, review.sellers, review.lost, review.missing, review.praise].every(Array.isArray) &&
    Array.isArray(file.contacts) && file.contacts.every((contact) => typeof contact?.id === "string" && Array.isArray(contact.items)) &&
    (file.ignore === undefined || (Array.isArray(file.ignore) && file.ignore.every((id) => typeof id === "string"))) &&
    Array.isArray(evidence?.cases) && !!evidence.leads &&
    evidence.summary?.month === file.month && evidence.summary.readAt === file.readAt;
  return ok ? (file as ReadingFile) : null;
}

/** O período pega o mês inteiro, ou tudo o que já passou dele? A nota e os motivos são do mês todo. */
export function coversMonth(period: DashboardPeriod | undefined, month: string, today: string): boolean {
  const range = period?.range;
  const last = shiftDay(`${shiftDay(`${month}-28`, 4).slice(0, 7)}-01`, -1);
  return !!range && range.from === `${month}-01` && range.to <= last && range.to >= (today < last ? today : last);
}

const start = (item: StoredAttendance) => Date.parse(item.startedAt);

/** Troca, em cada contato lido, a medida das mensagens pela da leitura. Quem comprou no Tintim continua valendo ao vivo. */
export function applyReading(live: ServiceContact[], reading: Pick<MonthReading, "month" | "readAt" | "contacts">, sale: ServiceClient["sale"] = "conversa"): ServiceContact[] {
  const from = Date.parse(`${reading.month}-01T00:00:00-03:00`);
  const read = new Map(reading.contacts.map((contact) => [contact.id, contact]));
  return live.map((contact) => {
    const known = read.get(contact.id);
    if (!known) return contact;
    const now = new Map(contact.items.map((item) => [start(item), item]));
    const kept = known.items.filter((item) => start(item) >= from).map((item) => {
      // A conversa continuou depois da leitura: a espera e as mensagens são as de agora.
      const later = now.get(start(item));
      // Onde a venda vem do Tintim, as frases da equipe não servem para achar venda nova.
      const same = later && later.messages > item.messages
        ? { ...later, seller: item.seller ?? later.seller, found: item.seller ? item.found : undefined, sold: item.sold || (sale === "conversa" && later.sold) } : item;
      return { ...same, read: true, conversationId: contact.id };
    });
    const until = Math.max(Date.parse(reading.readAt), ...kept.map(start));
    return {
      ...contact, cents: known.cents, priced: known.priced,
      items: [...contact.items.filter((item) => start(item) < from), ...kept, ...contact.items.filter((item) => start(item) > until)],
    };
  });
}
