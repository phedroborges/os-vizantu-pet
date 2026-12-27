import { describe, expect, it } from "vitest";
import { paymentSignal, redactMessage, summarizeEvidence, topics, type EvidenceCase } from "@/lib/service/evidence";
import { monthlyBrief } from "@/lib/results/monthly-brief";
import type { ServiceReview } from "@/lib/service/review";
import type { TrafficMonth } from "@/lib/results/traffic";

const store = (text: string) => ({ text, fromMe: true });
const customer = (text: string) => ({ text, fromMe: false });
describe("provas de atendimento", () => {
  it("oferta não comprova pagamento e cancelamento desfaz o sinal", () => {
    expect(paymentSignal([customer("Qual a forma de pagamento?")])).toBeUndefined();
    expect(paymentSignal([store("Qual a forma de pagamento?")])).toBe("Forma de pagamento enviada");
    expect(paymentSignal([store("Nosso Pix"), customer("Fiz o Pix")])).toBe("Pagamento mencionado como feito");
    expect(paymentSignal([store("Nosso Pix"), customer("Desisti")])).toBeUndefined();
    expect(paymentSignal([customer("não paguei")])).toBeUndefined();
    expect(paymentSignal([customer("Paguei?")])).toBeUndefined();
  });
  it("preserva temas diferentes, sem confundir vacina e consulta", () => {
    expect(topics("Ração, coleira e remédio. Quanto é a consulta?")).toEqual([
      "Ração e alimentação",
      "Acessórios",
      "Medicamentos",
      "Consultas",
    ]);
    expect(topics("vacinação")).toEqual(["Vacinas"]);
    expect(topics("audioMessage")).toEqual([]);
  });
  it("oculta dados financeiros, links, telefone e endereço", () => {
    for (const text of [
      "(62) 00000-0000",
      "minha@loja.test",
      "Rua Exemplo, 123",
      "chave pix",
      "https://exemplo.test",
      "123.456.789-00",
    ])
      expect(redactMessage(text)).not.toContain(text);
    expect(redactMessage("audioMessage")).toBe("[Áudio]");
  });
  it("conta assuntos e leads uma vez por contato e preserva a quantidade de pedidos", () => {
    const item = { contact: "c1", categories: ["Acessórios"], sold: true, marked: false } as EvidenceCase;
    const data = summarizeEvidence(
      [item, item, { ...item, contact: "c2", sold: false, payment: "oferta", categories: [] }],
      "2026-12",
      "vigente",
    );
    expect(data).toMatchObject({ identified: 1, unmarked: 2, leads: 1, conversations: 2, payments: 1 });
    expect(data.categories[0].count).toBe(1);
  });
  it("a versão para o cliente inclui apenas a seção escolhida e não leva provas internas", () => {
    const r = {
      grade: 6,
      criteria: [],
      lost: [],
      sellers: [],
      care: {},
      evidence: { month: "2026-12", readAt: "vigente", leads: "PRIVADO" },
      praise: [{ quote: "PRIVADO" }],
    } as unknown as ServiceReview;
    const t = { days: "1 a 26 de dezembro" } as TrafficMonth;
    const team = monthlyBrief("p", r, t, "equipe");
    expect(JSON.stringify(team)).not.toContain("PRIVADO");
    expect(team.report.sections.map((x) => x.title)).toContain("A equipe");
    expect(team.report.sections.map((x) => x.title)).not.toContain("Campanhas");
  });
});
