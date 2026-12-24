// Servidor MCP completo do Vizantu OS.
//
// Cada conexão pertence a um membro real da equipe: as ferramentas, prompts e
// dados expostos seguem em tempo real o cargo e o escopo dessa pessoa (ver
// lib/permissions.ts). Senhas/credenciais de clientes e exclusão de projetos
// nunca entram aqui, nem para o dono.
//
// Protocolo Streamable HTTP (JSON-RPC 2.0): atende a versão atual (2026-07-28)
// e as versões anteriores usadas por Claude Desktop, Claude Code, Claude Web,
// ChatGPT e Gemini CLI (2025-11-25, 2025-06-18, 2025-03-26).

import { podeApagarTarefa, podePlanejar, podeVer } from "../permissions";
import { TASK_STATUSES, USER_ROLES, type TaskStatus, type UserRole } from "../types";
import { fold, type Brief } from "./model";

const MODERN = "2026-07-28";
const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"];
const VERSION_KEY = "io.modelcontextprotocol/protocolVersion";

const ROLE_LABELS = new Map(USER_ROLES.map((item) => [item.value, item.label]));
const STATUS_LABELS = new Map(TASK_STATUSES.map((item) => [item.value, item.label]));
const VALID_STATUSES = new Set<string>(TASK_STATUSES.map((item) => item.value));

export type McpMember = { id: string; name: string; role: UserRole };
export type McpClient = { id: string; name: string; status?: string; city?: string; instagram?: string };
export type McpTeamMember = { id: string; name: string; role: UserRole; active: boolean };
export type McpPlanItem = {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  month?: string;
  status?: string;
  stage?: string;
  packages: { id: string; label: string; kind: string }[];
  totalTasks: number;
  doneTasks: number;
};
export type McpTaskSummary = {
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  status: TaskStatus;
  dueDate?: string;
  assigneeId?: string;
  assigneeName?: string;
  planId?: string;
  formats: string[];
  overdue?: boolean;
};
export type McpTaskDetail = McpTaskSummary & {
  description: string;
  driveLink?: string;
  channels: string[];
  categories: string[];
  planTitle?: string;
  comments: { author: string; text: string; createdAt: string }[];
  approvals: { stage: string; status: string; comment?: string; reviewer?: string; updatedAt?: string }[];
  createdBy?: string;
};
export type McpCreateTaskInput = {
  projectId: string;
  title: string;
  description?: string;
  format?: string;
  channel?: string;
  status?: TaskStatus;
  dueDate?: string;
  assignee?: string;
  plan?: string;
  driveLink?: string;
};
export type McpUpdateTaskInput = {
  taskId: string;
  title?: string;
  description?: string;
  format?: string;
  channel?: string;
  status?: TaskStatus;
  dueDate?: string | null;
  assignee?: string | null;
  plan?: string | null;
  driveLink?: string | null;
};

export type McpAccess = {
  member?: McpMember;
  canSuggest: boolean;
  canWrite?: boolean;
  clients(): Promise<McpClient[]>;
  brief(clientId: string, format: string): Promise<Brief>;
  search(query: string): Promise<{ title: string; text: string }[]>;
  /** Devolve o motivo da recusa, ou vazio quando guardou. */
  suggest(input: { text: string; area: string; projectId?: string; origin: string }): Promise<string>;
  log(action: string, detail: string, projectId?: string): Promise<void>;
  // Recursos ampliados do MCP completo (opcionais para manter compatibilidade com mocks simples)
  clientDetails?(clientId: string): Promise<string>;
  team?(projectId?: string): Promise<McpTeamMember[]>;
  plans?(projectId?: string): Promise<McpPlanItem[]>;
  tasks?(filter: {
    projectId?: string;
    planId?: string;
    status?: string;
    assignee?: string;
    onlyOverdue?: boolean;
    onlyWaitingApproval?: boolean;
    query?: string;
    limit?: number;
  }): Promise<McpTaskSummary[]>;
  task?(taskId: string): Promise<McpTaskDetail | undefined>;
  createTask?(input: McpCreateTaskInput): Promise<{ task?: McpTaskSummary; error?: string }>;
  updateTask?(input: McpUpdateTaskInput): Promise<{ task?: McpTaskSummary; error?: string }>;
  commentTask?(taskId: string, text: string): Promise<{ ok: boolean; error?: string }>;
  deleteTask?(taskId: string): Promise<{ ok: boolean; removedName?: string; projectId?: string; projectName?: string; error?: string }>;
  contracts?(projectId?: string): Promise<string>;
  finance?(month?: string): Promise<string>;
  myFinance?(month?: string): Promise<string>;
};

export type McpToolSpec = {
  name: string;
  title: string;
  group: "conhecimento" | "operacao" | "escrita" | "gestao";
  description: string;
  roles: UserRole[] | "all";
  requiresWrite?: boolean;
  requiresSuggest?: boolean;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; openWorldHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean };
};

export type McpPromptSpec = {
  name: string;
  title: string;
  description: string;
  roles: UserRole[] | "all";
  arguments: { name: string; description: string; required?: boolean }[];
};

const text = (description: string) => ({ type: "string", description });
const bool = (description: string) => ({ type: "boolean", description });

const STATUS_ENUM = TASK_STATUSES.map((item) => item.value);

export const MCP_TOOLS: McpToolSpec[] = [
  // ---------- Conhecimento e clientes ----------
  {
    name: "quem_sou",
    title: "Ver meu acesso",
    group: "conhecimento",
    description: "Mostra quem é o usuário dono desta conexão, o cargo dele, quantos clientes enxerga e quais ações estão liberadas no Vizantu OS.",
    roles: "all",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "listar_clientes",
    title: "Listar clientes",
    group: "conhecimento",
    description: "Lista os clientes (projetos) que esta conexão pode acessar, com ID, nome, status, cidade e Instagram.",
    roles: "all",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "preparar_conteudo",
    title: "Preparar conteúdo",
    group: "conhecimento",
    description: "Tudo o que é preciso saber antes de criar para um cliente: regras da Vizantu, o que nunca fazer, guia do cliente, momento atual, aprendizados aprovados, padrão do formato, passo a passo e últimos aprovados. Chame sempre antes de escrever.",
    roles: "all",
    inputSchema: {
      type: "object",
      properties: {
        cliente: text("Nome ou ID do cliente."),
        formato: text("Opcional: Reels, Carrossel, Estático ou Stories."),
      },
      required: ["cliente"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "detalhes_cliente",
    title: "Detalhes do cliente",
    group: "conhecimento",
    description: "Abre o dossiê completo do cliente: dados cadastrais, guia, linha do tempo, aprendizados ativos e fontes/reuniões registradas (sem senhas).",
    roles: "all",
    inputSchema: {
      type: "object",
      properties: { cliente: text("Nome ou ID do cliente.") },
      required: ["cliente"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "buscar_na_base",
    title: "Buscar na base",
    group: "conhecimento",
    description: "Procura um assunto na base de conhecimento: processos, regras da Vizantu, mercado pet, aprendizados e clientes.",
    roles: "all",
    inputSchema: {
      type: "object",
      properties: { busca: text("O que procurar, em poucas palavras.") },
      required: ["busca"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "listar_equipe",
    title: "Listar equipe",
    group: "conhecimento",
    description: "Lista as pessoas ativas da equipe e seus cargos. Se informar um cliente, mostra quem cuida dele.",
    roles: "all",
    inputSchema: {
      type: "object",
      properties: { cliente: text("Opcional: nome ou ID do cliente para ver a equipe dele.") },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },

  // ---------- Operação: planos e tarefas ----------
  {
    name: "listar_planos",
    title: "Listar planos mensais",
    group: "operacao",
    description: "Lista os planos mensais e pacotes de captação/criação dos clientes acessíveis, com progresso das entregas.",
    roles: "all",
    inputSchema: {
      type: "object",
      properties: { cliente: text("Opcional: nome ou ID do cliente.") },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "listar_tarefas",
    title: "Listar tarefas",
    group: "operacao",
    description: "Lista demandas do sistema com filtros opcionais por cliente, plano, status, responsável, atrasadas, aguardando aprovação do cliente ou palavra-chave.",
    roles: "all",
    inputSchema: {
      type: "object",
      properties: {
        cliente: text("Opcional: nome ou ID do cliente."),
        plano_id: text("Opcional: ID do plano mensal."),
        status: { type: "string", enum: STATUS_ENUM, description: "Opcional: filtrar por status específico." },
        responsavel: text("Opcional: nome do responsável ou 'eu' para as minhas tarefas."),
        apenas_atrasadas: bool("Se true, traz só tarefas atrasadas."),
        aguardando_aprovacao: bool("Se true, traz só tarefas esperando retorno do cliente (aprovacao_copy ou para_aprovacao)."),
        busca: text("Opcional: filtrar por trecho do nome ou descrição."),
        limite: { type: "integer", minimum: 1, maximum: 60, description: "Máximo de tarefas retornadas (padrão 30)." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "ver_tarefa",
    title: "Ver detalhes da tarefa",
    group: "operacao",
    description: "Abre todos os detalhes de uma demanda: código, título, texto/roteiro/legenda completo, formato, canal, responsável, prazo, link do Drive, comentários e retornos de aprovação do cliente.",
    roles: "all",
    inputSchema: {
      type: "object",
      properties: { tarefa_id: text("ID da tarefa (retornado por listar_tarefas).") },
      required: ["tarefa_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },

  // ---------- Escrita operacional ----------
  {
    name: "criar_tarefa",
    title: "Criar demanda/conteúdo",
    group: "escrita",
    description: "Cria uma nova demanda no cliente certo. Informe um título descritivo (sem inventar código/número) e o formato correto (Reels, Carrossel, Estático, Stories etc.): o banco gera o código oficial (ex.: V1 · Título). Sempre confira o projeto antes de gravar.",
    roles: "all",
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: {
        cliente: text("Nome ou ID do cliente dono do material."),
        titulo: text("Título descritivo da demanda, sem código/número (o banco gera SIGLA + número)."),
        formato: text("Formato da peça: Reels, Vídeo, Carrossel, Estático, Stories, Anúncio etc."),
        canal: text("Opcional: canal de publicação (ex.: Instagram, TikTok, WhatsApp)."),
        texto: text("Opcional: roteiro, legenda, direcionamento ou briefing completo da peça."),
        status: { type: "string", enum: STATUS_ENUM, description: "Opcional: status inicial (padrão: rascunho)." },
        prazo: text("Opcional: data de prazo no formato YYYY-MM-DD."),
        responsavel: text("Opcional: nome ou ID do responsável."),
        plano: text("Opcional: ID ou mês (YYYY-MM) do plano mensal."),
        drive_link: text("Opcional: link de pasta ou arquivo no Drive."),
      },
      required: ["cliente", "titulo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "atualizar_tarefa",
    title: "Editar demanda",
    group: "escrita",
    description: "Atualiza título, texto/roteiro/legenda, status, prazo, responsável, formato, canal, plano ou link do Drive de uma tarefa existente. Leia a tarefa com ver_tarefa antes de editar para preservar trechos aceitos.",
    roles: "all",
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: {
        tarefa_id: text("ID da tarefa."),
        titulo: text("Opcional: novo título (mantém o número da demanda)."),
        texto: text("Opcional: novo texto/roteiro/legenda/direcionamento."),
        status: { type: "string", enum: STATUS_ENUM, description: "Opcional: novo status da esteira." },
        prazo: text("Opcional: nova data YYYY-MM-DD (ou vazio para remover)."),
        responsavel: text("Opcional: nome/ID do responsável (ou vazio para remover)."),
        formato: text("Opcional: novo formato."),
        canal: text("Opcional: novo canal."),
        plano: text("Opcional: ID ou mês YYYY-MM do plano."),
        drive_link: text("Opcional: link do Drive."),
      },
      required: ["tarefa_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "comentar_tarefa",
    title: "Comentar em tarefa",
    group: "escrita",
    description: "Registra um comentário em uma tarefa (ex.: registro de decisão, observação de ajuste, resumo de alinhamento). Não finge aprovação do cliente.",
    roles: "all",
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: {
        tarefa_id: text("ID da tarefa."),
        comentario: text("Texto do comentário."),
      },
      required: ["tarefa_id", "comentario"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "apagar_tarefa",
    title: "Apagar tarefa",
    group: "escrita",
    description: "Exclui uma tarefa simples (nunca apaga projeto nem plano). Disponível apenas para cargos com permissão de planejamento (dono, gestor, social media) ou para demandas criadas pelo próprio agente. Exige confirmar=true.",
    roles: ["dono", "gestor", "social_media", "agente"],
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: {
        tarefa_id: text("ID da tarefa a excluir."),
        confirmar: bool("Obrigatório enviar true para confirmar a exclusão da tarefa."),
      },
      required: ["tarefa_id", "confirmar"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "sugerir_aprendizado",
    title: "Sugerir aprendizado",
    group: "escrita",
    description: "Guarda uma sugestão curta para a base de conhecimento. Ela só passa a valer depois que o dono aprova. Uma ideia por vez, sem senha nem dado pessoal.",
    roles: "all",
    requiresSuggest: true,
    inputSchema: {
      type: "object",
      properties: {
        texto: text("O que precisa ser lembrado, em uma ou duas frases."),
        cliente: text("Nome do cliente, se valer só para ele."),
        assunto: { type: "string", enum: ["vizantu", "pet"], description: "Sem cliente: se vale para a Vizantu ou para o mercado pet." },
        origem: text("De onde veio. Exemplo: reunião de 12/12."),
      },
      required: ["texto"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },

  // ---------- Gestão e financeiro (restritos por cargo) ----------
  {
    name: "resumo_contratos",
    title: "Ver contratos",
    group: "gestao",
    description: "Lista os contratos dos clientes (status, serviço, valor e vigência). Disponível apenas para Dono e Gestor.",
    roles: ["dono", "gestor"],
    inputSchema: {
      type: "object",
      properties: { cliente: text("Opcional: filtrar por nome ou ID do cliente.") },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "resumo_financeiro",
    title: "Ver financeiro da agência",
    group: "gestao",
    description: "Resumo financeiro da agência: receita prevista em contratos por mês e produção/fechamentos da equipe. Exclusivo do Dono (somente leitura).",
    roles: ["dono"],
    inputSchema: {
      type: "object",
      properties: { mes: text("Opcional: competência no formato YYYY-MM (padrão: mês atual).") },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "meu_financeiro",
    title: "Ver meu extrato",
    group: "gestao",
    description: "Mostra o extrato de produção e fechamentos do próprio diretor criativo dono desta conexão.",
    roles: ["diretor_criativo"],
    inputSchema: {
      type: "object",
      properties: { mes: text("Opcional: competência no formato YYYY-MM (padrão: mês atual).") },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

export const MCP_PROMPTS: McpPromptSpec[] = [
  {
    name: "criar_conteudo",
    title: "Criar conteúdo no padrão Vizantu",
    description: "Prepara o dossiê do cliente e gera legenda, roteiro de Reels, carrossel, estático ou stories seguindo 100% as diretrizes da Vizantu.",
    roles: "all",
    arguments: [
      { name: "cliente", description: "Nome do cliente", required: true },
      { name: "formato", description: "Formato: Reels, Carrossel, Estático ou Stories", required: true },
      { name: "tema", description: "Tema, ideia ou objetivo específico (opcional)", required: false },
    ],
  },
  {
    name: "validar_ajustes_cliente",
    title: "Validar ajustes do cliente",
    description: "Aplica o processo oficial de validação de ajustes: lê a peça, classifica o retorno do cliente, preserva o que foi aceito e indica o próximo status correto.",
    roles: "all",
    arguments: [
      { name: "cliente", description: "Nome do cliente", required: true },
      { name: "tarefa_id", description: "ID da tarefa específica (opcional)", required: false },
    ],
  },
  {
    name: "montar_pauta_mes",
    title: "Montar pauta mensal",
    description: "Cruza guia do cliente, linha do tempo, últimos aprovados e plano do mês para propor uma pauta alinhada à estratégia.",
    roles: "all",
    arguments: [
      { name: "cliente", description: "Nome do cliente", required: true },
      { name: "mes", description: "Mês de referência (ex.: 2027-01)", required: false },
    ],
  },
  {
    name: "resumo_operacao",
    title: "Panorama da operação",
    description: "Levanta tarefas atrasadas, peças esperando aprovação do cliente, itens travados e prioridades da semana.",
    roles: "all",
    arguments: [{ name: "cliente", description: "Filtrar por cliente (opcional)", required: false }],
  },
  {
    name: "visao_dono",
    title: "Visão executiva do dono",
    description: "Relatório completo para o dono: carteira financeira do mês, contratos, produção da equipe, atrasos e aprovações pendentes.",
    roles: ["dono"],
    arguments: [{ name: "mes", description: "Competência YYYY-MM (opcional)", required: false }],
  },
];

function roleAllows(roles: UserRole[] | "all", role?: UserRole): boolean {
  if (roles === "all") return true;
  return Boolean(role && roles.includes(role));
}

function toolEnabled(tool: McpToolSpec, access: McpAccess): boolean {
  const role = access.member?.role;
  if (!roleAllows(tool.roles, role)) return false;
  if (tool.requiresSuggest && !access.canSuggest) return false;
  if (tool.requiresWrite && !access.canWrite) return false;
  // Se o handler não existe no McpAccess (ex.: mock simples), não anuncia a ferramenta.
  switch (tool.name) {
    case "quem_sou": return Boolean(access.member);
    case "detalhes_cliente": return Boolean(access.clientDetails);
    case "listar_equipe": return Boolean(access.team);
    case "listar_planos": return Boolean(access.plans);
    case "listar_tarefas": return Boolean(access.tasks);
    case "ver_tarefa": return Boolean(access.task);
    case "criar_tarefa": return Boolean(access.createTask);
    case "atualizar_tarefa": return Boolean(access.updateTask);
    case "comentar_tarefa": return Boolean(access.commentTask);
    case "apagar_tarefa": return Boolean(access.deleteTask && role && (podePlanejar(role) || role === "agente"));
    case "resumo_contratos": return Boolean(access.contracts && role && podeVer(role, "contratos"));
    case "resumo_financeiro": return Boolean(access.finance && role && podeVer(role, "financeiro"));
    case "meu_financeiro": return Boolean(access.myFinance && role && podeVer(role, "meu_financeiro"));
    default: return true;
  }
}

export function toolsForRole(role: UserRole, options: { canWrite?: boolean; canSuggest?: boolean } = {}): McpToolSpec[] {
  const canWrite = options.canWrite !== false;
  const canSuggest = options.canSuggest !== false;
  return MCP_TOOLS.filter((tool) => {
    if (!roleAllows(tool.roles, role)) return false;
    if (tool.requiresWrite && !canWrite) return false;
    if (tool.requiresSuggest && !canSuggest) return false;
    if (tool.name === "resumo_contratos" && !podeVer(role, "contratos")) return false;
    if (tool.name === "resumo_financeiro" && !podeVer(role, "financeiro")) return false;
    if (tool.name === "meu_financeiro" && !podeVer(role, "meu_financeiro")) return false;
    return true;
  });
}

function buildInstructions(access: McpAccess): string {
  const role = access.member?.role;
  const lines = [
    "Este é o servidor MCP oficial do Vizantu OS, o sistema da agência Vizantu (performance e vendas para negócios pet).",
    "Regras obrigatórias:",
    "1. Antes de criar ou revisar qualquer conteúdo de um cliente, chame preparar_conteudo e siga rigorosamente o guia, o padrão do formato, o passo a passo e as regras de 'O que nunca fazer'.",
    "2. Nunca invente fato, preço, resultado, prazo ou depoimento. Se faltar uma informação decisiva, pergunte em uma frase.",
    "3. Nomenclatura de demandas: toda demanda usa 'SIGLA + número · Título' (V=Vídeo/Reels, C=Carrossel, E=Estático, S=Stories). Ao usar criar_tarefa, envie o título descritivo e o formato correto sem inventar número — o banco gera o código oficial.",
    "4. Projeto do cliente: sempre confirme o cliente correto antes de criar, editar ou apagar qualquer demanda. Nunca escolha cliente por suposição. Depois de gravar, informe o código oficial e o projeto salvo.",
    "5. Ajustes do cliente: antes de reescrever uma peça com ajuste, abra ver_tarefa e leia o comentário literal. Ajuste explícito executado, mudança de data ou adaptação de fala na gravação não exigem nova aprovação automática; mudança relevante de mensagem exige. Preserve o que já foi aceito e nunca finja aprovação do cliente.",
    "6. Senhas/credenciais de clientes nunca são expostas aqui e projetos inteiros nunca são apagados pelo MCP.",
  ];
  if (access.member) {
    lines.push(`Conexão autenticada como ${access.member.name} (${ROLE_LABELS.get(access.member.role) ?? access.member.role}).`);
  }
  if (role && podeVer(role, "financeiro")) {
    lines.push("Acesso administrativo ativo: resumo_financeiro e resumo_contratos estão liberados para esta conexão.");
  }
  if (access.canSuggest) {
    lines.push("Quando a pessoa corrigir você ou contar uma preferência que vale para as próximas vezes, ofereça registrar com sugerir_aprendizado.");
  }
  return lines.join("\n");
}

type Message = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> };
export type McpReply = { status: number; body?: unknown };

/** Exato, depois por parte do nome. Dois candidatos viram pergunta, nunca chute. */
function findClient(clients: McpClient[], asked: string): McpClient | string {
  const wanted = fold(asked);
  const exact = clients.filter((client) => client.id === asked || fold(client.name) === wanted);
  const found = exact.length ? exact : wanted ? clients.filter((client) => fold(client.name).includes(wanted)) : [];
  if (found.length === 1) return found[0];
  const names = (found.length ? found : clients).map((client) => client.name).join(", ");
  return found.length
    ? `Há mais de um cliente com esse nome: ${names}. Qual deles?`
    : `Não encontrei "${asked.slice(0, 80)}". Clientes desta conexão: ${names || "nenhum"}.`;
}

function formatTaskLine(task: McpTaskSummary): string {
  const parts = [
    `[${task.id}]`,
    task.name,
    task.projectName,
    STATUS_LABELS.get(task.status) ?? task.status,
    task.formats.length ? task.formats.join("/") : "",
    task.assigneeName || "sem responsável",
    task.dueDate ? `prazo ${task.dueDate}${task.overdue ? " (ATRASADA)" : ""}` : "sem prazo",
  ];
  return `- ${parts.filter(Boolean).join(" | ")}`;
}

async function callTool(name: string, args: Record<string, unknown>, access: McpAccess): Promise<{ text: string; isError?: boolean }> {
  const spec = MCP_TOOLS.find((tool) => tool.name === name);
  if (!spec) return { text: "Ferramenta desconhecida.", isError: true };
  if (!toolEnabled(spec, access)) {
    if (name === "sugerir_aprendizado" && !access.canSuggest) return { text: "Esta conexão só lê a base.", isError: true };
    if (spec.requiresWrite && !access.canWrite) return { text: "Esta conexão está em modo somente leitura (escrita desativada).", isError: true };
    return { text: "Esta ferramenta não está liberada para o cargo ou configuração desta conexão.", isError: true };
  }

  const read = (key: string, max = 200) => (typeof args[key] === "string" ? (args[key] as string).trim().slice(0, max) : "");
  const readOptional = (key: string, max = 200) => (typeof args[key] === "string" ? (args[key] as string).trim().slice(0, max) : undefined);

  if (name === "quem_sou") {
    const clients = await access.clients();
    const enabled = MCP_TOOLS.filter((tool) => toolEnabled(tool, access)).map((tool) => tool.name);
    const member = access.member!;
    await access.log("leu", "quem_sou");
    return {
      text: [
        `Usuário: ${member.name}`,
        `Cargo: ${ROLE_LABELS.get(member.role) ?? member.role} (${member.role})`,
        `Clientes acessíveis: ${clients.length}`,
        `Pode criar/editar demandas: ${access.canWrite ? "sim" : "não"}`,
        `Pode apagar tarefas simples: ${access.canWrite && (podePlanejar(member.role) || member.role === "agente") ? "sim" : "não"}`,
        `Pode ver contratos: ${podeVer(member.role, "contratos") ? "sim" : "não"}`,
        `Pode ver financeiro da agência: ${podeVer(member.role, "financeiro") ? "sim" : "não"}`,
        `Pode sugerir aprendizados: ${access.canSuggest ? "sim" : "não"}`,
        `Ferramentas liberadas (${enabled.length}): ${enabled.join(", ")}`,
      ].join("\n"),
    };
  }

  if (name === "listar_clientes") {
    const clients = await access.clients();
    await access.log("listou", "Lista de clientes");
    return {
      text: clients.length
        ? clients
          .map((client) => {
            const extra = [client.status, client.instagram, client.city].filter(Boolean).join(" · ");
            return `- ${client.name} (id: ${client.id})${extra ? ` — ${extra}` : ""}`;
          })
          .join("\n")
        : "Nenhum cliente liberado para esta conexão.",
    };
  }

  if (name === "preparar_conteudo") {
    const client = findClient(await access.clients(), read("cliente"));
    if (typeof client === "string") return { text: client, isError: true };
    const format = read("formato", 40);
    const brief = await access.brief(client.id, format);
    await access.log("leu", format, client.id);
    return { text: brief.text };
  }

  if (name === "detalhes_cliente") {
    const client = findClient(await access.clients(), read("cliente"));
    if (typeof client === "string") return { text: client, isError: true };
    const details = await access.clientDetails!(client.id);
    await access.log("leu", "detalhes do cliente", client.id);
    return { text: details };
  }

  if (name === "buscar_na_base") {
    const query = read("busca");
    if (!query) return { text: "Diga o que procurar.", isError: true };
    const found = await access.search(query);
    await access.log("buscou", query);
    return { text: found.length ? found.map((item) => `**${item.title}**\n${item.text}`).join("\n\n") : "Nada na base sobre isso." };
  }

  if (name === "listar_equipe") {
    const askedClient = read("cliente");
    let client: McpClient | undefined;
    if (askedClient) {
      const found = findClient(await access.clients(), askedClient);
      if (typeof found === "string") return { text: found, isError: true };
      client = found;
    }
    const members = await access.team!(client?.id);
    await access.log("listou", client ? `Equipe de ${client.name}` : "Equipe", client?.id);
    return {
      text: members.length
        ? members.map((item) => `- ${item.name} (${ROLE_LABELS.get(item.role) ?? item.role}) — id: ${item.id}`).join("\n")
        : client
          ? `Nenhum membro específico atribuído à equipe de ${client.name}.`
          : "Nenhum membro ativo encontrado.",
    };
  }

  if (name === "listar_planos") {
    const askedClient = read("cliente");
    let client: McpClient | undefined;
    if (askedClient) {
      const found = findClient(await access.clients(), askedClient);
      if (typeof found === "string") return { text: found, isError: true };
      client = found;
    }
    const plans = await access.plans!(client?.id);
    await access.log("listou", client ? `Planos de ${client.name}` : "Planos mensais", client?.id);
    if (!plans.length) return { text: client ? `Nenhum plano encontrado para ${client.name}.` : "Nenhum plano mensal encontrado." };
    return {
      text: plans
        .map((plan) => {
          const pkgText = plan.packages.length ? ` | pacotes: ${plan.packages.map((p) => p.label).join(", ")}` : "";
          const stage = plan.stage ? ` | fase: ${plan.stage}` : "";
          return `- [${plan.id}] ${plan.projectName} · ${plan.title}${plan.month ? ` (${plan.month})` : ""} | ${plan.doneTasks}/${plan.totalTasks} entregas${stage}${pkgText}`;
        })
        .join("\n"),
    };
  }

  if (name === "listar_tarefas") {
    const askedClient = read("cliente");
    let client: McpClient | undefined;
    if (askedClient) {
      const found = findClient(await access.clients(), askedClient);
      if (typeof found === "string") return { text: found, isError: true };
      client = found;
    }
    const status = read("status", 40);
    if (status && !VALID_STATUSES.has(status)) return { text: `Status inválido. Use um de: ${STATUS_ENUM.join(", ")}.`, isError: true };
    const limit = typeof args.limite === "number" && Number.isFinite(args.limite) ? Math.max(1, Math.min(60, Math.round(args.limite))) : 30;
    const tasks = await access.tasks!({
      projectId: client?.id,
      planId: read("plano_id", 80) || undefined,
      status: status || undefined,
      assignee: read("responsavel", 80) || undefined,
      onlyOverdue: args.apenas_atrasadas === true,
      onlyWaitingApproval: args.aguardando_aprovacao === true,
      query: read("busca", 120) || undefined,
      limit,
    });
    const detail = [
      client ? client.name : "todas",
      args.apenas_atrasadas === true ? "atrasadas" : "",
      args.aguardando_aprovacao === true ? "aguardando aprovação" : "",
      status,
    ].filter(Boolean).join(", ");
    await access.log("listou", `Tarefas (${detail})`, client?.id);
    return {
      text: tasks.length
        ? `Encontradas ${tasks.length} tarefa(s):\n${tasks.map(formatTaskLine).join("\n")}`
        : "Nenhuma tarefa encontrada com esses filtros.",
    };
  }

  if (name === "ver_tarefa") {
    const taskId = read("tarefa_id", 80);
    if (!taskId) return { text: "Informe o tarefa_id.", isError: true };
    const task = await access.task!(taskId);
    if (!task) return { text: "Tarefa não encontrada ou fora do seu acesso.", isError: true };
    await access.log("leu", task.name, task.projectId);
    const sections = [
      `## ${task.name}`,
      `ID: ${task.id}`,
      `Cliente: ${task.projectName} (${task.projectId})`,
      `Status: ${STATUS_LABELS.get(task.status) ?? task.status} (${task.status})`,
      `Formato: ${task.formats.join(", ") || "não definido"}${task.channels.length ? ` | Canal: ${task.channels.join(", ")}` : ""}`,
      `Responsável: ${task.assigneeName || "sem responsável"} | Prazo: ${task.dueDate || "sem prazo"}${task.overdue ? " (ATRASADA)" : ""}`,
      task.planTitle ? `Plano: ${task.planTitle} (${task.planId})` : "",
      task.driveLink ? `Link do Drive: ${task.driveLink}` : "",
      "",
      "### Texto / Roteiro / Legenda / Direcionamento",
      task.description?.trim() || "(vazio)",
    ];
    if (task.approvals.length) {
      sections.push(
        "",
        "### Retornos de aprovação do cliente",
        ...task.approvals.map((item) => `- [${item.stage}] ${item.status}${item.reviewer ? ` por ${item.reviewer}` : ""}${item.updatedAt ? ` (${item.updatedAt.slice(0, 10)})` : ""}${item.comment ? `: "${item.comment}"` : ""}`),
      );
    }
    if (task.comments.length) {
      sections.push(
        "",
        "### Comentários recentes",
        ...task.comments.slice(-10).map((item) => `- ${item.author} (${item.createdAt.slice(0, 10)}): ${item.text}`),
      );
    }
    return { text: sections.filter((line) => line !== undefined).join("\n") };
  }

  if (name === "criar_tarefa") {
    const client = findClient(await access.clients(), read("cliente"));
    if (typeof client === "string") return { text: client, isError: true };
    const title = read("titulo", 200);
    if (!title) return { text: "Informe um título descritivo para a demanda.", isError: true };
    const status = read("status", 40);
    if (status && !VALID_STATUSES.has(status)) return { text: `Status inválido. Use um de: ${STATUS_ENUM.join(", ")}.`, isError: true };
    const dueDate = read("prazo", 20);
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return { text: "Prazo inválido. Use YYYY-MM-DD.", isError: true };
    const result = await access.createTask!({
      projectId: client.id,
      title,
      format: read("formato", 60) || undefined,
      channel: read("canal", 60) || undefined,
      description: readOptional("texto", 20_000),
      status: (status as TaskStatus) || undefined,
      dueDate: dueDate || undefined,
      assignee: read("responsavel", 80) || undefined,
      plan: read("plano", 80) || undefined,
      driveLink: read("drive_link", 500) || undefined,
    });
    if (result.error || !result.task) return { text: result.error || "Não foi possível criar a demanda.", isError: true };
    await access.log("criou", result.task.name, client.id);
    return {
      text: [
        `Demanda criada com sucesso:`,
        `- Nome oficial (gerado pelo banco): ${result.task.name}`,
        `- ID: ${result.task.id}`,
        `- Projeto salvo: ${result.task.projectName}`,
        `- Status: ${STATUS_LABELS.get(result.task.status) ?? result.task.status}`,
        `- Formato: ${result.task.formats.join(", ") || "não informado (T)"}`,
        `- Responsável: ${result.task.assigneeName || "sem responsável"}`,
        `- Prazo: ${result.task.dueDate || "sem prazo"}`,
      ].join("\n"),
    };
  }

  if (name === "atualizar_tarefa") {
    const taskId = read("tarefa_id", 80);
    if (!taskId) return { text: "Informe o tarefa_id.", isError: true };
    const status = readOptional("status", 40);
    if (status && !VALID_STATUSES.has(status)) return { text: `Status inválido. Use um de: ${STATUS_ENUM.join(", ")}.`, isError: true };
    const dueDate = args.prazo === "" ? null : readOptional("prazo", 20);
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return { text: "Prazo inválido. Use YYYY-MM-DD.", isError: true };
    const result = await access.updateTask!({
      taskId,
      title: readOptional("titulo", 200),
      description: readOptional("texto", 20_000),
      status: status as TaskStatus | undefined,
      dueDate,
      assignee: args.responsavel === "" ? null : readOptional("responsavel", 80),
      format: readOptional("formato", 60),
      channel: readOptional("canal", 60),
      plan: args.plano === "" ? null : readOptional("plano", 80),
      driveLink: args.drive_link === "" ? null : readOptional("drive_link", 500),
    });
    if (result.error || !result.task) return { text: result.error || "Não foi possível atualizar a tarefa.", isError: true };
    await access.log("editou", result.task.name, result.task.projectId);
    return {
      text: [
        `Tarefa atualizada e conferida no banco:`,
        `- Nome oficial: ${result.task.name}`,
        `- ID: ${result.task.id}`,
        `- Projeto: ${result.task.projectName}`,
        `- Status: ${STATUS_LABELS.get(result.task.status) ?? result.task.status}`,
        `- Formato: ${result.task.formats.join(", ") || "sem formato"}`,
        `- Responsável: ${result.task.assigneeName || "sem responsável"}`,
        `- Prazo: ${result.task.dueDate || "sem prazo"}`,
      ].join("\n"),
    };
  }

  if (name === "comentar_tarefa") {
    const taskId = read("tarefa_id", 80);
    const comment = read("comentario", 5000);
    if (!taskId || !comment) return { text: "Informe tarefa_id e comentario.", isError: true };
    const result = await access.commentTask!(taskId, comment);
    if (!result.ok) return { text: result.error || "Não foi possível comentar na tarefa.", isError: true };
    await access.log("comentou", comment.slice(0, 120));
    return { text: "Comentário registrado na tarefa." };
  }

  if (name === "apagar_tarefa") {
    const taskId = read("tarefa_id", 80);
    if (!taskId) return { text: "Informe o tarefa_id.", isError: true };
    if (args.confirmar !== true) return { text: "Para apagar uma tarefa, envie confirmar: true.", isError: true };
    const result = await access.deleteTask!(taskId);
    if (!result.ok) return { text: result.error || "Não foi possível apagar a tarefa.", isError: true };
    await access.log("apagou", result.removedName || taskId, result.projectId);
    return { text: `Tarefa apagada: ${result.removedName || taskId}${result.projectName ? ` (${result.projectName})` : ""}.` };
  }

  if (name === "sugerir_aprendizado") {
    const asked = read("cliente");
    const client = asked ? findClient(await access.clients(), asked) : undefined;
    if (typeof client === "string") return { text: client, isError: true };
    const problem = await access.suggest({
      text: read("texto", 2000),
      area: client ? "cliente" : read("assunto") || "vizantu",
      projectId: client?.id,
      origin: read("origem"),
    });
    if (problem) return { text: problem, isError: true };
    await access.log("sugeriu", "", client?.id);
    return { text: "Sugestão enviada. Ela passa a valer quando o dono aprovar." };
  }

  if (name === "resumo_contratos") {
    const askedClient = read("cliente");
    let client: McpClient | undefined;
    if (askedClient) {
      const found = findClient(await access.clients(), askedClient);
      if (typeof found === "string") return { text: found, isError: true };
      client = found;
    }
    const textReply = await access.contracts!(client?.id);
    await access.log("leu", client ? `Contratos de ${client.name}` : "Contratos", client?.id);
    return { text: textReply };
  }

  if (name === "resumo_financeiro") {
    const month = read("mes", 7);
    if (month && !/^\d{4}-\d{2}$/.test(month)) return { text: "Informe o mês no formato YYYY-MM.", isError: true };
    const textReply = await access.finance!(month || undefined);
    await access.log("financeiro", month || "mês atual");
    return { text: textReply };
  }

  if (name === "meu_financeiro") {
    const month = read("mes", 7);
    if (month && !/^\d{4}-\d{2}$/.test(month)) return { text: "Informe o mês no formato YYYY-MM.", isError: true };
    const textReply = await access.myFinance!(month || undefined);
    await access.log("financeiro", `meu extrato (${month || "mês atual"})`);
    return { text: textReply };
  }

  return { text: "Ferramenta desconhecida.", isError: true };
}

async function getPrompt(name: string, args: Record<string, unknown>, access: McpAccess): Promise<{ description: string; messages: { role: "user"; content: { type: "text"; text: string } }[] } | string> {
  const prompt = MCP_PROMPTS.find((item) => item.name === name);
  if (!prompt || !roleAllows(prompt.roles, access.member?.role)) return "Prompt não encontrado ou sem acesso.";
  const read = (key: string) => (typeof args[key] === "string" ? (args[key] as string).trim() : "");
  const cliente = read("cliente");
  const formato = read("formato");
  const tema = read("tema");
  const mes = read("mes");
  const tarefaId = read("tarefa_id");

  await access.log("prompt", [name, cliente, formato].filter(Boolean).join(" · "));

  if (name === "criar_conteudo") {
    if (!cliente) return "Informe o argumento 'cliente'.";
    return {
      description: prompt.description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Quero criar um conteúdo de ${formato || "formato a definir"} para o cliente "${cliente}"${tema ? ` com foco em: ${tema}` : ""}.`,
              "Siga exatamente esta ordem:",
              `1. Chame preparar_conteudo(cliente="${cliente}"${formato ? `, formato="${formato}"` : ""}).`,
              "2. Siga rigorosamente o guia do cliente, 'O que nunca fazer', o padrão do formato, o passo a passo e os aprendizados aprovados.",
              "3. Se for vídeo/Reels, separe Roteiro (pronto para teleprompter, só o falado) de Direcionamento e Legenda.",
              "4. Entregue pronto para copiar. Se eu pedir para salvar no sistema, use criar_tarefa no projeto certo e me mostre o código oficial gerado pelo banco.",
            ].join("\n"),
          },
        },
      ],
    };
  }

  if (name === "validar_ajustes_cliente") {
    if (!cliente) return "Informe o argumento 'cliente'.";
    return {
      description: prompt.description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Preciso validar os ajustes do cliente "${cliente}"${tarefaId ? ` na tarefa ${tarefaId}` : ""}.`,
              "Siga o processo oficial da Vizantu:",
              tarefaId
                ? `1. Chame ver_tarefa(tarefa_id="${tarefaId}") e preparar_conteudo(cliente="${cliente}").`
                : `1. Chame listar_tarefas(cliente="${cliente}", aguardando_aprovacao=true) e listar_tarefas(cliente="${cliente}", status="ajuste") para localizar as peças, depois abra cada uma com ver_tarefa.`,
              "2. Classifique cada retorno pelo significado do comentário (mudança só de data, troca explícita de palavra/trecho, liberdade de fala na gravação, ou mudança relevante de mensagem).",
              "3. Preserve textos aceitos, não exija nova aprovação para ajuste literal cumprido ou mudança só de data, e nunca finja aprovação do cliente.",
              "4. Monte a tabela por peça: pedido → mudança necessária → decisão → próximo status.",
            ].join("\n"),
          },
        },
      ],
    };
  }

  if (name === "montar_pauta_mes") {
    if (!cliente) return "Informe o argumento 'cliente'.";
    return {
      description: prompt.description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Monte a pauta${mes ? ` do mês ${mes}` : " do próximo mês"} para o cliente "${cliente}".`,
              `1. Chame detalhes_cliente(cliente="${cliente}"), preparar_conteudo(cliente="${cliente}") e listar_planos(cliente="${cliente}").`,
              "2. Evite repetir temas dos últimos aprovados e alinhe cada ideia ao objetivo atual da linha do tempo do cliente.",
              "3. Para cada sugestão, indique formato (Reels, Carrossel, Estático ou Stories), gancho principal, objetivo e CTA.",
              "4. Só grave as demandas com criar_tarefa depois que eu aprovar a pauta.",
            ].join("\n"),
          },
        },
      ],
    };
  }

  if (name === "resumo_operacao") {
    return {
      description: prompt.description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Faça um panorama claro da operação${cliente ? ` de "${cliente}"` : " da agência"}.`,
              `1. Chame listar_tarefas(${cliente ? `cliente="${cliente}", ` : ""}apenas_atrasadas=true), listar_tarefas(${cliente ? `cliente="${cliente}", ` : ""}aguardando_aprovacao=true) e listar_tarefas(${cliente ? `cliente="${cliente}", ` : ""}status="problema").`,
              "2. Destaque primeiro o que está atrasado ou travado, depois o que depende de resposta do cliente, e feche com as 3 prioridades práticas.",
            ].join("\n"),
          },
        },
      ],
    };
  }

  return {
    description: prompt.description,
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: [
            `Gere uma visão executiva completa da Vizantu${mes ? ` para ${mes}` : " para o mês atual"}.`,
            `1. Chame resumo_financeiro(${mes ? `mes="${mes}"` : ""}), resumo_contratos(), listar_tarefas(apenas_atrasadas=true) e listar_tarefas(aguardando_aprovacao=true).`,
            "2. Entregue um resumo direto com: receita prevista do mês, contratos ativos/pendentes, custo de produção da equipe, gargalos operacionais e ações recomendadas.",
          ].join("\n"),
        },
      },
    ],
  };
}

export async function handleMcp(message: Message, headers: Headers, access: McpAccess): Promise<McpReply> {
  const { id, method } = message ?? {};
  const params = message?.params && typeof message.params === "object" ? message.params : {};
  const fail = (code: number, reason: string, status = 200, data?: unknown): McpReply => ({
    status,
    body: { jsonrpc: "2.0", id: id ?? null, error: { code, message: reason, ...(data ? { data } : {}) } },
  });
  if (message?.jsonrpc !== "2.0" || typeof method !== "string") return fail(-32600, "Pedido inválido.", 400);
  if (id === undefined) return { status: 202 };

  const meta = params._meta as Record<string, unknown> | undefined;
  const version = meta?.[VERSION_KEY];
  const modern = version !== undefined;
  if (modern) {
    if (version !== MODERN) return fail(-32022, "Unsupported protocol version", 400, { supported: [MODERN, ...LEGACY], requested: version });
    const mismatch = headers.get("mcp-protocol-version") !== version ? "MCP-Protocol-Version"
      : headers.get("mcp-method") !== method ? "Mcp-Method"
        : method === "tools/call" && headers.get("mcp-name") !== params.name ? "Mcp-Name" : "";
    if (mismatch) return fail(-32020, `Header mismatch: ${mismatch}`, 400);
  }
  const ok = (result: Record<string, unknown>): McpReply => ({ status: 200, body: { jsonrpc: "2.0", id, result: modern ? { resultType: "complete", ...result } : result } });
  const serverInfo = { name: "vizantu-os", title: "Vizantu OS MCP", version: "2.0.0" };
  const instructions = buildInstructions(access);
  const tools = MCP_TOOLS.filter((tool) => toolEnabled(tool, access)).map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }));
  const prompts = MCP_PROMPTS.filter((prompt) => roleAllows(prompt.roles, access.member?.role)).map(({ name, title, description, arguments: args }) => ({ name, title, description, arguments: args }));
  const capabilities = { tools: {}, prompts: {} };
  const cache = modern ? { ttlMs: 300_000, cacheScope: "private" } : {};

  if (method === "initialize") {
    const asked = params.protocolVersion;
    return ok({ protocolVersion: LEGACY.includes(asked as string) ? asked : LEGACY[0], capabilities, serverInfo, instructions });
  }
  if (method === "server/discover") return ok({ supportedVersions: [MODERN, ...LEGACY], capabilities, serverInfo, instructions, _meta: { "io.modelcontextprotocol/serverInfo": serverInfo }, ...cache });
  if (method === "ping") return ok({});
  if (method === "tools/list") return ok({ tools, ...cache });
  if (method === "tools/call") {
    const name = String(params.name ?? "");
    if (!MCP_TOOLS.some((tool) => tool.name === name)) return fail(-32602, "Ferramenta desconhecida.");
    const args = params.arguments && typeof params.arguments === "object" ? (params.arguments as Record<string, unknown>) : {};
    const result = await callTool(name, args, access);
    return ok({ content: [{ type: "text", text: result.text }], isError: Boolean(result.isError) });
  }
  if (method === "prompts/list") return ok({ prompts, ...cache });
  if (method === "prompts/get") {
    const name = String(params.name ?? "");
    const args = params.arguments && typeof params.arguments === "object" ? (params.arguments as Record<string, unknown>) : {};
    const result = await getPrompt(name, args, access);
    if (typeof result === "string") return fail(-32602, result);
    return ok(result);
  }
  return fail(-32601, "Método desconhecido.", modern ? 404 : 200);
}

// Re-export para manter verificação de permissão acessível onde precisar
export { podeApagarTarefa };
