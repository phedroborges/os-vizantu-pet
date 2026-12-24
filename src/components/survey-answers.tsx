"use client";

import { MessageSquareQuote } from "lucide-react";
import { useState } from "react";
import { ManagementEmpty } from "@/components/project-management";
import { formatDateTime } from "@/lib/dates";
import { RatingBars, SpectrumLine, SurveyReply } from "@/components/survey-reply";
import { formatNumber, isAnswered, spectrumText } from "@/lib/survey-questions";
import { npsScore, questionSummary, surveySections } from "@/lib/survey-results";
import type { Survey, SurveyQuestion } from "@/lib/types";

const QUOTES = 3;
/** Média de número grande com casa decimal parece precisão que não existe. */
const roundMean = (value: number) => (Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 10) / 10);

function Summary({ survey, question }: { survey: Survey; question: SurveyQuestion }) {
  const [all, setAll] = useState(false);
  const summary = questionSummary(survey, question);
  if (!summary.answered) return <p className="bc-hint">Ninguém respondeu esta pergunta.</p>;
  if (question.type === "nps") {
    const nps = npsScore(summary.counts!.flatMap(({ label, count }) => Array<number>(count).fill(Number(label))))!;
    return (
      <div className="sv-nps">
        <strong>{nps.score}<small>NPS</small></strong>
        <div>
          <div className="sv-split" role="img" aria-label={`${nps.promoters} promotores, ${nps.neutral} neutros, ${nps.detractors} detratores`}>
            {(["promoters", "neutral", "detractors"] as const).map((key) => (nps[key] ? <i key={key} data-kind={key} style={{ flexGrow: nps[key] }} /> : null))}
          </div>
          <p>
            <span data-kind="promoters">{nps.promoters} {nps.promoters === 1 ? "promotor" : "promotores"}</span>
            <span data-kind="neutral">{nps.neutral} {nps.neutral === 1 ? "neutro" : "neutros"}</span>
            <span data-kind="detractors">{nps.detractors} {nps.detractors === 1 ? "detrator" : "detratores"}</span>
          </p>
        </div>
      </div>
    );
  }
  if (summary.ranking) {
    const top = Math.max(...summary.ranking.map((item) => item.points));
    return (
      <ol className="sv-bars" data-kind="ranking">
        {summary.ranking.map(({ label, points, first }, i) => (
          <li key={label}>
            <b>{i + 1}º</b>
            <span>{label}</span>
            <i><b style={{ width: (points / top) * 100 + "%" }} /></i>
            <small>{first ? `${first}× em 1º` : ""}</small>
          </li>
        ))}
      </ol>
    );
  }
  if (summary.ratings) return <RatingBars items={summary.ratings} />;
  if (summary.entries) {
    const { entries } = summary;
    const say = (value: number) => formatNumber(value, question.unit);
    return (
      <>
        <p className="sv-average"><strong>{say(entries.length > 1 ? roundMean(summary.average!) : summary.average!)}</strong> {entries.length > 1 ? `de média, de ${say(entries.at(-1)!.value)} a ${say(entries[0].value)}` : entries[0].author}</p>
        {entries.length > 1 ? (
          <ul className="sv-figures">
            {(all ? entries : entries.slice(0, QUOTES)).map((item) => <li key={item.id}><span>{item.author}</span><small>{say(item.value)}</small></li>)}
          </ul>
        ) : null}
        {entries.length > QUOTES ? <button type="button" className="pl-text" onClick={() => setAll(!all)}>{all ? "Mostrar menos" : `Ver as ${entries.length} respostas`}</button> : null}
      </>
    );
  }
  if (question.type === "spectrum" && summary.average !== undefined)
    return (
      <>
        <SpectrumLine question={question} value={summary.average} />
        <p className="sv-note">{summary.counts!.flatMap(({ label, count }) => (count ? `${spectrumText(question, Number(label))}: ${count}` : [])).join(" · ")}</p>
      </>
    );
  if (summary.counts) {
    const peak = Math.max(...summary.counts.map((item) => item.count));
    return (
      <>
        {summary.average !== undefined ? <p className="sv-average"><strong>{summary.average.toFixed(1).replace(".", ",")}</strong> de média, de 1 a 5</p> : null}
        <ul className="sv-bars" data-kind={question.type}>
          {summary.counts.map(({ label, count }) => (
            <li key={label}>
              <span>{label}</span>
              <i><b style={{ width: (count / peak) * 100 + "%" }} /></i>
              <small>{count}</small>
            </li>
          ))}
        </ul>
        {summary.others?.length ? <p className="sv-note">Em “Outro”: {summary.others.join(", ")}</p> : null}
      </>
    );
  }
  const texts = summary.texts!;
  return (
    <div className="sv-quotes">
      {(all ? texts : texts.slice(0, QUOTES)).map((item) => (
        <blockquote key={item.id}>
          <p>{item.text}</p>
          <small>{item.author}</small>
        </blockquote>
      ))}
      {texts.length > QUOTES ? <button type="button" className="pl-text" onClick={() => setAll(!all)}>{all ? "Mostrar menos" : `Ver as ${texts.length} respostas`}</button> : null}
    </div>
  );
}

/** As respostas de uma pesquisa: o conjunto, quando há mais de uma, e cada
 * pessoa lida de ponta a ponta, nos blocos em que foi perguntada. Lista crua de
 * pergunta e resposta não ensina nada sobre a empresa. */
export function SurveyAnswers({ survey, emptyDetail = "Quando este formulário for respondido, você poderá ler cada resposta aqui." }: { survey: Survey; emptyDetail?: string }) {
  const responses = survey.responses.toReversed();
  const several = responses.length > 1;
  const [reading, setReading] = useState("");
  if (!responses.length) return <ManagementEmpty icon={MessageSquareQuote} title="Aguardando respostas" detail={emptyDetail} />;
  const response = several ? responses.find((item) => item.id === reading) : responses[0];
  const sections = surveySections(survey.questions);
  const values = new Map(response?.answers.map((answer) => [answer.questionId, answer.value]));
  const answered = survey.questions.filter((question) => isAnswered(values.get(question.id))).length;
  return (
    <div className="sv-answers">
      {several ? (
        <div className="pl-queues sv-people" role="group" aria-label="Quem respondeu">
          <button type="button" aria-pressed={!response} onClick={() => setReading("")}>Resumo de {responses.length}</button>
          {responses.map((item) => (
            <button type="button" key={item.id} aria-pressed={item.id === response?.id} onClick={() => setReading(item.id)}>{item.respondentName || "Anônimo"}</button>
          ))}
        </div>
      ) : null}
      {response ? (
        <p className="sv-byline">
          <strong>{response.respondentName || "Anônimo"}</strong>
          <span>{formatDateTime(response.createdAt)}</span>
          <span>{answered} de {survey.questions.length} respondidas</span>
        </p>
      ) : null}
      {sections.map((section) => {
        const items = response ? section.items.filter((question) => isAnswered(values.get(question.id))) : section.items;
        if (!items.length) return null;
        return (
          <section className="sv-block" key={section.name}>
            {section.name ? <h3>{section.name}</h3> : null}
            {items.map((question) => {
              const value = values.get(question.id);
              return (
                <div className="sv-answer" key={question.id}>
                  <strong>{question.title}</strong>
                  {response ? <SurveyReply question={question} value={value!} /> : <Summary survey={survey} question={question} />}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
