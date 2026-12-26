// O que a IA descobre lendo as conversas do mês. Os critérios estão em
// criterios-atendimento.md. Ela decide sozinha o que foi venda, e nada muda no Tintim.

/** De quantas conversas em que o critério cabia, em quantas ele foi cumprido. */
export type Criterion = { label: string; met: number; of: number };
export type SellerCard = {
  /** Nulo: atendimentos em que ninguém se apresentou. */
  name: string | null;
  /** De 0 a 10. Na tela vira estrela: metade da nota. */
  grade: number;
  conversations: number; sales: number; cents: number;
  /** Uma frase sobre a pessoa. */
  about: string;
  /** Quatro pontos, o que faz bem e o que falta. */
  points: { good: boolean; text: string }[];
};
/** Um pedaço de conversa, sem nome de cliente. */
export type Talk = { title: string; lines: { from: "cliente" | "loja"; text: string }[]; /** No que deu. */ end?: string };
export type LostReason = { label: string; count: number; /** Um caso real. */ quote?: string; /** O que fazer. */ fix?: string };
export type ServiceReview = {
  /** Conversas do mês, todas lidas. */
  read: number;
  /** `priced`: vendas com valor na conversa. `again`: quem comprou mais de uma vez. */
  sales: { count: number; priced: number; cents: number; buyers: number; again: number };
  evaluated: number;
  /** Conversas que não deu para avaliar: só áudio ou soltas demais. */
  noContext: number;
  grade: number;
  criteria: Criterion[];
  sellers: SellerCard[];
  /** Quem tem menos conversas avaliadas que isto não concorre ao melhor do mês. */
  least: number;
  praise: { seller: string | null; quote: string; why: string }[];
  lost: LostReason[];
  missing: { product: string; count: number }[];
  care: { unanswered: number; calledBack: number; forgotten: number; promises: number; broken: number; complaints: number; solved: number; examples: { label: string; quote: string }[] };
  /** Só para cliente pet. */
  pet?: { consults: number; consultCents: number; emergencies: number; sentToVet: number; examples: Talk[] };
};

/** O melhor do mês sai da nota do conjunto, só entre quem se apresentou e atendeu o mínimo. */
export const bestSeller = ({ sellers, least }: Pick<ServiceReview, "sellers" | "least">): SellerCard | undefined =>
  sellers.filter((seller) => seller.name && seller.conversations >= least).sort((a, b) => b.grade - a.grade || b.conversations - a.conversations)[0];

/** De 1 a 5, com uma casa: arredondar para meia estrela deixava a equipe toda igual. */
export const stars = (grade: number) => Math.min(5, Math.max(1, Math.round(grade * 5) / 10));
