// Servidor MCP completo do Vizantu OS.
//
// Cada conexão pertence a um membro real da equipe: as ferramentas, prompts e
// dados expostos seguem em tempo real o cargo e o escopo dessa pessoa (ver
// lib/permissions.ts). Senhas de clientes, contratos, financeiro e exclusão de
// projetos nunca entram aqui, nem para o dono: não existe ferramenta para isso.
//
// Protocolo Streamable HTTP (JSON-RPC 2.0): atende a versão atual (2026-07-28)
// e as versões anteriores usadas por Claude Desktop, Claude Code, Claude Web,
// ChatGPT e Gemini CLI (2025-11-25, 2025-06-18, 2025-03-26).

import { PIECE_TYPES } from "../piece-types";
import { podeApagarTarefa, podePlanejar } from "../permissions";
import { asLink, CONTENT_FIELD_RULES, EASY_LANGUAGE_RULE, hardPunctuation, PLAIN_TEXT_RULE, plainScript, plainText, referenceLeftover, referenceLinks, scriptIntruders } from "../content-fields";
import { DESCRIPTION_SECTIONS, parseDescription, type DescriptionSections } from "../description-sections";
import { TASK_STATUSES, USER_ROLES, type TaskStatus, type UserRole } from "../types";
import { fold, type Brief } from "./model";

const PIECE_LABELS = PIECE_TYPES.map((type) => type.label);
const PIECE_RULE = PIECE_TYPES.map((type) => `${type.label}: ${type.hint}`).join(" ");

const MODERN = "2026-07-28";
const MAX_FIELD = 20_000;
const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"];
const VERSION_KEY = "io.modelcontextprotocol/protocolVersion";

const ROLE_LABELS = new Map(USER_ROLES.map((item) => [item.value, item.label]));
const STATUS_LABELS = new Map(TASK_STATUSES.map((item) => [item.value, item.label]));
const VALID_STATUSES = new Set<string>(TASK_STATUSES.map((item) => item.value));

export type McpMember = { id: string; name: string; role: UserRole };
export type McpClient = { id: string; name: string; status?: string; city?: string; instagram?: string };
export type McpTeamMember = { id: string; name: string; role: UserRole; active: boolean };
/** `tasks`: os códigos dos conteúdos que estão no pacote (V1, C2). */
export type McpPackage = { id: string; label: string; kind: "capture" | "creation"; tasks: string[]; assigneeName?: string };
export type McpPackageInput = {
  name?: string;
  kind?: "capture" | "creation";
  /** Nome, ID, "eu" ou "cliente". Null tira o responsável. */
  assignee?: string | null;
  recorder?: string | null;
  date?: string | null;
  /** ID ou código (V1) de cada conteúdo. */
  addTasks?: string[];
  removeTasks?: string[];
};
export type McpPackageResult = { pack?: McpPackage & { projectId: string; projectName: string; planTitle: string }; notes?: string[]; error?: string };
export type McpPlanItem = {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  month?: string;
  status?: string;
  stage?: string;
  packages: McpPackage[];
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
  packageLabel?: string;
  /** Links da referência como estão gravados, sem passar pelo filtro de dados pessoais. */
  references?: string[];
  comments: { author: string; text: string; createdAt: string }[];
  approvals: { stage: string; status: string; comment?: string; reviewer?: string; updatedAt?: string }[];
  createdBy?: string;
};
export type McpCreateTaskInput = {
  projectId: string;
  title: string;
  sections?: Partial<DescriptionSections>;
  package?: string;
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
  sections?: Partial<DescriptionSections>;
  package?: string | null;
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
  createPackage?(projectId: string, plan: string, input: McpPackageInput & { name: string; kind: "capture" | "creation" }): Promise<McpPackageResult>;
  updatePackage?(packageId: string, input: McpPackageInput): Promise<McpPackageResult>;
  deletePackage?(packageId: string): Promise<McpPackageResult>;
  deletePlan?(planId: string): Promise<{ plan?: { title: string; projectId: string; projectName: string }; error?: string }>;
  commentTask?(taskId: string, text: string): Promise<{ ok: boolean; error?: string }>;
  deleteTask?(taskId: string): Promise<{ ok: boolean; removedName?: string; projectId?: string; projectName?: string; error?: string }>;
};

export type McpToolSpec = {
  name: string;
  title: string;
  group: "conhecimento" | "operacao" | "escrita";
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
const PLANNERS = USER_ROLES.map((item) => item.value).filter(podePlanejar);
const FIELD_HELP = Object.fromEntries(CONTENT_FIELD_RULES.map((item) => [item.field, item.rule])) as Record<(typeof CONTENT_FIELD_RULES)[number]["field"], string>;
const taskList = (description: string) => ({ type: "array", items: { type: "string" }, maxItems: 60, description });
const PACKAGE_KIND = { type: "string", enum: ["captacao", "criacao"], description: "captacao: precisa gravar (Reels, vídeo). criacao: só arte (carrossel, estático, stories)." };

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
        formato: { type: "string", enum: PIECE_LABELS, description: "Opcional: tipo de peça." },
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
    description: "Lista os planos mensais dos clientes acessíveis, com o progresso e os pacotes de cada um: ID, tipo e códigos dos conteúdos que estão dentro.",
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
    description: "Abre todos os detalhes de uma demanda: código, título, texto/roteiro/legenda completo, tipo de peça, canal, responsável, prazo, link do Drive, comentários e retornos de aprovação do cliente.",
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
    description: "Cria uma nova demanda no cliente certo. Informe um título descritivo (sem inventar código/número e sem o nome do cliente) e o tipo de peça correto: o banco gera o código oficial (ex.: V1 · Título). Cada parte vai no seu campo: direcionamento, roteiro, legenda e referencias. Sempre confira o projeto antes de gravar.",
    roles: "all",
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: {
        cliente: text("Nome ou ID do cliente dono do material."),
        titulo: text("Título descritivo da demanda, sem código/número (o banco gera SIGLA + número) e sem o nome do cliente no final, que já está no projeto."),
        formato: { type: "string", enum: PIECE_LABELS, description: PIECE_RULE },
        canal: text("Opcional: canal de publicação (ex.: Instagram, TikTok, WhatsApp). Anúncio pago vai no canal Meta."),
        direcionamento: text(FIELD_HELP.Direcionamento),
        roteiro: text(FIELD_HELP.Roteiro),
        legenda: text(FIELD_HELP.Legenda),
        referencias: { type: "array", items: { type: "string", format: "uri" }, maxItems: 20, description: `Opcional. ${FIELD_HELP["Referência"]}` },
        status: { type: "string", enum: STATUS_ENUM, description: "Opcional: status inicial (padrão: rascunho)." },
        prazo: text("Opcional: data de prazo no formato YYYY-MM-DD."),
        responsavel: text("Opcional: nome ou ID do responsável."),
        plano: text("Opcional: ID ou mês (YYYY-MM) do plano mensal."),
        pacote: text("Opcional: ID ou nome de um pacote desse plano. Exige o plano."),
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
    description: "Atualiza uma tarefa existente. Só muda o que for enviado: mandar apenas roteiro não mexe em direcionamento, legenda nem referências. Cada campo enviado substitui o anterior inteiro, e vazio apaga. Leia a tarefa com ver_tarefa antes para preservar trechos aceitos.",
    roles: "all",
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: {
        tarefa_id: text("ID da tarefa."),
        titulo: text("Opcional: novo título, sem o nome do cliente (mantém o número da demanda)."),
        direcionamento: text(FIELD_HELP.Direcionamento),
        roteiro: text(FIELD_HELP.Roteiro),
        legenda: text(FIELD_HELP.Legenda),
        referencias: { type: "array", items: { type: "string", format: "uri" }, maxItems: 20, description: `Opcional. ${FIELD_HELP["Referência"]}` },
        status: { type: "string", enum: STATUS_ENUM, description: "Opcional: novo status da esteira." },
        prazo: text("Opcional: nova data YYYY-MM-DD (ou vazio para remover)."),
        responsavel: text("Opcional: nome/ID do responsável (ou vazio para remover)."),
        formato: { type: "string", enum: PIECE_LABELS, description: `Opcional: novo tipo de peça. ${PIECE_RULE}` },
        canal: text("Opcional: novo canal."),
        plano: text("Opcional: ID ou mês YYYY-MM do plano."),
        pacote: text("Opcional: ID ou nome de um pacote do plano da tarefa (ou vazio para tirar do pacote)."),
        drive_link: text("Opcional: link do Drive."),
      },
      required: ["tarefa_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "criar_pacote",
    title: "Criar pacote",
    group: "escrita",
    description: "Cria um pacote dentro do plano mensal e já coloca os conteúdos nele. Todos precisam ser desse mesmo plano. Um conteúdo fica em um pacote só: se já estava em outro, muda de pacote. Veja antes os pacotes que existem com listar_planos.",
    roles: PLANNERS,
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: {
        cliente: text("Nome ou ID do cliente."),
        plano: text("ID ou mês (YYYY-MM) do plano mensal."),
        nome: text("Nome do pacote. Exemplo: Reels de janeiro."),
        tipo: PACKAGE_KIND,
        tarefas: taskList("Opcional: conteúdos que entram no pacote, pelo ID ou pelo código (V17, C4)."),
        responsavel: text("Opcional: quem edita ou cria. Nome, ID, 'eu' ou 'cliente' quando o próprio cliente produz."),
        quem_grava: text("Opcional: quem grava, só em pacote de captação."),
        data: text("Opcional: dia da captação ou prazo da criação, YYYY-MM-DD."),
      },
      required: ["cliente", "plano", "nome", "tipo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "editar_pacote",
    title: "Editar pacote",
    group: "escrita",
    description: "Muda nome, tipo, responsável, quem grava ou data de um pacote, e coloca ou tira conteúdos dele. Só muda o que for enviado.",
    roles: PLANNERS,
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: {
        pacote_id: text("ID do pacote (retornado por listar_planos)."),
        nome: text("Opcional: novo nome."),
        tipo: PACKAGE_KIND,
        adicionar_tarefas: taskList("Opcional: conteúdos que entram, pelo ID ou código."),
        remover_tarefas: taskList("Opcional: conteúdos que saem do pacote e continuam no plano, pelo ID ou código."),
        responsavel: text("Opcional: quem edita ou cria, 'cliente', ou vazio para tirar."),
        quem_grava: text("Opcional: quem grava, ou vazio para tirar."),
        data: text("Opcional: YYYY-MM-DD, ou vazio para tirar."),
      },
      required: ["pacote_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "apagar_pacote",
    title: "Apagar pacote",
    group: "escrita",
    description: "Remove o pacote. Os conteúdos continuam no plano, sem pacote. Exige confirmar=true.",
    roles: PLANNERS,
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: { pacote_id: text("ID do pacote (retornado por listar_planos)."), confirmar: bool("Obrigatório enviar true.") },
      required: ["pacote_id", "confirmar"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "apagar_plano",
    title: "Apagar plano",
    group: "escrita",
    description: "Apaga um plano vazio de tráfego pago ou de campanha. Com conteúdo ou pacote dentro, o sistema recusa e diz o que ainda está lá. O plano orgânico do mês é criado pelo sistema e não pode ser apagado. Não tem como desfazer: confirme com a pessoa o cliente e o plano antes. Exige confirmar=true.",
    roles: PLANNERS,
    requiresWrite: true,
    inputSchema: {
      type: "object",
      properties: { plano_id: text("ID do plano (retornado por listar_planos)."), confirmar: bool("Obrigatório enviar true.") },
      required: ["plano_id", "confirmar"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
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
];

export const MCP_PROMPTS: McpPromptSpec[] = [
  {
    name: "criar_conteudo",
    title: "Criar conteúdo no padrão Vizantu",
    description: "Prepara o dossiê do cliente e gera legenda, roteiro de Reels, carrossel, estático ou stories seguindo 100% as diretrizes da Vizantu.",
    roles: "all",
    arguments: [
      { name: "cliente", description: "Nome do cliente", required: true },
      { name: "formato", description: `Tipo de peça: ${PIECE_LABELS.join(", ")}`, required: true },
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
    description: "Relatório da operação para o dono: planos do mês, produção da equipe, atrasos e aprovações pendentes.",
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
    case "criar_pacote": return Boolean(access.createPackage);
    case "editar_pacote": return Boolean(access.updatePackage);
    case "apagar_pacote": return Boolean(access.deletePackage);
    case "apagar_plano": return Boolean(access.deletePlan);
    case "comentar_tarefa": return Boolean(access.commentTask);
    case "apagar_tarefa": return Boolean(access.deleteTask && role && (podePlanejar(role) || role === "agente"));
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
    return true;
  });
}

function buildInstructions(access: McpAccess): string {
  const lines = [
    "Este é o servidor MCP oficial do Vizantu OS, o sistema da agência Vizantu (performance e vendas para negócios pet).",
    "Regras obrigatórias:",
    "1. Antes de criar ou revisar qualquer conteúdo de um cliente, chame preparar_conteudo e siga rigorosamente o guia, o padrão do formato, o passo a passo e as regras de 'O que nunca fazer'.",
    "2. Nunca invente fato, preço, resultado, prazo ou depoimento. Se faltar uma informação decisiva, pergunte em uma frase.",
    "3. Nomenclatura de demandas: toda demanda usa 'SIGLA + número · Título' (V=Reels ou Vídeo longo, C=Carrossel, E=Estático, S=Stories, I=Impresso, AP=Apresentação, T=sem tipo de peça). Ao usar criar_tarefa, envie o título descritivo e o tipo de peça correto sem inventar número — o banco gera o código oficial. Nunca ponha o nome do cliente no título ('| Cliente'): o projeto tem campo próprio e o sistema tira.",
    "4. Projeto do cliente: sempre confirme o cliente correto antes de criar, editar ou apagar qualquer demanda. Nunca escolha cliente por suposição. Depois de gravar, informe o código oficial e o projeto salvo.",
    "5. Ajustes do cliente: antes de reescrever uma peça com ajuste, abra ver_tarefa e leia o comentário literal. Ajuste explícito executado, mudança de data ou adaptação de fala na gravação não exigem nova aprovação automática; mudança relevante de mensagem exige. Preserve o que já foi aceito e nunca finja aprovação do cliente.",
    "6. Senhas/credenciais de clientes nunca são expostas aqui e projetos inteiros nunca são apagados pelo MCP.",
    "7. Contratos, valores e financeiro não passam por aqui. Se pedirem, diga para abrir a tela Contratos ou Financeiro no Vizantu OS e nunca estime esses números.",
    `8. Cada parte do conteúdo vai no seu campo. ${CONTENT_FIELD_RULES.map((item) => `${item.field}: ${item.rule}`).join(" ")} ${PLAIN_TEXT_RULE} ${EASY_LANGUAGE_RULE} O sistema recusa roteiro com instrução de gravação, roteiro ou legenda com travessão, dois-pontos ou ponto e vírgula, e referência que não seja link.`,
    "9. Pacotes: organize os conteúdos do plano com criar_pacote e editar_pacote. Antes, veja com listar_planos os que já existem, para não repetir. Para apagar um plano use apagar_plano, que só aceita plano vazio. Nunca apague conteúdos só para esvaziar o plano sem a pessoa pedir.",
    "10. Demanda com status problema é descartada: não conta em total, progresso, atraso nem pendência.",
    `11. Tipo de peça (campo formato): a lista é fixa e cada demanda tem um só. ${PIECE_RULE} Anúncio não é tipo de peça: escolha o que ela é, por exemplo Reels ou Estático, e use o canal Meta.`,
  ];
  if (access.member) {
    lines.push(`Conexão autenticada como ${access.member.name} (${ROLE_LABELS.get(access.member.role) ?? access.member.role}).`);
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

/** Lê os campos do conteúdo. O que é só forma o sistema arruma; o que está no campo
 * errado volta para a IA corrigir, sem gravar nada pela metade. */
function readSections(args: Record<string, unknown>): { sections?: Partial<DescriptionSections>; error?: string } {
  const sections: Partial<DescriptionSections> = {};
  const problems: string[] = [];
  const raw = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : undefined);

  // Conexões antigas ainda mandam tudo em "texto": os títulos separam os campos.
  const legacy = raw("texto");
  if (legacy?.trim()) for (const [key, value] of Object.entries(parseDescription(legacy))) if (value) sections[key as keyof DescriptionSections] = value;

  for (const key of ["direcionamento", "roteiro", "legenda"] as const) if (raw(key) !== undefined) sections[key] = raw(key);
  for (const key of ["livre", "direcionamento", "legenda"] as const) if (sections[key]) sections[key] = plainText(sections[key]!);
  if (sections.roteiro) sections.roteiro = plainScript(sections.roteiro);
  for (const { key, label } of DESCRIPTION_SECTIONS) if ((sections[key]?.length ?? 0) > MAX_FIELD) problems.push(`${label} passou de ${MAX_FIELD.toLocaleString("pt-BR")} letras.`);

  const intruders = scriptIntruders(sections.roteiro ?? "");
  if (intruders.length) problems.push(`Roteiro: ${FIELD_HELP.Roteiro} Passe para o direcionamento: ${intruders.slice(0, 5).map((line) => `"${line.trim().slice(0, 90)}"`).join(", ")}${intruders.length > 5 ? ` e mais ${intruders.length - 5}` : ""}.`);

  for (const [key, label] of [["roteiro", "Roteiro"], ["legenda", "Legenda"]] as const) {
    const hard = hardPunctuation(sections[key] ?? "");
    if (hard.length) problems.push(`${label}: ${EASY_LANGUAGE_RULE} Reescreva: ${hard.slice(0, 5).map((line) => `"${line.trim().slice(0, 90)}"`).join(", ")}${hard.length > 5 ? ` e mais ${hard.length - 5}` : ""}.`);
  }

  const sent = args.referencias ?? (sections.referencia ? sections.referencia.split("\n") : undefined);
  if (sent !== undefined) {
    const items = (Array.isArray(sent) ? sent : String(sent).split("\n")).map((item) => String(item).trim()).filter(Boolean);
    const wrong = items.filter((item) => !asLink(item));
    if (wrong.length) problems.push(`Referência: ${FIELD_HELP["Referência"]} Não é link: ${wrong.slice(0, 3).map((item) => `"${item.slice(0, 90)}"`).join(", ")}.`);
    else sections.referencia = [...new Set(items.map((item) => asLink(item)!))].join("\n");
  }
  if (Object.values(sections).some((value) => /\[(?:e-mail oculto|CNPJ oculto|número oculto|telefone oculto|oculta)\]/.test(value ?? ""))) problems.push("O texto tem um dado que o sistema esconde da IA. Gravar assim apagaria o dado verdadeiro: peça para a pessoa editar esse campo no Vizantu OS.");

  if (problems.length) return { error: `Nada foi gravado. Corrija e envie de novo:\n${problems.map((item) => `- ${item}`).join("\n")}` };
  return Object.keys(sections).length ? { sections } : {};
}

function packageText(title: string, { pack, notes = [] }: McpPackageResult): string {
  return [
    title,
    `- Pacote: ${pack!.label}`,
    `- ID: ${pack!.id}`,
    `- Projeto e plano: ${pack!.projectName}, ${pack!.planTitle}`,
    `- Tipo: ${pack!.kind === "capture" ? "captação" : "criação"}`,
    `- Responsável: ${pack!.assigneeName || "sem responsável"}`,
    `- Conteúdos (${pack!.tasks.length}): ${pack!.tasks.join(", ") || "nenhum"}`,
    ...notes.map((note) => `- Atenção: ${note}`),
  ].join("\n");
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
        "Contratos e financeiro: bloqueados para IA. Só no Vizantu OS.",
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
          const pkgText = plan.packages.map((pack) => `\n  - pacote [${pack.id}] ${pack.label} (${pack.kind === "capture" ? "captação" : "criação"}${pack.assigneeName ? `, ${pack.assigneeName}` : ""}): ${pack.tasks.join(", ") || "vazio"}`).join("");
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
    const written = parseDescription(task.description);
    const links = task.references ?? referenceLinks(written.referencia);
    const oldReference = referenceLeftover(written.referencia);
    const sections = [
      `## ${task.name}`,
      `ID: ${task.id}`,
      `Cliente: ${task.projectName} (${task.projectId})`,
      `Status: ${STATUS_LABELS.get(task.status) ?? task.status} (${task.status})`,
      `Tipo de peça: ${task.formats.join(", ") || "não definido"}${task.channels.length ? ` | Canal: ${task.channels.join(", ")}` : ""}`,
      `Responsável: ${task.assigneeName || "sem responsável"} | Prazo: ${task.dueDate || "sem prazo"}${task.overdue ? " (ATRASADA)" : ""}`,
      task.planTitle ? `Plano: ${task.planTitle} (${task.planId})` : "",
      `Pacote: ${task.packageLabel || "sem pacote"}`,
      task.driveLink ? `Link do Drive: ${task.driveLink}` : "",
      "",
      ...(written.livre ? ["### Anotações", written.livre, ""] : []),
      "### Direcionamento", written.direcionamento || "(vazio)", "",
      "### Roteiro", written.roteiro || "(vazio)", "",
      "### Legenda", written.legenda || "(vazio)", "",
      "### Referências", links.join("\n") || "(vazio)",
      ...(oldReference ? ["", "### Texto antigo no campo de referência (só links entram ali; ao editar, leve o que importa para o direcionamento)", oldReference] : []),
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
    const written = readSections(args);
    if (written.error) return { text: written.error, isError: true };
    const pack = read("pacote", 140) || undefined;
    if (pack && !read("plano", 80)) return { text: "Para usar pacote, informe também o plano.", isError: true };
    const result = await access.createTask!({
      projectId: client.id,
      title,
      format: read("formato", 60) || undefined,
      channel: read("canal", 60) || undefined,
      sections: written.sections,
      package: pack,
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
        `- Tipo de peça: ${result.task.formats.join(", ") || "não informado (T)"}`,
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
    const written = readSections(args);
    if (written.error) return { text: written.error, isError: true };
    const result = await access.updateTask!({
      taskId,
      title: readOptional("titulo", 200),
      sections: written.sections,
      package: args.pacote === "" ? null : readOptional("pacote", 140),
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
        `- Tipo de peça: ${result.task.formats.join(", ") || "sem tipo"}`,
        `- Responsável: ${result.task.assigneeName || "sem responsável"}`,
        `- Prazo: ${result.task.dueDate || "sem prazo"}`,
      ].join("\n"),
    };
  }

  if (name === "criar_pacote" || name === "editar_pacote") {
    const creating = name === "criar_pacote";
    const kind = read("tipo", 20);
    if (kind ? kind !== "captacao" && kind !== "criacao" : creating) return { text: "Informe o tipo do pacote: captacao ou criacao.", isError: true };
    const label = readOptional("nome", 141);
    if (creating ? !label : label === "") return { text: "Informe o nome do pacote.", isError: true };
    if (label && label.length > 140) return { text: "O nome do pacote tem no máximo 140 letras.", isError: true };
    const date = args.data === "" ? null : readOptional("data", 20);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { text: "Data inválida. Use YYYY-MM-DD.", isError: true };
    const list = (key: string) => (Array.isArray(args[key]) ? [...new Set((args[key] as unknown[]).map((item) => String(item).trim()).filter(Boolean))].slice(0, 60) : undefined);
    const input: McpPackageInput = {
      name: label,
      kind: kind ? (kind === "captacao" ? "capture" : "creation") : undefined,
      assignee: args.responsavel === "" ? null : readOptional("responsavel", 80),
      recorder: args.quem_grava === "" ? null : readOptional("quem_grava", 80),
      date,
      addTasks: list(creating ? "tarefas" : "adicionar_tarefas"),
      removeTasks: creating ? undefined : list("remover_tarefas"),
    };
    let result: McpPackageResult;
    if (creating) {
      const client = findClient(await access.clients(), read("cliente"));
      if (typeof client === "string") return { text: client, isError: true };
      const plan = read("plano", 80);
      if (!plan) return { text: "Informe o plano: ID ou mês YYYY-MM.", isError: true };
      result = await access.createPackage!(client.id, plan, { ...input, name: label!, kind: input.kind! });
    } else {
      const packageId = read("pacote_id", 80);
      if (!packageId) return { text: "Informe o pacote_id.", isError: true };
      result = await access.updatePackage!(packageId, input);
    }
    if (result.error || !result.pack) return { text: result.error || "Não foi possível salvar o pacote.", isError: true };
    await access.log(creating ? "criou" : "editou", `Pacote ${result.pack.label}`, result.pack.projectId);
    return { text: packageText(creating ? "Pacote criado:" : "Pacote atualizado:", result) };
  }

  if (name === "apagar_pacote") {
    const packageId = read("pacote_id", 80);
    if (!packageId) return { text: "Informe o pacote_id.", isError: true };
    if (args.confirmar !== true) return { text: "Para apagar um pacote, envie confirmar: true.", isError: true };
    const { pack, error } = await access.deletePackage!(packageId);
    if (error || !pack) return { text: error || "Não foi possível apagar o pacote.", isError: true };
    await access.log("apagou", `Pacote ${pack.label}`, pack.projectId);
    return { text: `Pacote apagado: ${pack.label} (${pack.projectName}). ${pack.tasks.length ? `Continuam no plano, sem pacote: ${pack.tasks.join(", ")}.` : "Estava vazio."}` };
  }

  if (name === "apagar_plano") {
    const planId = read("plano_id", 80);
    if (!planId) return { text: "Informe o plano_id.", isError: true };
    if (args.confirmar !== true) return { text: "Para apagar um plano, envie confirmar: true.", isError: true };
    const { plan, error } = await access.deletePlan!(planId);
    if (error || !plan) return { text: error || "Não foi possível apagar o plano.", isError: true };
    await access.log("apagou", `Plano ${plan.title}`, plan.projectId);
    return { text: `Plano apagado: ${plan.title} (${plan.projectName}). Estava vazio, nenhum conteúdo foi perdido.` };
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
              `Quero criar um conteúdo de ${formato || "tipo a definir"} para o cliente "${cliente}"${tema ? ` com foco em: ${tema}` : ""}.`,
              "Siga exatamente esta ordem:",
              `1. Chame preparar_conteudo(cliente="${cliente}"${formato ? `, formato="${formato}"` : ""}).`,
              "2. Siga rigorosamente o guia do cliente, 'O que nunca fazer', o padrão do formato, o passo a passo e os aprendizados aprovados.",
              `3. Separe por campo. ${CONTENT_FIELD_RULES.map((item) => `${item.field}: ${item.rule}`).join(" ")} ${PLAIN_TEXT_RULE} ${EASY_LANGUAGE_RULE}`,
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
              "3. Para cada sugestão, indique tipo de peça (Reels, Carrossel, Estático ou Stories), gancho principal, objetivo e CTA.",
              "4. Só grave as demandas com criar_tarefa depois que eu aprovar a pauta, e então junte os conteúdos em pacotes com criar_pacote.",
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
              `1. Chame listar_tarefas(${cliente ? `cliente="${cliente}", ` : ""}apenas_atrasadas=true) e listar_tarefas(${cliente ? `cliente="${cliente}", ` : ""}aguardando_aprovacao=true).`,
              "2. Destaque primeiro o que está atrasado, depois o que depende de resposta do cliente, e feche com as 3 prioridades práticas.",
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
            "1. Chame listar_planos(), listar_tarefas(apenas_atrasadas=true) e listar_tarefas(aguardando_aprovacao=true).",
            "2. Entregue um resumo direto com: andamento dos planos do mês, atrasos por responsável, peças esperando o cliente, gargalos e ações recomendadas.",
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
  const serverInfo = { name: "vizantu-os", title: "Vizantu OS MCP", version: "2.1.0" };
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
