import { abasDeConfiguracoes } from "../src/lib/permissions";
import { describe, expect, it } from "vitest";
import {
  ROLES_DE_GESTAO, ROLES_DO_TIME, ROLES_QUE_ALIMENTAM_O_GUIA, ROLES_QUE_PLANEJAM,
  abasDoProjeto, podeApagarTarefa, podePlanejar, apareceNoMenu, podeVer, podeVerCredenciais, podeGerenciarCredenciais, podeGerenciarMembros,
  projetosDoMembro, rolesQueVeem, telaInicial, veTodosOsProjetos,
  type AppArea,
} from "../src/lib/permissions";
import { podeAbrirProjeto } from "../src/lib/authz";
import type { CurrentUser } from "../src/lib/current-user";
import { USER_ROLES, type UserRole } from "../src/lib/types";

const CARGOS = USER_ROLES.map((papel) => papel.value);

describe("o que cada cargo enxerga", () => {
  it("o dono não tem exceção", () => {
    const areas: AppArea[] = ["dashboard", "projetos", "tarefas", "notificacoes", "planos", "pesquisas", "contratos", "membros", "conhecimento"];
    for (const area of areas) expect(podeVer("dono", area), area).toBe(true);
  });

  it("o gestor gerencia entrega: painel e contratos sim, membros não", () => {
    for (const area of ["dashboard", "contratos", "pesquisas", "planos", "projetos", "tarefas"] as AppArea[]) {
      expect(podeVer("gestor", area), area).toBe(true);
    }
    for (const area of ["membros"] as AppArea[]) {
      expect(podeVer("gestor", area), area).toBe(false);
    }
  });

  it("o social media planeja e pesquisa, mas não vê painel, contrato nem marca", () => {
    for (const area of ["projetos", "tarefas", "planos", "pesquisas", "notificacoes"] as AppArea[]) {
      expect(podeVer("social_media", area), area).toBe(true);
    }
    for (const area of ["dashboard", "contratos", "membros"] as AppArea[]) {
      expect(podeVer("social_media", area), area).toBe(false);
    }
  });

  it("o diretor criativo executa: tarefas e planos, sem pesquisa nem painel", () => {
    for (const area of ["projetos", "tarefas", "planos", "notificacoes"] as AppArea[]) {
      expect(podeVer("diretor_criativo", area), area).toBe(true);
    }
    for (const area of ["dashboard", "pesquisas", "contratos", "membros"] as AppArea[]) {
      expect(podeVer("diretor_criativo", area), area).toBe(false);
    }
  });

  it("todo mundo da equipe entra no CRM, menos o login da IA", () => {
    expect(rolesQueVeem("crm")).toEqual(["dono", "gestor", "social_media", "diretor_criativo"]);
  });

  it("membros e conexões de IA não saem do dono, e a base é de toda a equipe", () => {
    expect(rolesQueVeem("membros")).toEqual(["dono"]);
    for (const cargo of CARGOS) {
      expect(abasDeConfiguracoes(cargo), cargo).toEqual(cargo === "dono" ? ["perfil", "membros", "conhecimento", "ias", "integracoes"] : cargo === "agente" ? ["perfil", "conhecimento"] : ["perfil", "conhecimento", "integracoes"]);
      for (const area of ["membros", "conhecimento"] as AppArea[]) expect(apareceNoMenu(cargo, area), area).toBe(false);
      expect(apareceNoMenu(cargo, "configuracoes"), cargo).toBe(true);
    }
    expect(CARGOS.filter(podeGerenciarMembros)).toEqual(["dono"]);
  });

  // Quem publica precisa entrar na conta do cliente. O diretor criativo produz
  // o material mas não sobe nada, então fica de fora. Cadastrar ou apagar
  // senha é do dono e do social media, que é quem recebe o acesso do cliente.
  it("a senha do cliente abre para quem publica; dono e social media cadastram", () => {
    expect(CARGOS.filter(podeVerCredenciais)).toEqual(["dono", "gestor", "social_media"]);
    expect(CARGOS.filter(podeGerenciarCredenciais)).toEqual(["dono", "social_media"]);
    expect(podeVerCredenciais("diretor_criativo")).toBe(false);
  });

  it("painel e contrato são de quem gerencia", () => {
    expect(rolesQueVeem("dashboard")).toEqual(["dono", "gestor"]);
    expect(rolesQueVeem("contratos")).toEqual(["dono", "gestor"]);
    expect(ROLES_DE_GESTAO).toEqual(["dono", "gestor"]);
  });

  it("o ranking é aberto para o time inteiro (o agente de IA não é do ranking)", () => {
    expect(rolesQueVeem("ranking")).toEqual(CARGOS.filter((cargo) => cargo !== "agente"));
  });

  it("o ranking só tem item no menu de quem não abre o painel, onde ele já está", () => {
    expect(CARGOS.filter((cargo) => apareceNoMenu(cargo, "ranking"))).toEqual(["social_media", "diretor_criativo"]);
    expect(CARGOS.filter((cargo) => apareceNoMenu(cargo, "dashboard"))).toEqual(["dono", "gestor"]);
    expect(apareceNoMenu("social_media", "contratos")).toBe(false);
  });

  // Login de uma IA que lê transcrição de reunião: enxerga o trabalho de todos os
  // clientes, mas nunca senha, contrato, financeiro, painel ou membros.
  it("o agente de IA lê o trabalho e não vê nada sensível", () => {
    for (const area of ["projetos", "tarefas", "planos", "notificacoes"] as AppArea[]) {
      expect(podeVer("agente", area), area).toBe(true);
    }
    for (const area of ["dashboard", "contratos", "financeiro", "meu_financeiro", "membros", "pesquisas", "comunicados"] as AppArea[]) {
      expect(podeVer("agente", area), area).toBe(false);
    }
    expect(podeVerCredenciais("agente")).toBe(false);
    expect(podeGerenciarCredenciais("agente")).toBe(false);
    expect(podePlanejar("agente")).toBe(false);
    expect(veTodosOsProjetos("agente")).toBe(true);
    expect(abasDoProjeto("agente")).not.toContain("acessos");
    expect(abasDoProjeto("agente")).not.toContain("documentos");
  });

  // O agente documenta cada reunião no guia do cliente; o diretor criativo não.
  it("quem planeja e o agente de IA alimentam o guia do cliente", () => {
    expect(ROLES_QUE_ALIMENTAM_O_GUIA).toEqual(["dono", "gestor", "social_media", "agente"]);
  });

  // O agente corrige o que abriu errado, mas não desmonta o trabalho do time.
  it("o agente de IA só apaga a demanda que ele mesmo criou", () => {
    expect(podeApagarTarefa("agente", "flocos", { createdBy: "flocos" })).toBe(true);
    expect(podeApagarTarefa("agente", "flocos", { createdBy: "cyntthia" })).toBe(false);
    expect(podeApagarTarefa("agente", "flocos", {})).toBe(false);
    expect(podeApagarTarefa("social_media", "cyntthia", { createdBy: "outra" })).toBe(true);
    expect(podeApagarTarefa("diretor_criativo", "josiano", { createdBy: "josiano" })).toBe(false);
  });

  // Se a tela inicial de um cargo fosse uma área que ele não pode ver, o guarda
  // de página o mandaria para ela e de volta, para sempre.
  it("a tela inicial de cada cargo é uma tela que ele pode abrir", () => {
    const AREA_POR_ROTA: Record<string, AppArea> = { "/": "dashboard", "/planos": "planos", "/tarefas": "tarefas" };
    for (const cargo of CARGOS) {
      const rota = telaInicial(cargo);
      expect(podeVer(cargo, AREA_POR_ROTA[rota]), `${cargo} cairia em ${rota}`).toBe(true);
    }
  });
});

describe("o que cada cargo pode fazer", () => {
  it("diretor criativo e agente de IA ficam de fora do planejamento", () => {
    expect(ROLES_QUE_PLANEJAM).toEqual(["dono", "gestor", "social_media"]);
    expect(podePlanejar("diretor_criativo")).toBe(false);
  });

  it("mexer em tarefa é de todo mundo que tem login", () => {
    expect(ROLES_DO_TIME).toEqual(CARGOS);
  });

  it("as abas do cliente seguem as mesmas regras do menu", () => {
    expect(abasDoProjeto("dono")).toEqual(["informacoes", "linha_do_tempo", "onboard", "calendario", "planos", "arquivos", "resultados", "atendimento", "pesquisas", "documentos", "acessos", "equipe", "comunicacao"]);
    expect(abasDoProjeto("gestor")).toEqual(["informacoes", "linha_do_tempo", "onboard", "calendario", "planos", "arquivos", "resultados", "atendimento", "pesquisas", "documentos", "acessos", "equipe", "comunicacao"]);
    expect(abasDoProjeto("social_media")).toEqual(["informacoes", "linha_do_tempo", "onboard", "calendario", "planos", "arquivos", "resultados", "atendimento", "pesquisas", "acessos", "comunicacao"]);
    expect(abasDoProjeto("diretor_criativo")).toEqual(["informacoes", "linha_do_tempo", "calendario", "planos", "arquivos", "resultados"]);
    // Contrato não aparece para quem não o vê no menu; senha, só para quem publica.
    for (const cargo of ["social_media", "diretor_criativo"] as UserRole[]) {
      expect(abasDoProjeto(cargo), cargo).not.toContain("documentos");
      expect(abasDoProjeto(cargo), cargo).not.toContain("equipe");
    }
    expect(abasDoProjeto("diretor_criativo")).not.toContain("acessos");
    // O grupo e o prazo do cliente são de quem planeja.
    expect(abasDoProjeto("diretor_criativo")).not.toContain("comunicacao");
    // Nota de vendedor do cliente não é assunto de quem só executa peça.
    expect(abasDoProjeto("diretor_criativo")).not.toContain("atendimento");
    expect(abasDoProjeto("diretor_criativo")).not.toContain("onboard");
  });
});

// Um valor de cargo que o código não conhece não pode derrubar a página nem
// virar porta aberta — cai no mais restrito dos quatro.
describe("cargo desconhecido não derruba a tela nem abre portas", () => {
  const antigo = "editor" as unknown as UserRole;

  it("trabalha as tarefas e nada além disso", () => {
    expect(podeVer(antigo, "tarefas")).toBe(true);
    expect(podeVer(antigo, "planos")).toBe(true);
    expect(telaInicial(antigo)).toBe("/tarefas");
    for (const area of ["dashboard", "membros", "contratos", "pesquisas"] as AppArea[]) {
      expect(podeVer(antigo, area), area).toBe(false);
    }
    expect(podeVerCredenciais(antigo)).toBe(false);
    expect(podePlanejar(antigo)).toBe(false);
    expect(veTodosOsProjetos(antigo)).toBe(false);
  });
});

// A rota de revelar senha recebe o id da CREDENCIAL, não o do cliente. Enquanto
// só o dono lia, o cargo bastava como resposta; com o social media entrando,
// não basta mais.
describe("senha só sai para quem trabalha naquele cliente", () => {
  const social = (projetos: string[] | "all"): CurrentUser => ({
    id: "m1", name: "Cyntthia", email: "sm@teste.com", role: "social_media",
    aiEnabled: false, active: true, accessibleProjectIds: projetos, accessibleListKinds: "all",
  });

  it("dono e gestor passam por qualquer cliente", () => {
    expect(podeAbrirProjeto({ ...social("all"), role: "dono" }, "qualquer")).toBe(true);
    expect(podeAbrirProjeto({ ...social("all"), role: "gestor" }, "qualquer")).toBe(true);
  });

  it("quem tem escopo só abre o cliente de que faz parte", () => {
    expect(podeAbrirProjeto(social(["p1", "p2"]), "p1")).toBe(true);
    expect(podeAbrirProjeto(social(["p1", "p2"]), "p3")).toBe(false);
    expect(podeAbrirProjeto(social([]), "p1")).toBe(false);
  });
});

describe("equipe do cliente", () => {
  const projetos = ["p1", "p2", "p3"];

  it("dono, gestor e o agente de IA não dependem de equipe", () => {
    expect(CARGOS.filter(veTodosOsProjetos)).toEqual(["dono", "gestor", "agente"]);
  });

  // A regra que impede o pior acidente possível: ligar o escopo e todo mundo
  // abrir o app em uma tela vazia.
  it("sem nenhuma equipe montada, todo mundo continua vendo tudo", () => {
    expect(projetosDoMembro("m1", [], projetos)).toEqual(["p1", "p2", "p3"]);
  });

  it("cliente com equipe fica só para quem está nela", () => {
    const equipes = [{ projectId: "p1", memberId: "m2" }];
    expect(projetosDoMembro("m1", equipes, projetos)).toEqual(["p2", "p3"]);
    expect(projetosDoMembro("m2", equipes, projetos)).toEqual(["p1", "p2", "p3"]);
  });

  it("um cliente novo nasce visível mesmo com outros já divididos", () => {
    const equipes = [{ projectId: "p1", memberId: "m2" }, { projectId: "p2", memberId: "m2" }];
    expect(projetosDoMembro("m1", equipes, projetos)).toEqual(["p3"]);
    expect(projetosDoMembro("m3", equipes, [...projetos, "novo"])).toEqual(["p3", "novo"]);
  });
});
