// As cores e os símbolos que uma etapa ou etiqueta pode ter. Aqui ficam só os
// nomes, que o servidor confere; o desenho de cada um mora em crm-icons.tsx.
export const COLORS = [
  ["violet", "Roxo"], ["blue", "Azul"], ["teal", "Turquesa"], ["green", "Verde"], ["amber", "Amarelo"],
  ["orange", "Laranja"], ["red", "Vermelho"], ["pink", "Rosa"], ["brown", "Marrom"], ["gray", "Cinza"],
] as const;
export type LookColor = (typeof COLORS)[number][0];
export const isColor = (value: unknown): value is LookColor => COLORS.some(([id]) => id === value);

export const STAGE_ICONS = [
  ["entrada", "Chegada"], ["conversa", "Conversa"], ["ligacao", "Ligação"], ["reuniao", "Reunião"], ["diagnostico", "Diagnóstico"], ["proposta", "Proposta"],
  ["negociacao", "Negociação"], ["contrato", "Contrato"], ["pagamento", "Pagamento"], ["espera", "Espera"], ["foguete", "Início"], ["etapa", "Etapa"],
] as const;
export const TAG_ICONS = [
  ["etiqueta", "Etiqueta"], ["fogo", "Quente"], ["neve", "Frio"], ["estrela", "Estrela"], ["coroa", "Decisor"], ["raio", "Urgente"], ["relogio", "Depois"], ["alerta", "Atenção"],
  ["dinheiro", "Dinheiro"], ["pata", "Pet"], ["loja", "Loja"], ["saude", "Clínica"], ["tesoura", "Banho e tosa"], ["hotel", "Hotel"], ["presente", "Presente"], ["coracao", "Fã"], ["alvo", "Alvo"], ["maos", "Parceria"],
] as const;
export type StageIconId = (typeof STAGE_ICONS)[number][0];
export type TagIconId = (typeof TAG_ICONS)[number][0];
export const isStageIcon = (value: unknown): value is StageIconId => STAGE_ICONS.some(([id]) => id === value);
export const isTagIcon = (value: unknown): value is TagIconId => TAG_ICONS.some(([id]) => id === value);

/** Etiquetas prontas: um clique cria. Nenhuma entra sozinha. */
export const TAG_IDEAS: { name: string; color: LookColor; icon: TagIconId }[] = [
  { name: "Quente", color: "red", icon: "fogo" }, { name: "Morno", color: "amber", icon: "alvo" }, { name: "Frio", color: "blue", icon: "neve" },
  { name: "Urgente", color: "orange", icon: "raio" }, { name: "Falar depois", color: "gray", icon: "relogio" }, { name: "Decisor", color: "violet", icon: "coroa" },
  { name: "Pet shop", color: "brown", icon: "loja" }, { name: "Clínica", color: "teal", icon: "saude" }, { name: "Banho e tosa", color: "pink", icon: "tesoura" },
];
