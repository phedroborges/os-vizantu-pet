import { CompletionMark } from "@/components/project-controls";
import { answerText, isRating, questionOptions, spectrumText } from "@/lib/survey-questions";
import type { SurveyAnswer, SurveyQuestion } from "@/lib/types";

/** Onde alguém ficou entre os dois lados. Com várias pessoas, a média. */
export function SpectrumLine({ question, value }: { question: SurveyQuestion; value: number }) {
  const [left, right] = questionOptions(question);
  return (
    <div className="sv-spectrum" role="img" aria-label={spectrumText(question, value)}>
      <span data-near={value < 3}>{left}</span>
      <i><b style={{ left: ((value - 1) / 4) * 100 + "%" }} /></i>
      <span data-near={value > 3}>{right}</span>
    </div>
  );
}

export function RatingBars({ items }: { items: { label: string; average: number }[] }) {
  return (
    <ul className="sv-bars">
      {items.map(({ label, average }) => (
        <li key={label}>
          <span>{label}</span>
          <i><b style={{ width: (average / 5) * 100 + "%" }} /></i>
          <small>{average.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</small>
        </li>
      ))}
    </ul>
  );
}

/** A resposta de uma pessoa, desenhada no formato em que foi dada. */
export function SurveyReply({ question, value }: { question: SurveyQuestion; value: SurveyAnswer["value"] }) {
  const { type } = question;
  if (isRating(value)) return <RatingBars items={Object.entries(value).map(([label, average]) => ({ label, average })).sort((a, b) => b.average - a.average)} />;
  if (type === "ranking" && Array.isArray(value)) return <ol className="sv-order">{value.map((item, i) => <li key={item}><b>{i + 1}º</b>{item}</li>)}</ol>;
  if (type === "multiple_choice" || type === "single_choice" || type === "yes_no")
    return <ul className="sv-picks">{(Array.isArray(value) ? value : [String(value)]).map((item) => <li key={item}><CompletionMark done />{item}</li>)}</ul>;
  if (type === "spectrum" && typeof value === "number") return <SpectrumLine question={question} value={value} />;
  if (type === "number" || type === "date") return <p className="sv-figure">{answerText(question, value)}</p>;
  if ((type === "scale" || type === "nps") && typeof value === "number") {
    const top = type === "nps" ? 10 : 5;
    return (
      <div className="sv-score">
        <strong>{value}</strong> de {top}
        <i aria-hidden="true">{Array.from({ length: top }, (_, i) => <b key={i} data-on={i < value} />)}</i>
      </div>
    );
  }
  return <p>{answerText(question, value)}</p>;
}
