import { describe, expect, it } from "vitest";
import { calendarMark } from "@/components/client-plan-views";
import type { DashboardItem } from "@/components/client-dashboard";
import { clientQueue, clientSteps, currentStep } from "@/lib/client-steps";

const item = (over: Partial<DashboardItem>) =>
  ({ id: "i", name: "Post", status: "aprovacao_copy", approvalStatus: "pending", reviewVersion: 1, history: [], ...over }) as DashboardItem;
const labels = (over: Partial<DashboardItem>) => clientSteps(item(over)).map((step) => step.label);

describe("etapas para o cliente", () => {
  it("texto esperando resposta trava o material", () => {
    expect(labels({})).toEqual(["Esperando você", "Depois do texto"]);
    expect(clientQueue(item({}))).toBe("pending");
  });
  it("rascunho não aparece como se faltasse o cliente responder", () => {
    expect(labels({ status: "rascunho" })).toEqual(["Em preparo", "Depois do texto"]);
    expect(clientQueue(item({ status: "rascunho" }))).toBe("working");
  });
  it("material pronto espera o cliente com o texto já aprovado", () => {
    expect(labels({ status: "para_aprovacao", reviewVersion: 100, materialLink: "https://drive.google.com/x" })).toEqual(["Aprovado", "Esperando você"]);
  });
  it("texto aprovado leva para a produção", () => {
    const approved = item({ status: "em_criacao", approvalStatus: "approved" });
    expect(currentStep(approved).label).toBe("Em produção");
    expect(clientQueue(approved)).toBe("resolved");
  });
});

it("as datas do pacote chegam ao calendário sem o prefixo do sistema", () => {
  expect(calendarMark({ id: "1", title: "Sugestão de captação: 1ª Captação", date: "2026-12-19", eventType: "captacao:x" })).toEqual({ date: "2026-12-19", kind: "Captação", label: "1ª Captação" });
  expect(calendarMark({ id: "2", title: "Prazo de criação: Carrosséis", date: "2026-12-14", eventType: "producao:y" }).kind).toBe("Entrega");
});
