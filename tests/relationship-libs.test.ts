import { describe, expect, it } from "vitest";
import { groupNotifications, notificationText } from "@/lib/notification-groups";
import { npsScore, questionSummary, surveySections } from "@/lib/survey-results";
import { answerText, cleanQuestion, formatNumber, parseNumber, unrated } from "@/lib/survey-questions";
import type { Notification, Survey, SurveyQuestion } from "@/lib/types";

const notice = (id: string, over: Partial<Notification>) =>
  ({ id, type: "task_overdue", title: "Tarefa atrasada", body: "Reels da loja venceu em 2026-12-20", taskId: "t1", createdAt: "2026-12-21T09:00:00Z", ...over }) as Notification;

describe("notificações", () => {
  it("junta os avisos repetidos da mesma tarefa atrasada em uma linha", () => {
    const groups = groupNotifications([
      notice("a", { readAt: "2026-12-21T10:00:00Z" }),
      notice("b", { createdAt: "2026-12-22T09:00:00Z" }),
      notice("c", { type: "announcement" as Notification["type"], title: "Recesso", body: "Voltamos dia 2026-12-28", taskId: undefined, createdAt: "2026-12-23T09:00:00Z" }),
    ]);
    expect(groups.map((group) => group.ids)).toEqual([["c"], ["a", "b"]]);
    expect(groups[1]).toMatchObject({ title: "Reels da loja", detail: "Venceu em 20/12/2026", unread: true });
    expect(groups[0].detail).toBe("Voltamos dia 28/12/2026");
  });
  it("tira só o cliente do fim do nome da tarefa", () => {
    expect(notificationText(notice("a", { type: "task_assigned", title: "Nova tarefa", body: "V97 · Banho e tosa · Casa Caramelo" })).title).toBe("V97 · Banho e tosa");
  });
});

describe("respostas das pesquisas", () => {
  it("calcula o NPS e não inventa nota sem resposta", () => {
    expect(npsScore([10, 9, 8, 3])).toMatchObject({ score: 25, promoters: 2, neutral: 1, detractors: 1 });
    expect(npsScore([])).toBeNull();
  });
  it("mantém os blocos e conta a opção que saiu da pergunta", () => {
    const question = { id: "q", title: "Canal", type: "single_choice", options: ["Instagram"], section: "Marca" } as SurveyQuestion;
    expect(surveySections([question, { ...question, id: "r", section: "" }]).map((section) => section.name)).toEqual(["Marca", ""]);
    const survey = { responses: [{ id: "1", answers: [{ questionId: "q", value: "TikTok" }] }] } as unknown as Pick<Survey, "responses">;
    expect(JSON.stringify(questionSummary(survey, question))).toContain("TikTok");
  });
  const ask = (over: Partial<SurveyQuestion>) => ({ id: "q", title: "Pergunta", required: true, ...over }) as SurveyQuestion;
  const given = (...values: unknown[]) => ({ responses: values.map((value, i) => ({ id: String(i), respondentName: "Pessoa " + i, answers: [{ questionId: "q", value }] })) }) as unknown as Pick<Survey, "responses">;

  it("junta o que foi escrito em Outro na mesma opção", () => {
    const summary = questionSummary(given(["Instagram", "Outro: feira"], ["Outro"]), ask({ type: "multiple_choice", options: ["Instagram", "Outro"] }));
    expect(summary.counts).toEqual([{ label: "Instagram", count: 1 }, { label: "Outro", count: 2 }]);
    expect(summary.others).toEqual(["feira"]);
  });
  it("soma a ordem de prioridade, mesmo de quem não ordenou tudo", () => {
    const summary = questionSummary(given(["A", "B", "C"], ["B", "A"], ["A"]), ask({ type: "ranking", options: ["C", "B", "A"] }));
    expect(summary.ranking).toEqual([{ label: "A", points: 8, first: 2 }, { label: "B", points: 5, first: 1 }, { label: "C", points: 1, first: 0 }]);
  });
  it("faz a média de cada item e aponta o que ficou sem nota", () => {
    const question = ask({ type: "rating", options: ["Vídeos", "Artes"] });
    expect(questionSummary(given({ Vídeos: 2, Artes: 5 }, { Vídeos: 3 }), question).ratings).toEqual([{ label: "Artes", average: 5 }, { label: "Vídeos", average: 2.5 }]);
    expect(unrated(question, { Vídeos: 3 })).toEqual(["Artes"]);
  });
  it("entende número escrito em português", () => {
    expect(["12.000", "12,5", "R$ 1.250,50", "7.5", "abc", "-"].map(parseNumber)).toEqual([12000, 12.5, 1250.5, 7.5, undefined, undefined]);
    expect([formatNumber(12000, "R$"), formatNumber(12.5, "%"), formatNumber(3, "lojas")]).toEqual(["R$ 12.000", "12,5%", "3 lojas"]);
  });
  it("lê cada formato em uma linha, e não quebra se o tipo da pergunta mudou", () => {
    expect(answerText(ask({ type: "ranking" }), ["B", "A"])).toBe("1º B, 2º A");
    expect(answerText(ask({ type: "rating" }), { Artes: 4 })).toBe("Artes: 4 de 5");
    expect(answerText(ask({ type: "date" }), "2027-03-14")).toBe("14/03/2027");
    expect(answerText(ask({ type: "spectrum", options: ["Sério", "Divertido"] }), 4)).toBe("Mais perto de “Divertido”");
    expect(answerText(ask({ type: "long_text" }), { Artes: 4 })).toBe("Artes: 4 de 5");
    for (const type of ["ranking", "rating", "number", "spectrum", "yes_no", "date"] as const) for (const value of ["texto", 3, ["A"], { A: 1 }]) expect(() => questionSummary(given(value), ask({ type }))).not.toThrow();
  });
  it("grava só o que o formato usa", () => {
    expect(cleanQuestion(ask({ type: "spectrum", options: ["Sério", "Divertido", "Sobra"], unit: "R$" }))).toMatchObject({ options: ["Sério", "Divertido"], unit: undefined });
    expect(cleanQuestion(ask({ type: "long_text", options: ["A"] })).options).toBeUndefined();
  });
});
