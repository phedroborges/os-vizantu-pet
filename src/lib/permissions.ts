import type { UserRole } from "./types";

// Um lugar só decide quem enxerga o quê. Antes a resposta estava espalhada
// entre o menu, cada página e cada rota de API — e as três discordavam entre
// si com facilidade: o menu escondia Contratos, mas a rota deixava passar.
// Aqui a área é declarada uma vez e as três leem daqui.

export type AppArea =
  | "dashboard" | "ranking" | "projetos" | "tarefas" | "notificacoes" | "planos"
  | "financeiro" | "meu_financeiro" | "pesquisas" | "contratos" | "membros" | "conhecimento" | "comunicados" | "configuracoes" | "ia" | "mcp" | "crm";

type RoleProfile = {
  areas: AppArea[];
  /** Criar e apagar o que organiza o trabalho: projeto, plano, pesquisa.
   * O diretor criativo trabalha no que já existe — e abre tarefa avulsa. */
  planeja: boolean;
  /** Montar a equipe de um cliente. */
  gerenciaEquipe: boolean;
  /** Criar pessoa, trocar cargo, ligar a IA de alguém. */
  gerenciaMembros: boolean;
  /** Ver e revelar os logins do cliente. Quem publica precisa entrar na conta. */
  veCredenciais: boolean;
  /** Cadastrar, alterar e apagar esses logins. */
  gerenciaCredenciais: boolean;
  /** Enxerga todos os clientes, sem depender da equipe do projeto. */
  veTodosOsProjetos: boolean;
  /** Onde a pessoa cai ao entrar no app. */
  inicio: string;
};

const TODAS_AS_AREAS: AppArea[] = [
  "dashboard", "ranking", "projetos", "tarefas", "notificacoes", "planos",
  "pesquisas", "contratos", "membros", "conhecimento", "financeiro", "comunicados", "configuracoes",
  // Cada pessoa tem o seu chat, com os clientes que ela atende.
  "ia",
  // Página dedicada do servidor MCP (conexões, ferramentas e simulador).
  "mcp",
  // Leads, valores e a conversa do WhatsApp da Vizantu. O dono vê tudo; os outros,
  // só o que atendem (src/lib/crm/visible.ts).
  "crm",
];

export const ROLE_PROFILES: Record<UserRole, RoleProfile> = {
  dono: {
    areas: TODAS_AS_AREAS,
    planeja: true, gerenciaEquipe: true, gerenciaMembros: true, veCredenciais: true,
    gerenciaCredenciais: true, veTodosOsProjetos: true, inicio: "/",
  },
  gestor: {
    // Vê o que o social media vê, mais o painel e os contratos. Membros
    // continua fora: ele gerencia entrega, não o time.
    areas: ["dashboard", "ranking", "projetos", "tarefas", "notificacoes", "planos", "pesquisas", "contratos", "comunicados", "conhecimento", "configuracoes", "ia", "crm"],
    planeja: true, gerenciaEquipe: true, gerenciaMembros: false, veCredenciais: true,
    gerenciaCredenciais: false, veTodosOsProjetos: true, inicio: "/",
  },
  social_media: {
    areas: ["ranking", "projetos", "tarefas", "notificacoes", "planos", "pesquisas", "conhecimento", "configuracoes", "ia", "crm"],
    // Quem publica precisa da senha do Instagram do cliente, e é quem recebe
    // esses acessos dele: cadastra, altera e apaga, só nos clientes em que
    // trabalha.
    planeja: true, gerenciaEquipe: false, gerenciaMembros: false, veCredenciais: true,
    gerenciaCredenciais: true, veTodosOsProjetos: false, inicio: "/planos",
  },
  diretor_criativo: {
    areas: ["ranking", "projetos", "tarefas", "notificacoes", "planos", "meu_financeiro", "conhecimento", "configuracoes", "ia", "crm"],
    planeja: false, gerenciaEquipe: false, gerenciaMembros: false, veCredenciais: false,
    gerenciaCredenciais: false, veTodosOsProjetos: false, inicio: "/tarefas",
  },
  // Login de uma IA (OpenBot). Lê tudo de todos os clientes para casar reunião com
  // demanda e cria demanda/comentário, mas não planeja (não mexe em plano, projeto
  // nem apaga tarefa) e nunca vê senha de cliente: ela lê transcrição de terceiros.
  agente: {
    areas: ["projetos", "tarefas", "notificacoes", "planos", "conhecimento", "configuracoes"],
    planeja: false, gerenciaEquipe: false, gerenciaMembros: false, veCredenciais: false,
    gerenciaCredenciais: false, veTodosOsProjetos: true, inicio: "/tarefas",
  },
};

/** Quais clientes um cargo com escopo enxerga.
 *
 * Cliente sem ninguém na equipe é de todo mundo. É o que faz um projeto recém-
 * criado nascer visível em vez de invisível, e o que impede que ligar o escopo
 * pela primeira vez apague a tela de quem ainda não foi colocado em equipe
 * nenhuma. Assim que a primeira pessoa entra, o cliente passa a ser só dela. */
export function projetosDoMembro(
  memberId: string,
  equipes: { projectId: string; memberId: string }[],
  todosOsProjetos: string[],
): string[] {
  const comEquipe = new Set(equipes.map((linha) => linha.projectId));
  const minhas = new Set(equipes.filter((linha) => linha.memberId === memberId).map((linha) => linha.projectId));
  return todosOsProjetos.filter((id) => !comEquipe.has(id) || minhas.has(id));
}

// Um cargo que o código não conhece não deveria derrubar a página inteira com
// um perfil indefinido, mas também não pode virar uma porta aberta. Cai no mais
// restrito dos quatro: trabalha as tarefas e nada além disso — sem painel, sem
// contrato, sem senha de cliente, sem planejar.
function perfilDe(role: UserRole) {
  return ROLE_PROFILES[role] ?? ROLE_PROFILES.diretor_criativo;
}

export function podeVer(role: UserRole, area: AppArea): boolean {
  return perfilDe(role).areas.includes(area);
}

/** O ranking completo fica em Dashboard > Equipe. A página própria existe para
 * quem não abre o painel; para os demais seria a mesma tela duas vezes. */
export function rankingFicaNoPainel(role: UserRole): boolean {
  return podeVer(role, "dashboard");
}

/** Moram dentro de Configurações. */
const EM_CONFIGURACOES: AppArea[] = ["membros", "conhecimento"];

/** O que aparece no menu: tudo o que a pessoa vê, menos o que já está dentro de
 * outra tela dela. */
export function apareceNoMenu(role: UserRole, area: AppArea): boolean {
  return podeVer(role, area) && !EM_CONFIGURACOES.includes(area) && !(area === "ranking" && rankingFicaNoPainel(role));
}

export type SettingsTab = "perfil" | "membros" | "conhecimento" | "ias" | "integracoes";
/** As abas de Configurações de cada cargo. Ligar uma IA ou o Google é do dono: abre o que é da empresa. */
export function abasDeConfiguracoes(role: UserRole): SettingsTab[] {
  const abas: SettingsTab[] = ["perfil"];
  if (podeVer(role, "membros")) abas.push("membros");
  if (podeVer(role, "conhecimento")) abas.push("conhecimento");
  if (role === "dono") abas.push("ias");
  // O Drive é do dono; a agenda do CRM, de quem usa o CRM.
  if (role === "dono" || podeVer(role, "crm")) abas.push("integracoes");
  return abas;
}

/** "Meu financeiro" é o extrato de quem produz: cada um vê só o seu. O dono não
 * tem o item no menu — ele já tem o Financeiro inteiro —, mas abre o de
 * qualquer pessoa a partir de lá, para ver exatamente o que ela vê. */
export function podeVerFinanceiroDe(role: UserRole, viewerId: string, memberId: string): boolean {
  return role === "dono" || (podeVer(role, "meu_financeiro") && viewerId === memberId);
}

export function rolesQueVeem(area: AppArea): UserRole[] {
  return (Object.keys(ROLE_PROFILES) as UserRole[]).filter((role) => podeVer(role, area));
}

export function podePlanejar(role: UserRole): boolean {
  return perfilDe(role).planeja;
}

/** Apagar é de quem planeja. O agente de IA também apaga, mas só o que ele mesmo
 * criou: é como ele corrige uma demanda que abriu errado, sem desmontar o
 * trabalho do time. */
export function podeApagarTarefa(role: UserRole, memberId: string, task: { createdBy?: string }): boolean {
  if (podePlanejar(role)) return true;
  return role === "agente" && Boolean(task.createdBy) && task.createdBy === memberId;
}

export function podeGerenciarEquipe(role: UserRole): boolean {
  return perfilDe(role).gerenciaEquipe;
}

export function podeGerenciarMembros(role: UserRole): boolean {
  return perfilDe(role).gerenciaMembros;
}

export function podeVerCredenciais(role: UserRole): boolean {
  return perfilDe(role).veCredenciais;
}

export function podeGerenciarCredenciais(role: UserRole): boolean {
  return perfilDe(role).gerenciaCredenciais;
}

export function veTodosOsProjetos(role: UserRole): boolean {
  return perfilDe(role).veTodosOsProjetos;
}

/** A rota "/" é o painel, e o painel é de quem gerencia. Quem não gerencia
 * entra direto no trabalho: o social media no planejamento que ele monta, o
 * diretor criativo na fila que ele executa. */
export function telaInicial(role: UserRole): string {
  return perfilDe(role).inicio;
}

// Abas de dentro do cliente. "Documentos" são os contratos e "Acessos" são as
// senhas — as duas seguem as mesmas regras do resto do app.
export type ProjectTab = "informacoes" | "linha_do_tempo" | "onboard" | "calendario" | "planos" | "arquivos" | "resultados" | "atendimento" | "pesquisas" | "documentos" | "acessos" | "equipe" | "comunicacao";

export function abasDoProjeto(role: UserRole): ProjectTab[] {
  // A linha do tempo é de todo mundo que abre o cliente: é o "para onde ele
  // quer ir" que a criação também precisa ler.
  const abas: ProjectTab[] = ["informacoes", "linha_do_tempo"];
  // O onboard é o primeiro passo do cliente e é de quem monta o trabalho dele:
  // quem só executa peça (diretor criativo) não abre contas nem pede acesso.
  if (podePlanejar(role)) abas.push("onboard");
  // Arquivos e resultados vêm logo depois dos planos: é o que o plano entregou.
  abas.push("calendario", "planos", "arquivos", "resultados");
  // Avalia pessoas da equipe do cliente: só para quem conduz a conta.
  if (podePlanejar(role)) abas.push("atendimento");
  if (podeVer(role, "pesquisas")) abas.push("pesquisas");
  if (podeVer(role, "contratos")) abas.push("documentos");
  if (podeVerCredenciais(role)) abas.push("acessos");
  if (podeGerenciarEquipe(role)) abas.push("equipe");
  // Quem monta o plano é quem combina o grupo e o prazo com o cliente.
  if (podePlanejar(role)) abas.push("comunicacao");
  return abas;
}

// Conjuntos prontos para as rotas de API, derivados dos perfis acima — assim
// uma mudança no cargo não exige caçar array literal espalhado por 20 arquivos.
const TODOS_OS_ROLES = Object.keys(ROLE_PROFILES) as UserRole[];

/** Todo mundo que tem login: mexe em tarefa, comenta, muda status. */
export const ROLES_DO_TIME: UserRole[] = TODOS_OS_ROLES;

/** Quem monta o trabalho: cria projeto, plano, pacote, pesquisa. */
export const ROLES_QUE_PLANEJAM: UserRole[] = TODOS_OS_ROLES.filter(podePlanejar);

/** Quem põe reunião e anotação no guia do cliente e pede para a IA refazer o
 * guia. O agente de IA entra aqui porque é ele que documenta cada reunião;
 * apagar fonte e editar campo do guia à mão continuam só de quem planeja. */
export const ROLES_QUE_ALIMENTAM_O_GUIA: UserRole[] = [...ROLES_QUE_PLANEJAM, "agente"];

/** Quem gerencia a operação: painel, contratos, equipe de cliente, aviso ao time. */
export const ROLES_DE_GESTAO: UserRole[] = TODOS_OS_ROLES.filter(podeGerenciarEquipe);

/** Quem abre a senha do cliente. Ver não é o mesmo que cadastrar: alterar e
 * apagar é do dono e do social media (ROLES_QUE_GERENCIAM_CREDENCIAIS). */
export const ROLES_QUE_VEEM_CREDENCIAIS: UserRole[] = TODOS_OS_ROLES.filter(podeVerCredenciais);
export const ROLES_QUE_GERENCIAM_CREDENCIAIS: UserRole[] = TODOS_OS_ROLES.filter(podeGerenciarCredenciais);
