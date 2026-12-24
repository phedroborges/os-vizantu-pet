import type { SurveyAnswer, SurveyQuestion, SurveyQuestionType } from "./types";

type Value = SurveyAnswer["value"];
type Kind = { value: SurveyQuestionType; label: string; hint: string; group: string };

/** Os formatos de pergunta. Quase todos se respondem com um toque: resposta de
 * marcar se compara de relance, texto aberto precisa ser lido um por um. */
export const QUESTION_TYPES: Kind[] = [
  { value: "single_choice", label: "Escolha única", hint: "Uma opção da lista", group: "Marcar" },
  { value: "multiple_choice", label: "Múltipla escolha", hint: "Quantas opções quiser", group: "Marcar" },
  { value: "yes_no", label: "Sim ou não", hint: "Resposta direta", group: "Marcar" },
  { value: "ranking", label: "Ordem de prioridade", hint: "O que vem primeiro para o cliente", group: "Comparar" },
  { value: "rating", label: "Nota por item", hint: "De 1 a 5 em cada item da lista", group: "Comparar" },
  { value: "spectrum", label: "Entre dois lados", hint: "Ex.: sério ou divertido", group: "Comparar" },
  { value: "scale", label: "Escala de 1 a 5", hint: "Uma nota só", group: "Comparar" },
  { value: "nps", label: "NPS de 0 a 10", hint: "O quanto indicaria a empresa", group: "Comparar" },
  { value: "short_text", label: "Texto curto", hint: "Uma linha", group: "Preencher" },
  { value: "long_text", label: "Texto longo", hint: "Para contar com detalhe", group: "Preencher" },
  { value: "number", label: "Número", hint: "Valor, quantidade ou porcentagem", group: "Preencher" },
  { value: "date", label: "Data", hint: "Escolhida no calendário", group: "Preencher" },
];

export const YES_NO = ["Sim", "Não"];
const LISTS = new Set<SurveyQuestionType>(["single_choice", "multiple_choice", "ranking", "rating"]);
export const hasList = (type: SurveyQuestionType) => LISTS.has(type);

/** As opções como valem de fato: sem as vazias e sem as repetidas. */
export function questionOptions(question: Pick<SurveyQuestion, "type" | "options">): string[] {
  if (question.type === "yes_no") return YES_NO;
  return [...new Set((question.options || []).map((option) => option.trim()).filter(Boolean))];
}

/** Só o que o formato usa vai para o banco. */
export function cleanQuestion(question: SurveyQuestion): SurveyQuestion {
  const { type } = question;
  const options = type === "spectrum" ? questionOptions(question).slice(0, 2) : hasList(type) ? questionOptions(question) : undefined;
  return { ...question, options, unit: type === "number" ? question.unit?.trim() || undefined : undefined };
}

// ---------- Outro ----------
// Marcar “Outro” sem dizer qual não informa nada. O que a pessoa escreve vai
// junto da opção, como “Outro: feira do bairro”.
export const isOther = (option: string) => /^outr[oa]s?$/i.test(option.trim());
export const isPick = (option: string, value: string) => value === option || (isOther(option) && value.startsWith(option + ":"));
export const otherText = (option: string, value: string) => (value === option ? "" : value.slice(option.length + 2));

// ---------- Resposta ----------
export const isRating = (value: Value | undefined | null): value is Record<string, number> => typeof value === "object" && value !== null && !Array.isArray(value);

export function isAnswered(value: Value | undefined | null): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (isRating(value)) return Object.keys(value).length > 0;
  return typeof value === "number" || value.trim().length > 0;
}

/** Os itens que ainda não receberam nota. */
export const unrated = (question: SurveyQuestion, value: Value | undefined) =>
  question.type === "rating" ? questionOptions(question).filter((option) => !isRating(value) || !(option in value)) : [];

/** Lê o número do jeito que se escreve aqui: 12.000 é doze mil, 12,5 é doze e meio. */
export function parseNumber(text: string): number | undefined {
  const raw = text.replace(/[^\d.,-]/g, "");
  const plain = raw.includes(",") || /^-?\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const number = Number(plain);
  return /\d/.test(plain) && Number.isFinite(number) ? number : undefined;
}

export function formatNumber(value: number, unit = ""): string {
  const money = unit === "R$";
  const text = value.toLocaleString("pt-BR", { minimumFractionDigits: money && !Number.isInteger(value) ? 2 : 0, maximumFractionDigits: 2 });
  if (money) return `R$ ${text}`;
  return unit === "%" ? `${text}%` : [text, unit].filter(Boolean).join(" ");
}

const isoDate = (value: string) => value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

/** Para que lado a pessoa foi, em palavras. */
export function spectrumText(question: Pick<SurveyQuestion, "type" | "options">, value: number): string {
  const [left = "Primeiro lado", right = "Segundo lado"] = questionOptions(question);
  return [left, `Mais perto de “${left}”`, "No meio", `Mais perto de “${right}”`, right][Math.min(4, Math.max(0, Math.round(value) - 1))];
}

/** A resposta em uma linha de texto, para ler ou para mandar à IA do guia. */
export function answerText(question: SurveyQuestion | undefined, value: Value | undefined | null): string {
  if (!isAnswered(value)) return "";
  if (Array.isArray(value)) return question?.type === "ranking" ? value.map((item, i) => `${i + 1}º ${item}`).join(", ") : value.map((item) => item.trim()).join(" · ");
  if (isRating(value)) return Object.entries(value).map(([item, score]) => `${item}: ${score} de 5`).join(", ");
  if (typeof value === "number") {
    if (question?.type === "number") return formatNumber(value, question.unit);
    if (question?.type === "spectrum") return spectrumText(question, value);
    return question ? `${value} de ${question.type === "nps" ? 10 : 5}` : String(value);
  }
  const date = question?.type === "date" && isoDate(value!);
  return date ? `${date[3]}/${date[2]}/${date[1]}` : value!.trim();
}
