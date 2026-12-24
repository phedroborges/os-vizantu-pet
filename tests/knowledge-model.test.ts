import { describe, expect, it } from "vitest";
import { buildBrief, clientAnswers, latestApproved, parseDoc, parseLearning, redact, searchBase, suggestionsFromReviews, type ClientFacts, type Learning, type ReviewEvent } from "../src/lib/knowledge/model";
import { knowledgeData } from "../src/lib/knowledge/view";
import { composeReason } from "../src/lib/review-reasons";
import type { KnowledgeDoc, Project, ProjectProfile } from "../src/lib/types";

const doc = (topic: string, title: string, content: string, shared = true): KnowledgeDoc => ({ id: title, title, content, topic, shared, area: "vizantu", createdAt: "", updatedAt: "" });
const learning = (text: string, patch: Partial<Learning> = {}): Learning => ({ id: text, text, area: "cliente", projectId: "a", status: "valendo", source: "equipe", origin: "", createdAt: "", ...patch });
const client: ClientFacts = {
  project: { id: "a", name: "Casa A", client: "Casa A" },
  profile: { oQueFaz: "Banho e tosa. Fale no (62) 99999-1234.", naoPodeFalar: "Não prometer cura.", perfilDoCliente: "Cliente difícil", contasFerramentas: "login admin", verbaAnuncio: "R$ 3.000 por mês" },
  timeline: [], approved: [{ title: "Dia do banho", format: "Reels", date: "" }],
};
const docs = [doc("nunca", "Nunca", "Não inventar preço."), doc("formatos", "Padrão de Reels", "Uma ideia por vídeo."), doc("formatos", "Padrão de carrossel", "Capa curta."), doc("processos", "Gravação", "Levar bateria."), doc("escrita", "Rascunho", "segredo do dono", false)];

describe("o que a IA recebe", () => {
  const brief = buildBrief({ client, docs, learnings: [learning("Capa sem texto"), learning("Outro cliente", { projectId: "b" }), learning("Ainda não vale", { status: "pendente" })], format: "Reels", today: "2026-12-24" });
  it("abre pelas proibições e traz só o formato pedido", () => {
    expect(brief.sections[0].text).toContain("Não prometer cura.");
    expect(brief.sections[0].text).toContain("Não inventar preço.");
    expect(brief.text).toContain("Uma ideia por vídeo.");
    expect(brief.text).not.toContain("Capa curta.");
    expect(buildBrief({ client, docs, learnings: [], format: "Stories", today: "2026-12-24" }).text).toContain("Capa curta.");
  });
  it("leva o passo a passo do formato e os que valem para todos", () => {
    const steps = [doc("passos", "Como criar uma legenda", "Abra pelo tutor."), doc("passos", "Roteiro de Reels", "Divida em cenas."), doc("passos", "Montar um carrossel", "Capa por último."), doc("passos", "A história do cliente", "Pergunte a origem.")];
    const text = (format: string) => buildBrief({ client, docs: steps, learnings: [], format, today: "2026-12-24" }).text;
    for (const step of ["Abra pelo tutor.", "Divida em cenas.", "Pergunte a origem."]) expect(text("Reels")).toContain(step);
    expect(text("Reels")).not.toContain("Capa por último.");
    expect(text("Stories")).toContain("Pergunte a origem.");
    expect(text("Stories")).not.toContain("Divida em cenas.");
    expect(text("")).toContain("Capa por último.");
  });
  it("não leva o que é interno, pessoal, de outro cliente ou ainda não aprovado", () => {
    for (const secret of ["Cliente difícil", "login admin", "R$ 3.000", "99999-1234", "segredo do dono", "Levar bateria", "Outro cliente", "Ainda não vale"]) expect(brief.text, secret).not.toContain(secret);
    expect(brief.text).toContain("Capa sem texto");
    expect(brief.text).toContain("Dia do banho (Reels)");
  });
  it("diz o que falta saber", () => {
    const { answers, missing, total } = clientAnswers(client.profile);
    expect(answers).toHaveLength(2);
    expect(missing).toHaveLength(total - 2);
    expect(brief.text).toContain(`- ${missing[0]}`);
  });
  it("esconde documento, contato e senha, e deixa preço e data em paz", () => {
    const text = redact("CPF 123.456.789-09, CNPJ 12.345.678/0001-95, a@b.com, +55 62 99999-1234, senha: gato123. Custa R$ 1.800,00 em 24/12/2026, das 08:00 às 18:00.");
    expect(text).not.toMatch(/123\.456|0001-95|a@b|99999|gato123/);
    expect(text).toContain("R$ 1.800,00 em 24/12/2026, das 08:00 às 18:00");
  });
  it("a busca acha processo, e nunca documento fechado", () => {
    const base = { docs, learnings: [learning("Capa sem texto")], clients: [client] };
    expect(searchBase("bateria da gravação", base)[0].title).toBe("Gravação");
    expect(searchBase("segredo", base)).toEqual([]);
    expect(searchBase("capa", base).map((item) => item.title)).toContain("Aprendizado: Casa A");
  });
  it("não repete o mesmo aprovado", () => {
    const task = (name: string, updatedAt: string, status = "aprovado") => ({ name, updatedAt, status, formatTagIds: ["r"] }) as never;
    expect(latestApproved([task("A · Banho", "2026-01-01"), task("A · Banho", "2026-02-01"), task("A · Tosa", "2026-03-01"), task("A · Rascunho", "2026-04-01", "rascunho")], [{ id: "r", label: "Reels" }])).toEqual([{ title: "Tosa", format: "Reels", date: "2026-03-01" }, { title: "Banho", format: "Reels", date: "2026-02-01" }]);
  });
});

describe("o que o sistema percebe nas aprovações", () => {
  const event = (taskId: string, comment: string, patch: Partial<ReviewEvent> = {}): ReviewEvent => ({ taskId, taskName: `Peça ${taskId}`, projectId: "a", action: "changes_requested", comment, createdAt: `2026-12-${10 + Number(taskId)}`, ...patch });
  const long = composeReason(["Vídeo muito longo"], "corta a entrada");
  it("um ajuste isolado não vira regra; o mesmo motivo em dois conteúdos vira", () => {
    expect(suggestionsFromReviews([event("1", long)], [])).toEqual([]);
    expect(suggestionsFromReviews([event("1", long), event("1", long)], [])).toEqual([]);
    expect(suggestionsFromReviews([event("1", long), event("2", long, { projectId: "b" })], [])).toEqual([]);
    const [found, ...rest] = suggestionsFromReviews([event("1", long), event("2", long), event("3", long)], []);
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ text: "Fazer vídeos mais curtos.", projectId: "a", status: "pendente", origin: "Pediu em 3 conteúdos: Peça 3, Peça 2, Peça 1" });
  });
  it("a reprovação com motivo escrito usa as palavras do cliente, sem o motivo pronto", () => {
    const [found] = suggestionsFromReviews([event("1", composeReason(["Prefiro outro tema"], "não vendemos mais ração"), { action: "rejected" })], []);
    expect(found.text).toBe("Não vendemos mais ração");
    expect(suggestionsFromReviews([event("1", "Prefiro outro tema", { action: "rejected" })], [])).toEqual([]);
  });
  it("o que já foi decidido não volta", () => {
    const events = [event("1", long), event("2", long)];
    const [found] = suggestionsFromReviews(events, []);
    expect(suggestionsFromReviews(events, [{ ...found, status: "recusado" }])).toEqual([]);
  });
});

describe("quem vê o quê na tela", () => {
  const input = {
    docs, events: [], formats: [], profiles: [{ projectId: "a", ...client.profile } as ProjectProfile], projects: [{ id: "a", name: "Casa A" } as Project],
    learnings: [learning("vale"), learning("minha", { status: "pendente", createdBy: "eu" }), learning("de outro", { status: "pendente", createdBy: "x" }), learning("não vejo", { projectId: "b" }), learning("recusada", { status: "recusado" })],
  };
  it("a equipe lê o liberado e só acompanha as próprias sugestões", () => {
    const team = knowledgeData({ ...input, userId: "eu", canEdit: false });
    expect(team.docs.some((item) => !item.shared)).toBe(false);
    expect(team.learnings.map((item) => item.text)).toEqual(["vale", "minha"]);
    expect(team.clients).toMatchObject([{ id: "a", answered: 2 }]);
  });
  it("o dono vê as filas de todos", () => {
    const owner = knowledgeData({ ...input, userId: "dono", canEdit: true });
    expect(owner.docs).toHaveLength(docs.length);
    expect(owner.learnings.map((item) => item.text)).toEqual(["vale", "minha", "de outro"]);
  });
});

it("recusa entrada inválida com texto que a pessoa entende", () => {
  expect(() => parseLearning({ text: " ", area: "pet" })).toThrow("Escreva");
  expect(() => parseLearning({ text: "regra", area: "cliente" })).toThrow("Escolha o cliente");
  expect(() => parseLearning({ text: "x".repeat(601), area: "pet" })).toThrow("600");
  expect(() => parseDoc({ title: "__survey__:{}" })).toThrow("título");
  expect(() => parseDoc({ title: "A", topic: "inventado" }, true)).toThrow("assunto");
  expect(parseDoc({ title: " Datas  do ano ", topic: "datas" }, true)).toEqual({ title: "Datas do ano", topic: "datas", area: "pet" });
});
