import { describe, expect, it } from "vitest";
import { formatCounts, welcomeCopy, type WelcomeState } from "../src/components/client-welcome";

const formats = [...Array(2).fill("Reels"), ...Array(4).fill("Carrossel"), ...Array(5).fill("Estático")];
const state: WelcomeState = { month: "dezembro", formats, pending: 11, resolved: 0, started: false, onlyMaterials: false, allApproved: false, hasRequests: false };

describe("chegada do portal do cliente", () => {
  it("conta cada formato e a soma fecha com o total", () => {
    expect(formatCounts(formats).map((entry) => `${entry.count} ${entry.label}`)).toEqual(["11 conteúdos", "2 vídeos", "4 carrosséis", "5 estáticos"]);
    const [total, ...rest] = formatCounts(["Vídeo", "Stories", "Carrossel", "E-mail", null]);
    expect(rest.reduce((sum, entry) => sum + entry.count, 0)).toBe(total.count);
    expect(formatCounts(["Reels"]).map((entry) => entry.label)).toEqual(["conteúdo", "vídeo"]);
  });

  it("fala do que chegou, do que falta e do que terminou", () => {
    expect(welcomeCopy(state)).toMatchObject({ title: "Seu plano de dezembro chegou", action: "Começar a aprovar" });
    expect(welcomeCopy({ ...state, month: "" }).title).toBe("Sua campanha chegou");
    expect(welcomeCopy({ ...state, onlyMaterials: true }).title).toBe("Os materiais de dezembro chegaram");
    expect(welcomeCopy({ ...state, pending: 4, resolved: 6, started: true })).toMatchObject({ title: "Faltam 4 para você ver", action: "Continuar" });
    expect(welcomeCopy({ ...state, pending: 1, resolved: 10, started: true }).title).toBe("Falta 1 para você ver");
    expect(welcomeCopy({ ...state, pending: 0, resolved: 11, started: true, allApproved: true })).toEqual({ title: "Tudo aprovado. Obrigado!", detail: "Agora é com a gente." });
  });

  it("só agradece a aprovação quando tudo foi mesmo aprovado", () => {
    const done = { ...state, pending: 0, resolved: 11, started: true };
    expect(welcomeCopy({ ...done, hasRequests: true }).title).toBe("Tudo respondido. Obrigado!");
    expect(welcomeCopy(done).title).toBe("Tudo certo por aqui");
    expect(welcomeCopy({ ...done, resolved: 9 })).toEqual({ title: "Você está em dia", detail: "2 conteúdos ainda estão em preparação." });
    expect(welcomeCopy({ ...done, resolved: 0, formats: [] }).detail).toBe("Nada para revisar agora.");
  });
});
