import { answerText, isAnswered, isPick, isRating, otherText, questionOptions } from "./survey-questions";
import type { Survey, SurveyQuestion, SurveyResponse } from "./types";

export type SurveySection<T = SurveyQuestion> = { name: string; items: T[] };

/** As perguntas nos blocos em que aparecem para o cliente. Pesquisa antiga, sem
 * bloco, vira um bloco só, sem nome. */
export function surveySections(questions: SurveyQuestion[]): SurveySection[] {
  const sections: SurveySection[] = [];
  for (const question of questions) {
    const name = question.section?.trim() || "";
    const same = sections.find((section) => section.name === name);
    if (same) same.items.push(question);
    else sections.push({ name, items: [question] });
  }
  return sections;
}

/** Promotores (9 e 10) menos detratores (0 a 6), em pontos de -100 a 100. */
export function npsScore(scores: number[]) {
  if (!scores.length) return null;
  const promoters = scores.filter((score) => score >= 9).length;
  const detractors = scores.filter((score) => score <= 6).length;
  return {
    score: Math.round(((promoters - detractors) / scores.length) * 100),
    promoters,
    neutral: scores.length - promoters - detractors,
    detractors,
    total: scores.length,
  };
}

const answersOf = (survey: Pick<Survey, "responses">, id: string) =>
  survey.responses.flatMap((response: SurveyResponse) => {
    const value = response.answers.find((answer) => answer.questionId === id)?.value;
    return isAnswered(value) ? [{ value: value!, response }] : [];
  });

export function surveyNps(survey: Pick<Survey, "questions" | "responses">) {
  const ids = survey.questions.filter((question) => question.type === "nps").map((question) => question.id);
  return npsScore(
    ids.flatMap((id) => answersOf(survey, id).flatMap(({ value }) => (typeof value === "number" ? value : []))),
  );
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** O que as respostas dizem de uma pergunta, no formato que ela pede. */
export function questionSummary(survey: Pick<Survey, "responses">, question: SurveyQuestion) {
  const answers = answersOf(survey, question.id);
  const author = (response: SurveyResponse) => response.respondentName || "Anônimo";
  const numbers = answers.flatMap(({ value }) => (typeof value === "number" ? value : []));
  const asked = questionOptions(question);
  if (question.type === "single_choice" || question.type === "multiple_choice" || question.type === "yes_no") {
    const picks = answers.flatMap(({ value }) => (Array.isArray(value) ? value : [String(value)]));
    const labels = picks.map((pick) => asked.find((option) => isPick(option, pick)) ?? pick);
    // Uma opção que saiu da pergunta continua contando: alguém respondeu isso.
    const options = [...new Set([...asked, ...labels])];
    return {
      answered: answers.length,
      counts: options.map((label) => ({ label, count: labels.filter((pick) => pick === label).length })),
      others: picks.flatMap((pick) => {
        const option = asked.find((item) => isPick(item, pick));
        return (option && otherText(option, pick).trim()) || [];
      }),
    };
  }
  if (question.type === "ranking") {
    const orders = answers.flatMap(({ value }) => (Array.isArray(value) ? [value] : []));
    const options = [...new Set([...asked, ...orders.flat()])];
    // O primeiro lugar vale o número de itens, o último vale um. Quem ficou de
    // fora da ordem de alguém não pontua ali.
    const ranking = options.map((label) => ({
      label,
      points: orders.reduce((sum, order) => sum + (order.includes(label) ? options.length - order.indexOf(label) : 0), 0),
      first: orders.filter((order) => order[0] === label).length,
    }));
    return { answered: orders.length, ranking: ranking.sort((a, b) => b.points - a.points || b.first - a.first) };
  }
  if (question.type === "rating") {
    const scores = answers.flatMap(({ value }) => (isRating(value) ? [value] : []));
    const options = [...new Set([...asked, ...scores.flatMap((item) => Object.keys(item))])];
    const ratings = options.flatMap((label) => {
      const given = scores.flatMap((item) => (label in item ? item[label] : []));
      return given.length ? { label, average: mean(given) } : [];
    });
    return { answered: scores.length, ratings: ratings.sort((a, b) => b.average - a.average) };
  }
  if (question.type === "number") {
    const entries = answers.flatMap(({ value, response }) => (typeof value === "number" ? { id: response.id, author: author(response), value } : []));
    return { answered: numbers.length, average: numbers.length ? mean(numbers) : undefined, entries: entries.sort((a, b) => b.value - a.value) };
  }
  if (question.type === "scale" || question.type === "nps" || question.type === "spectrum") {
    const [from, to] = question.type === "nps" ? [0, 10] : [1, 5];
    return {
      answered: numbers.length,
      average: numbers.length ? mean(numbers) : undefined,
      counts: Array.from({ length: to - from + 1 }, (_, i) => ({
        label: String(from + i),
        count: numbers.filter((value) => value === from + i).length,
      })),
    };
  }
  const texts = answers.flatMap(({ value, response }) => (typeof value === "string" ? { text: answerText(question, value), author: author(response), id: response.id } : []));
  return { answered: answers.length, texts: texts.reverse() };
}
