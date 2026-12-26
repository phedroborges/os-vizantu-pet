import type { ServiceReport } from "@/lib/service/analysis";

/** Números inventados: a prévia não guarda conversa nem avaliação de gente real. */
export const demoService: ServiceReport = {
  period: "Dezembro de 2026",
  conversations: 214,
  others: 3,
  hours: { 1: [480, 1080], 2: [480, 1080], 3: [480, 1080], 4: [480, 1080], 5: [480, 1080], 6: [480, 720], "2026-12-25": null },
  sale: "conversa",
  summary: {
    attendances: 168, reactions: 31, outbound: 24, messages: 2380, clientMessages: 1190, introduced: 129,
    sold: 41, unmarkedSales: 6, unanswered: 9, duration: 27, firstReply: 3.5, laterReplies: 1.9, quick: 0.62,
    speed: [
      { label: "1ª resposta", typical: 3.5, slowest: 96, count: 165 },
      { label: "2ª resposta", typical: 2.2, slowest: 41, count: 140 },
      { label: "3ª resposta", typical: 1.6, slowest: 38, count: 112 },
      { label: "4ª resposta", typical: 1.4, slowest: 52, count: 90 },
      { label: "5ª resposta", typical: 1.8, slowest: 33, count: 66 },
      { label: "Da 6ª até o fim", typical: 2.6, slowest: 124, count: 171 },
    ],
    sellers: [
      { name: "Bruna Exemplo", attendances: 61, firstReply: 1.8, laterReplies: 1.3, led: 44, sold: 21, unmarkedSales: 1, unanswered: 1 },
      { name: "Caio Exemplo", attendances: 43, firstReply: 6.4, laterReplies: 2.9, led: 15, sold: 9, unmarkedSales: 2, unanswered: 2 },
      { name: "Lia Exemplo", attendances: 25, firstReply: 2.7, laterReplies: 1.7, led: 13, sold: 7, unmarkedSales: 0, unanswered: 1 },
      { name: null, attendances: 39, firstReply: 5.1, laterReplies: 2.4, led: 8, sold: 4, unmarkedSales: 3, unanswered: 5 },
    ],
  },
  weeks: [
    { label: "30 nov a 6 dez", conversations: 48, ads: 15, sold: 7, service: { attendances: 36, messages: 510, firstReply: 5.2, laterReplies: 2.6, quick: 0.47, introduced: 21, sold: 7, unanswered: 4 } },
    { label: "7 a 13 dez", conversations: 53, ads: 19, sold: 9, service: { attendances: 41, messages: 575, firstReply: 4.1, laterReplies: 2.1, quick: 0.58, introduced: 30, sold: 9, unanswered: 2 } },
    { label: "14 a 20 dez", conversations: 57, ads: 24, sold: 12, service: { attendances: 46, messages: 662, firstReply: 3.2, laterReplies: 1.8, quick: 0.67, introduced: 38, sold: 12, unanswered: 2 } },
    { label: "21 a 26 dez (6 dias)", conversations: 56, ads: 24, sold: 13, service: { attendances: 45, messages: 633, firstReply: 2.4, laterReplies: 1.5, quick: 0.73, introduced: 40, sold: 13, unanswered: 1 } },
  ],
  before: { conversations: 49, ads: 20, sold: 10, service: { attendances: 40, messages: 560, firstReply: 3.3, laterReplies: 1.8, quick: 0.66, introduced: 33, sold: 10, unanswered: 2 } },
  flows: [
    { channel: "meta_ads", door: "whatsapp", status: "ganho", count: 12 },
    { channel: "meta_ads", door: "whatsapp", status: "aberto", count: 48 },
    { channel: "meta_ads", door: "whatsapp", status: "perdido", count: 5 },
    { channel: "google_ads", door: "whatsapp", status: "ganho", count: 3 },
    { channel: "google_ads", door: "whatsapp", status: "aberto", count: 14 },
    { channel: "direto", door: "whatsapp", status: "ganho", count: 26 },
    { channel: "direto", door: "whatsapp", status: "aberto", count: 102 },
    { channel: "direto", door: "whatsapp", status: "perdido", count: 4 },
  ],
  clients: { quietDays: 15, active: 96, quiet: 71, quietBuyers: 12, since: "Desde 1 de novembro" },
};
