export type SetupStep = "dados" | "servico" | "contrato" | "projeto";
export type ProjectStatus = "ativo" | "pausado" | "concluido";

// O projeto É a conta do cliente — os dados de exibição do cliente moram
// aqui, não numa entidade paralela. Aparecem no cabeçalho do painel que o
// cliente acessa pelo link mágico.
export type Project = {
  id: string;
  name: string;
  client?: string;
  clientRole?: string;
  clientCity?: string;
  clientInstagram?: string;
  // Foto/logo do cliente e, para marca em construção que ainda não tem logo,
  // uma cor escolhida. Sem nenhum dos dois, cai na cor derivada do nome.
  avatarUrl?: string | null;
  avatarColor?: string | null;
  status: ProjectStatus;
  /** Onde o cadastro parou. Vazio quando o projeto já está pronto. */
  setupStep?: SetupStep | null;
  createdAt: string;
  updatedAt: string;
};

export const PROJECT_STATUSES: { value: ProjectStatus; label: string }[] = [
  { value: "ativo", label: "Ativo" },
  { value: "pausado", label: "Pausado" },
  { value: "concluido", label: "Concluído" },
];

// ---------- Membros (= usuários com login) ----------

// Os cargos são os da operação, não graus genéricos de permissão. "Editor" não
// dizia nada sobre o que a pessoa faz aqui dentro — e por isso todo mundo que
// não era dono acabava podendo tudo. Agora o nome do cargo é a descrição do
// trabalho, e o que ele enxerga sai daí (ver lib/permissions.ts).
export type UserRole = "dono" | "gestor" | "social_media" | "diretor_criativo" | "agente";

export const USER_ROLES: { value: UserRole; label: string; description: string }[] = [
  { value: "dono", label: "Dono", description: "Acesso a tudo, sem exceção." },
  { value: "gestor", label: "Gestor", description: "Gerencia entrega e resultado: painel, comunicados e a equipe de cada cliente." },
  { value: "social_media", label: "Social media", description: "Analisa, planeja e deixa tudo pronto para a criação." },
  { value: "diretor_criativo", label: "Diretor criativo", description: "Pega o que está pronto, produz e finaliza." },
  { value: "agente", label: "Agente de IA", description: "Lê clientes, planos e demandas; cria e comenta demandas. Não vê senhas, contratos nem financeiro." },
];

export type Member = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  aiEnabled: boolean;
  active: boolean;
  avatarUrl?: string | null;
  createdAt: string;
  updatedAt: string;
};

// ---------- Etiquetas (Formato / Canal / Categoria) ----------

export type TagKind = "formato" | "canal" | "categoria";

export type Tag = {
  id: string;
  kind: TagKind;
  label: string;
  createdAt: string;
};

// ---------- Pipeline de status (12 valores, 3 grupos) ----------

export type TaskStatus =
  | "rascunho"
  | "aguardando_informacao"
  | "aprovacao_copy"
  | "aguardando_captacao"
  | "pronto_para_criacao"
  | "em_criacao"
  | "revisao"
  | "ajuste"
  | "para_aprovacao"
  | "aprovado"
  | "problema"
  | "finalizado";

export type StatusGroup = "nao_iniciada" | "em_andamento" | "feita";

export const STATUS_GROUPS: { value: StatusGroup; label: string }[] = [
  { value: "nao_iniciada", label: "Não iniciada" },
  { value: "em_andamento", label: "Em andamento" },
  { value: "feita", label: "Feita" },
];

// Lista plana e ORDENADA — alimenta o select agrupado, os botões de avançar/voltar
// (passo ±1 nesta lista) e a ordem das linhas no painel de tempo por status.
export const TASK_STATUSES: { value: TaskStatus; label: string; group: StatusGroup }[] = [
  { value: "rascunho", label: "Rascunho", group: "nao_iniciada" },
  { value: "aguardando_informacao", label: "Aguardando informação", group: "nao_iniciada" },
  { value: "aprovacao_copy", label: "Aprovação de texto", group: "nao_iniciada" },
  { value: "aguardando_captacao", label: "Aguardando captação", group: "nao_iniciada" },
  { value: "pronto_para_criacao", label: "Pronto para criação", group: "em_andamento" },
  { value: "em_criacao", label: "Em criação", group: "em_andamento" },
  { value: "revisao", label: "Revisão", group: "em_andamento" },
  { value: "ajuste", label: "Ajuste", group: "em_andamento" },
  { value: "para_aprovacao", label: "Para aprovação", group: "feita" },
  { value: "aprovado", label: "Aprovado", group: "feita" },
  { value: "problema", label: "Problema", group: "feita" },
  { value: "finalizado", label: "Finalizado", group: "feita" },
];

// Encerradas saem da fila padrão. Para prazo, a tarefa fica em aberto até ser
// enviada para aprovação: fila, captação, criação, revisão e ajuste podem
// atrasar. Antes só "em_criacao" era cobrado, então uma tarefa vencida em
// Ajuste ou Aguardando informação parecia estar em dia na lista inteira.
export const CLOSED_TASK_STATUSES: TaskStatus[] = ["problema", "finalizado"];

/** Demanda com problema é descartada: continua na lista para consulta, mas não
 * entra em total, progresso, formato nem pendência. */
export const isDiscarded = (task: { status: string }) => task.status === "problema";

/** Um comentário cabe um briefing inteiro; o limite só barra colagem acidental. */
export const MAX_COMMENT_LENGTH = 5000;
export const DONE_STATUSES: TaskStatus[] = ["para_aprovacao", "aprovado", "problema", "finalizado"];
export const OVERDUE_STATUSES: TaskStatus[] = TASK_STATUSES
  .map(({ value }) => value)
  .filter((status) => !DONE_STATUSES.includes(status));

// ---------- Cor por etapa do status (customizável, ver status_colors) ----------
// Uma escala por grupo, escurecendo conforme a etapa avança dentro dele:
// frio parado (não iniciada) -> quente trabalhando (em andamento) -> verde
// entregue (feita). Problema é a exceção vermelha, que quebra a linha de
// propósito.
//
// Todas foram escolhidas escuras o bastante pra o texto sair BRANCO em todas
// (luminância <= 0.18). Uma tabela em que metade das tags tem texto preto e
// metade branco lê como bagunça, mesmo quando cada uma isolada tem contraste.
// O teste em tests/status-visual.test.ts trava as duas coisas.
export const DEFAULT_STATUS_COLORS: Record<TaskStatus, string> = {
  // Não iniciada — cinza esfriando pro azul aço conforme a espera é de terceiros.
  rascunho: "#6b7280",
  aguardando_informacao: "#5b6b7d",
  aprovacao_copy: "#4a6382",
  aguardando_captacao: "#3d5570",
  // Em andamento — âmbar esquentando pro laranja queimado conforme avança.
  pronto_para_criacao: "#a06a12",
  em_criacao: "#8f5a12",
  revisao: "#8a4b18",
  ajuste: "#7d3d1c",
  // Feita — verde aprofundando até o encerramento definitivo.
  para_aprovacao: "#4f7a24",
  aprovado: "#3e7a2e",
  finalizado: "#2a5f3f",
  // Exceção: não é etapa da esteira, é alerta.
  problema: "#9c2f22",
};

export type StatusColor = { status: TaskStatus; color: string };

// ---------- Histórico de status (tempo em cada etapa) ----------

export type StatusHistoryEntry = {
  status: TaskStatus;
  enteredAt: string;
  exitedAt: string | null; // null = entrada aberta/atual
  /** Responsável nesta transição; preserva a autoria da entrega. */
  assigneeId?: string | null;
  /** Pausas dadas em "Em criação". `to` nulo = pausada agora. */
  pauses?: { from: string; to: string | null }[];
};

// ---------- Comentários ----------

/** Imagem ou áudio anexado a um comentário. A URL é sempre do nosso bucket. */
export type CommentAttachment = { type: "image" | "audio"; url: string; durationMs?: number };

export type Comment = {
  id: string;
  author: string;
  authorMemberId?: string;
  mentionedMemberIds?: string[];
  text: string;
  attachments?: CommentAttachment[];
  createdAt: string;
  kind?: "comment" | "activity";
  fieldKey?: string;
  oldValue?: unknown;
  newValue?: unknown;
};

export type NotificationType = "mention" | "task_assigned" | "task_overdue" | "announcement" | "contract_ending" | "finance_closing";

export type Notification = {
  id: string;
  recipientMemberId: string;
  actorMemberId?: string;
  type: NotificationType;
  taskId?: string;
  title: string;
  body: string;
  actionUrl?: string;
  readAt?: string;
  createdAt: string;
};

// ---------- Listas de tarefas (Estratégica / Criativa) ----------
// Deriva 100% do status via deriveListsForStatus (storage.ts) — não existe
// mais toggle manual. Só entra em "criativa" ao alcançar pronto_para_criacao
// (ou além); volta pra "estrategica" se o status recuar pro grupo
// nao_iniciada. member_list_access continua controlando o acesso do
// visualizador por lista, só com os novos nomes.

export type TaskListKind = "estrategica" | "criativa";

export const TASK_LIST_KINDS: { value: TaskListKind; label: string }[] = [
  { value: "estrategica", label: "Estratégica" },
  { value: "criativa", label: "Criativa" },
];

// O que a tarefa É — e, por consequência, quais seções a descrição tem. Só
// dois valores porque só existem duas descrições possíveis: quem vira
// publicação tem roteiro e legenda, quem não vira só tem direcionamento e
// referência. Marca não é um valor daqui: dentro de um plano quem manda é o
// kind do plano, e o seletor nem aparece (ver hasContentSections).
export type TaskKind = "tarefa" | "conteudo";

export const TASK_KINDS: { value: TaskKind; label: string }[] = [
  { value: "tarefa", label: "Tarefa" },
  { value: "conteudo", label: "Conteúdo" },
];

// ---------- Tarefa ----------
// planId/captacaoId/etc só são preenchidos quando a tarefa é um item de um
// Plano (ver Plan mais abaixo) — em qualquer outro caso ficam undefined e a
// tarefa se comporta exatamente como antes.
//
// planKind NÃO é coluna: é o kind do plano dono, anexado no storage e levado
// junto com a tarefa. Quem abre o modal a partir de /tarefas não tem o plano
// em mãos, e a descrição precisa saber se a entrega é conteúdo ou marca.

export type Task = {
  /** Lista leve: abrir exige buscar a versão completa antes de editar. */
  preview?: boolean;
  commentCount?: number;
  imageCount?: number;
  id: string;
  projectId: string;
  /** Membro que criou a tarefa. Tarefas anteriores à adoção deste campo não
      recebem autoria inferida: analytics precisa distinguir dado ausente de
      uma ação realmente executada por alguém. */
  createdBy?: string;
  name: string;
  kind: TaskKind;
  dueDate?: string;
  assigneeId?: string;
  /** "cliente": o próprio cliente produz, sem responsável na equipe. */
  assigneeSource?: "manual" | "captacao" | "cliente";
  description?: string;
  images: string[];
  driveLink?: string;
  formatTagIds: string[];
  channelTagIds: string[];
  categoryTagIds: string[];
  lists: TaskListKind[];
  status: TaskStatus;
  statusHistory: StatusHistoryEntry[];
  comments: Comment[];
  planId?: string;
  planKind?: PlanKind;
  captacaoId?: string;
  sequenceOrder?: number;
  /** Conteúdo com data fixa (7 de setembro, Dia Mundial X). Nunca é movido
      pela reorganização automática do calendário. */
  seasonal?: boolean;
  /** A peça vai rodar como anúncio pago. O tipo de peça continua sendo o que ela é. */
  isAd?: boolean;
  /** Valor já combinado de uma peça entregue antes da lista atual de tipos. */
  paidAs?: import("./finance/types").RateKey | "nenhum";
  createdAt: string;
  updatedAt: string;
};

export type TaskActivityEvent = {
  id: string;
  taskId: string;
  actorMemberId?: string;
  actorName: string;
  fieldKey: string;
  oldValue: unknown;
  newValue: unknown;
  /** Os valores foram omitidos: a linha do tempo não precisa do texto inteiro
      de cada edição menor. O histórico completo traz tudo. */
  trimmed?: boolean;
  /** Numa edição de descrição: os blocos que mudaram (roteiro, legenda…). */
  sections?: string[];
  createdAt: string;
};

// ---------- Planos ----------
// Um Plano é um container: title/projeto + kind. "content" = conjunto de
// conteúdos (vídeos/posts/carrosséis), cada um vira uma Task com plan_id
// setado e os campos de conteúdo preenchidos, agrupados em PlanCaptacao.
// "process" = lista ordenada de passos (ex: onboarding de ads), também
// Tasks com plan_id, sem os campos de conteúdo. "presentation" nunca gera
// Tasks — continua servido pelo pipeline de blob do vizantu-planos.

export type PlanKind = "content" | "process" | "presentation";
/** Plano mensal: orgânico ou tráfego pago. No máximo um de cada por mês. */
export type PlanTrack = "organic" | "paid";
export type PlanStatus = "draft" | "active" | "completed" | "archived";

// Etapa do plano — DERIVADA, nunca digitada. A regra é do Phedro: o plano fica
// ATIVO quando existe link de aprovação do cliente, porque é o link que coloca
// o plano na frente do cliente. Antes disso é rascunho. A coluna plans.status é
// legado: nenhuma tela escrevia nela, então o chip mostrava um valor congelado
// no momento da criação. Quem manda agora é derivePlanStage().
export type PlanStage = "rascunho" | "ativo" | "aprovado";

export const PLAN_STAGES: { value: PlanStage; label: string; tone: "nao_iniciada" | "em_andamento" | "feita" }[] = [
  { value: "rascunho", label: "Rascunho", tone: "nao_iniciada" },
  { value: "ativo", label: "Ativo", tone: "em_andamento" },
  { value: "aprovado", label: "Aprovado", tone: "feita" },
];

export const PLAN_KINDS: { value: PlanKind; label: string }[] = [
  { value: "content", label: "Conteúdo (vídeos, posts, carrosséis)" },
  { value: "process", label: "Processo (passos ordenados)" },
  { value: "presentation", label: "Apresentação (HTML livre)" },
];

export type Plan = {
  id: string;
  projectId: string;
  title: string;
  kind: PlanKind;
  status: PlanStatus;
  approvalDeadline?: string;
  approvalPeriodDays?: number;
  /** Mês do plano mensal ("2026-10"). Sem ele o plano é de campanha: nunca é
      reorganizado por data. */
  periodMonth?: string;
  /** Só vale no plano mensal. Ausente é orgânico. */
  track?: PlanTrack;
  legacySlug?: string;
  htmlBlobKey?: string;
  source: "native" | "legacy_blob";
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
};

export type PlanCaptacao = {
  id: string;
  planId: string;
  label: string;
  sequenceOrder: number;
  packageKind: "capture" | "creation";
  recordingAssigneeId?: string;
  editingAssigneeId?: string;
  /** O próprio cliente produz este pacote. */
  clientProduces?: boolean;
  createdAt: string;
};

// ---------- Clientes e link mágico (vizantu-planos) ----------

// Link de acesso do cliente ao painel — um por projeto, sem senha.
export type ClientLink = {
  id: string;
  projectId: string;
  token: string;
  expiresAt?: string;
  revokedAt?: string;
  lastUsedAt?: string;
  createdAt: string;
};

// ---------- Aprovação do cliente (eixo separado do status interno) ----------

export type PlanApprovalStatus = "pending" | "approved" | "changes_requested" | "rejected";

export type PlanItemApproval = {
  taskId: string;
  status: PlanApprovalStatus;
  reviewVersion: number;
  updatedAt: string;
};

export type PlanApprovalResponse = {
  id: string;
  taskId: string;
  reviewerName: string;
  status: "approved" | "changes_requested" | "rejected";
  comment?: string;
  reviewVersion: number;
  createdAt: string;
};

export type PlanApprovalEvent = {
  id: string;
  taskId: string;
  action: "approved" | "changes_requested" | "rejected" | "commented" | "reopened";
  status: string;
  previousStatus: string;
  comment?: string;
  reviewerName?: string;
  reviewVersion?: number;
  createdAt: string;
};

// ---------- Dashboard do cliente ----------

export type ClientSatisfactionScore = {
  id: string;
  projectId: string;
  score: number;
  createdAt: string;
};

export type SurveyQuestionType = "short_text" | "long_text" | "single_choice" | "multiple_choice" | "scale" | "nps" | "yes_no" | "ranking" | "rating" | "spectrum" | "number" | "date";
// `section` agrupa a pergunta num bloco temático. É opcional porque as
// pesquisas antigas foram gravadas sem ele — quem não tem seção cai num bloco
// único, e o formulário se comporta como antes.
export type SurveyQuestion = { id: string; title: string; description?: string; type: SurveyQuestionType; required: boolean; /** As opções, os itens a comparar ou os dois lados. */ options?: string[]; /** Só em número: R$, %, pessoas… */ unit?: string; section?: string };
export type SurveyAnswer = { questionId: string; value: string | string[] | number | Record<string, number> };
export type SurveyResponse = { id: string; respondentName?: string; answers: SurveyAnswer[]; createdAt: string };
export type SurveyStatus = "draft" | "published" | "closed";
export type Survey = {
  id: string;
  projectId: string;
  title: string;
  description: string;
  status: SurveyStatus;
  token: string;
  questions: SurveyQuestion[];
  responses: SurveyResponse[];
  createdAt: string;
  updatedAt: string;
};

export type PlanEvent = {
  id: string;
  projectId: string;
  title: string;
  eventType: string;
  eventDate: string;
  createdBy?: string;
  createdAt: string;
};

// ---------- Aviso (broadcast com confirmação obrigatória) ----------
// scope="all" avisa todo mundo; "role" avisa uma categoria (dono/editor/
// visualizador); "member" avisa uma pessoa específica. Some da tela do
// destinatário só depois do ack explícito (announcement_acknowledgements) —
// nunca por timeout, nunca por fechar sem clicar.

export type AnnouncementScope = "all" | "role" | "member";

export const ANNOUNCEMENT_SCOPES: { value: AnnouncementScope; label: string }[] = [
  { value: "all", label: "Todos os usuários" },
  { value: "role", label: "Uma categoria (papel)" },
  { value: "member", label: "Um usuário específico" },
];

export type Announcement = {
  id: string;
  title?: string;
  body: string;
  createdBy?: string;
  scope: AnnouncementScope;
  scopeRole?: UserRole;
  scopeMemberId?: string;
  active: boolean;
  expiresAt?: string;
  createdAt: string;
};

// ---------- Base de conhecimento (playbooks consultados pela IA) ----------

// Contrato: o modelo da casa preenchido com os dados de um cliente. O texto
// das cláusulas viaja DENTRO do contrato (body), não por referência ao modelo
// — contrato assinado não muda quando o modelo melhora.
export const CONTRACT_STATUSES = [
  { value: "rascunho", label: "Rascunho" },
  { value: "enviado", label: "Enviado" },
  { value: "assinado", label: "Assinado" },
  { value: "encerrado", label: "Encerrado" },
] as const;

export type ContractStatus = (typeof CONTRACT_STATUSES)[number]["value"];

export type Contract = {
  id: string;
  projectId?: string;
  title: string;
  templateId: string;
  paymentMode: "pre" | "pos";
  paymentStructure: "mensal" | "escalonado" | "projeto";
  status: ContractStatus;
  fields: Record<string, string>;
  body: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
};

// Perfil do cliente: o que a equipe precisa saber sobre ele e não cabe numa
// tarefa. Vive separado de projects porque é uma ficha, não um cadastro.
export type ProjectProfile = {
  projectId: string;
  razaoSocial?: string;
  documento?: string;
  endereco?: string;
  /** Quem assina o contrato pela empresa. */
  representanteNome?: string;
  representanteCpf?: string;
  cidade?: string;
  segmento?: string;
  site?: string;
  responsavelNome?: string;
  responsavelTelefone?: string;
  responsavelEmail?: string;
  // As quatro caixas genéricas da ficha antiga. Continuam no banco como
  // backup do que já foi escrito, mas a tela não mostra mais nenhuma delas —
  // o conteúdo virou fonte do guia na migration 20260924100000.
  objetivos?: string;
  publico?: string;
  historico?: string;
  observacoes?: string;
  // O guia do cliente. Os rótulos, a ordem e os blocos moram em
  // src/lib/client-guide.ts, não aqui.
  quemEh?: string;
  deOndeVeio?: string;
  oQueFaz?: string;
  produtoServico?: string;
  historiaDele?: string;
  comoTrabalha?: string;
  desejo?: string;
  porQueNosProcurou?: string;
  perfilDoCliente?: string;
  pontosDePrecisao?: string;
  problemasAnteriores?: string;
  estrategia?: string;
  comoExecutar?: string;
  temasSugeridos?: string;
  formatosSugeridos?: string;
  referencias?: string;
  metas?: string;
  verbaAnuncio?: string;
  regiaoPublico?: string;
  chamadaParaAcao?: string;
  naoPodeFalar?: string;
  contasFerramentas?: string;
  tamanhoCamiseta?: string;
  gostosPessoais?: string;
  // Campos corrigidos à mão. A geração relê todas as fontes e reescreve o
  // guia inteiro, então sem esta lista a correção de ontem sumiria hoje.
  guideManualFields?: string[];
  guideGeneratedAt?: string;
  updatedAt: string;
};

export const PROJECT_SOURCE_KINDS = [
  { value: "reuniao", label: "Reunião" },
  { value: "transcricao", label: "Transcrição" },
  { value: "anotacao", label: "Anotação" },
  { value: "documento", label: "Documento" },
  { value: "migrado", label: "Migrado da ficha antiga" },
] as const;

export type ProjectSourceKind = (typeof PROJECT_SOURCE_KINDS)[number]["value"];

// A matéria-prima do guia. O dono faz três ou quatro reuniões antes de o
// trabalho começar; cada uma entra aqui e a geração relê todas de uma vez.
export type ProjectSource = {
  id: string;
  projectId: string;
  title: string;
  kind: ProjectSourceKind;
  content: string;
  happenedOn?: string;
  createdBy?: string;
  createdAt: string;
};

export const CREDENTIAL_KINDS = [
  { value: "instagram", label: "Instagram" },
  { value: "meta", label: "Meta / Facebook" },
  { value: "google", label: "Google" },
  { value: "site", label: "Site / Hospedagem" },
  { value: "api", label: "API / Chave" },
  { value: "outro", label: "Outro" },
] as const;

export type CredentialKind = (typeof CREDENTIAL_KINDS)[number]["value"];

// A senha NUNCA viaja dentro deste tipo. O que a lista carrega é se existe um
// segredo guardado, não o segredo. Revelar é uma chamada separada e explícita.
export type ProjectCredential = {
  id: string;
  projectId: string;
  label: string;
  kind: CredentialKind;
  username?: string;
  url?: string;
  notes?: string;
  hasSecret: boolean;
  createdAt: string;
  updatedAt: string;
};

export type KnowledgeDoc = {
  id: string;
  title: string;
  content: string;
  /** Da casa ou do nicho. O que é de cada cliente vem do guia, não daqui. */
  area: "vizantu" | "pet";
  /** O assunto, dos que existem em lib/knowledge/model. */
  topic: string;
  /** A equipe e as IAs ligadas leem. Desligado, só o dono vê. */
  shared: boolean;
  createdAt: string;
  updatedAt: string;
};

// ---------- Colunas configuráveis da lista de tarefas ----------

export type TaskColumnKey = "formatTags" | "channelTags" | "assignee" | "dueDate" | "status" | "driveLink" | "lists";

export const TASK_COLUMNS: { key: TaskColumnKey; label: string; defaultVisible: boolean }[] = [
  { key: "formatTags", label: "Tipo de peça", defaultVisible: true },
  { key: "channelTags", label: "Canal", defaultVisible: true },
  { key: "assignee", label: "Responsável", defaultVisible: true },
  { key: "dueDate", label: "Prazo", defaultVisible: true },
  { key: "status", label: "Status", defaultVisible: true },
  { key: "lists", label: "Lista", defaultVisible: false },
  { key: "driveLink", label: "Link (Drive)", defaultVisible: false },
];
