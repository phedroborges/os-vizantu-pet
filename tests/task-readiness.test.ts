import { describe, expect, it } from "vitest";
import { approvalBlock, findTaskGaps, missingForApproval, type TaskReadinessInput } from "../src/lib/task-readiness";
import type { Tag } from "../src/lib/types";

const tags: Tag[] = [
  { id: "formato", kind: "formato", label: "Reels", createdAt: "2026-09-01T00:00:00.000Z" },
  { id: "canal", kind: "canal", label: "Instagram", createdAt: "2026-09-01T00:00:00.000Z" },
];

function input(overrides: Partial<TaskReadinessInput> = {}): TaskReadinessInput {
  return {
    status: "em_criacao", kind: "conteudo", driveLink: "https://drive.test/arquivo",
    assigneeId: "m1", dueDate: "2026-09-10", formatTagIds: ["formato"], channelTagIds: ["canal"],
    ...overrides,
  };
}

const types = (task: TaskReadinessInput) => findTaskGaps(task, tags).map((gap) => gap.type);

describe("pendências da tarefa", () => {
  it("não acusa nada quando a tarefa está completa", () => {
    expect(findTaskGaps(input(), tags)).toEqual([]);
  });

  it("cobra o link enquanto a demanda está na fila criativa", () => {
    expect(types(input({ status: "pronto_para_criacao", driveLink: "" }))).toContain("link");
    expect(types(input({ status: "ajuste", driveLink: undefined }))).toContain("link");
    expect(types(input({ status: "rascunho", driveLink: "" }))).not.toContain("link");
  });

  it("trata como crítico o link que falta na hora de mandar para aprovação", () => {
    const gap = findTaskGaps(input({ status: "para_aprovacao", driveLink: "  " }), tags).find((item) => item.type === "link")!;
    expect(gap.critical).toBe(true);
    expect(gap.message).toContain("Para aprovação");
    expect(findTaskGaps(input({ status: "em_criacao", driveLink: "" }), tags)[0].critical).toBe(false);
  });

  it.each(["finalizado", "problema"] as const)("não cobra informações de tarefa encerrada em %s", (status) => {
    expect(findTaskGaps(input({ status, driveLink: "", assigneeId: undefined, dueDate: undefined }), tags)).toEqual([]);
  });

  it("só cobra formato e canal de conteúdo", () => {
    expect(types(input({ formatTagIds: [], channelTagIds: [] }))).toEqual(["formato", "canal"]);
    expect(types(input({ kind: "tarefa", formatTagIds: [], channelTagIds: [] }))).toEqual([]);
  });

  it("cobra responsável e prazo em qualquer tipo", () => {
    expect(types(input({ kind: "tarefa", assigneeId: undefined, dueDate: "" }))).toEqual(["responsavel", "prazo"]);
  });

  // Sem o catálogo (é o caso da lista de tarefas, que não carrega as etiquetas)
  // a etiqueta marcada precisa valer — senão a lista acusaria falta de formato
  // em tarefa que tem formato.
  it("aceita a etiqueta marcada quando o catálogo não veio junto", () => {
    expect(findTaskGaps(input({ formatTagIds: ["x"], channelTagIds: ["y"] }))).toEqual([]);
    expect(findTaskGaps(input({ formatTagIds: [], channelTagIds: [] })).map((gap) => gap.type)).toEqual(["formato", "canal"]);
  });
});

describe("missingForApproval", () => {
  const full = { name: "Reels", driveLink: "https://drive.test/a", dueDate: "2026-11-20", formatTagIds: ["f"], kind: "conteudo" as const, description: "**Direcionamento**\nGravar\n\n**Roteiro**\nFala\n\n**Legenda**\nTexto" };
  it("tarefa completa não tem pendência", () => expect(missingForApproval(full)).toEqual([]));
  it("lista tudo o que falta, na ordem da tela", () => {
    expect(missingForApproval({ ...full, name: " ", driveLink: "", dueDate: null, formatTagIds: [], description: "" })).toEqual(["nome", "link do material", "data", "tipo de peça", "direcionamento", "roteiro", "legenda"]);
  });
  it("roteiro e legenda só valem para conteúdo", () => {
    expect(missingForApproval({ ...full, description: "**Direcionamento**\nMarca" , planKind: "process" })).toEqual([]);
    expect(missingForApproval({ ...full, description: "**Direcionamento**\nMarca" })).toEqual(["roteiro", "legenda"]);
  });
});

describe("trava de aprovação", () => {
  const video = { name: "Vídeo", planId: "p", planKind: "content" as const, kind: "conteudo" as const, driveLink: "https://drive.test/a", dueDate: "2026-11-20", formatTagIds: ["f"], description: "**Direcionamento**\nGravar\n\n**Roteiro**\nFala\n\n**Legenda**\nTexto" };
  const semRoteiro = "**Direcionamento**\nGravar\n\n**Legenda**\nTexto";
  it("vídeo sem roteiro não vai para aprovação de texto nem de material", () => {
    for (const status of ["aprovacao_copy", "para_aprovacao"] as const)
      expect(approvalBlock({ ...video, status, description: semRoteiro }, { ...video, status: "revisao", description: semRoteiro })).toContain("falta: roteiro. Se o vídeo não tem roteiro");
  });
  it("aceita o motivo escrito no lugar do roteiro", () => {
    expect(approvalBlock({ ...video, status: "para_aprovacao", description: semRoteiro + "\n\n**Roteiro**\nSem roteiro: só cenas da loja." })).toBe("");
  });
  it("no texto não cobra data nem material", () => {
    expect(approvalBlock({ ...video, status: "aprovacao_copy", driveLink: "", dueDate: null })).toBe("");
    expect(approvalBlock({ ...video, status: "para_aprovacao", driveLink: "", dueDate: null })).toContain("link do material, data");
  });
  it("não deixa apagar o que o cliente está revisando, mas aceita corrigir item antigo", () => {
    const before = { ...video, status: "para_aprovacao" as const };
    expect(approvalBlock({ ...before, driveLink: "" }, before)).toContain("link do material");
    const old = { ...before, description: semRoteiro };
    expect(approvalBlock({ ...old, name: "Novo nome" }, old)).toBe("");
  });
  it("não segura outros status nem tarefa interna fora de plano", () => {
    expect(approvalBlock({ ...video, status: "revisao", description: "" })).toBe("");
    expect(approvalBlock({ ...video, status: "para_aprovacao", description: "", kind: "tarefa", planId: null, planKind: undefined })).toBe("");
  });
});
