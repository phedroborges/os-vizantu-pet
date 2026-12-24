import { describe, expect, it } from "vitest";
import { approvalDeadlines, deadlineNotice, waitingSince } from "../src/lib/approval-deadline";

const now = new Date("2026-12-23T15:00:00Z").getTime();
const at = (day: string) => `${day}T15:00:00Z`;
const notice = (deadlines: (string | null)[], autoRelease = true) => deadlineNotice({ deadlines, deadlineDays: 7, autoRelease, now });

describe("prazo de aprovação com data", () => {
  it("conta a partir do primeiro aviso recebido e ignora quem não foi avisado", () => {
    const waiting = [
      { id: "avisado", since: Date.parse(at("2026-12-20")), stage: "text" as const },
      { id: "novo", since: Date.parse(at("2026-12-23")), stage: "text" as const },
    ];
    const deadlines = approvalDeadlines(waiting, [{ at: Date.parse(at("2026-12-21")), creativeOnly: false }, { at: Date.parse(at("2026-12-22")), creativeOnly: false }], 7);
    expect([...deadlines]).toEqual([["avisado", "2026-12-28T15:00:00.000Z"]]);
  });
  it("usa a última entrada na etapa atual", () => {
    expect(waitingSince({ status: "aprovacao_copy", updatedAt: at("2026-12-23"), statusHistory: [{ status: "aprovacao_copy", enteredAt: at("2026-12-01") }, { status: "ajuste", enteredAt: at("2026-12-05") }, { status: "aprovacao_copy", enteredAt: at("2026-12-10") }] })).toBe(Date.parse(at("2026-12-10")));
  });
  it.each([
    ["2026-12-30", "Você tem até quarta, 30 de dezembro", "Faltam 7 dias", "calm"],
    ["2026-12-25", "Você tem até sexta, 25 de dezembro", "Faltam 2 dias", "soon"],
    ["2026-12-24", "Você tem até amanhã, 24 de dezembro", "Falta 1 dia", "soon"],
    ["2026-12-23", "Você tem até hoje, 23 de dezembro", "Último dia", "soon"],
    ["2026-12-22", "O prazo terminou terça, 22 de dezembro", "Há 1 dia", "late"],
  ])("fala do dia %s", (day, title, count, tone) => {
    expect(notice([at(day)])).toMatchObject({ title, count, tone });
  });
  it("vira o dia pelo horário de São Paulo, não pelo UTC", () => {
    expect(notice(["2026-12-31T01:30:00Z"])?.title).toContain("30 de dezembro");
  });
  it("mostra o prazo que vence primeiro e quantos são", () => {
    const result = notice([at("2026-12-30"), at("2026-12-27"), null]);
    expect(result?.title).toContain("27 de dezembro");
    expect(result?.detail).toContain("1 de 3 conteúdos vence nesse dia");
  });
  it("só promete liberar sozinho quando isso está ligado, e não inventa data sem aviso", () => {
    expect(notice([at("2026-12-30")], false)?.detail).not.toContain("automaticamente");
    expect(notice([null])).toMatchObject({ title: "Você tem 7 dias para responder", count: "" });
    expect(notice([])).toBeNull();
  });
});
