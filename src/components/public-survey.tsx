"use client";

import { ArrowLeft, ArrowRight, RotateCcw, Save } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { CompletionMark, InlineNotes } from "@/components/project-controls";
import { DatePicker } from "@/components/vz/date-picker";
import { Logo } from "@/components/vz/logo";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import { formatNumber, isAnswered, isOther, isPick, isRating, otherText, parseNumber, questionOptions, spectrumText, unrated } from "@/lib/survey-questions";
import { surveySections } from "@/lib/survey-results";
import type { Survey, SurveyAnswer, SurveyQuestion } from "@/lib/types";

type Value = SurveyAnswer["value"];
type Draft = { nome: string; valores: Record<string, Value>; secao: number };
type Picture = { url?: string | null; color?: string | null };

// Um formulário longo numa página só não é respondido — é abandonado, ou pior,
// respondido com uma linha por pergunta só para acabar logo. Como o objetivo
// aqui é conhecer a empresa SEM reunião, a qualidade da resposta é o produto.
// Daí um bloco por vez, o progresso sempre à vista e o rascunho guardado NESTE
// navegador: um diagnóstico se responde em duas ou três sentadas.
const draftKey = (token: string) => `vz-survey-rascunho:${token}`;

function Brand({ projectName, picture }: { projectName: string; picture?: Picture }) {
  return (
    <div className="ps-brand">
      <Logo height={22} />
      <span>
        <Avatar name={projectName} imageUrl={picture?.url} color={picture?.color} size={30} />
        {projectName}
      </span>
    </div>
  );
}

/** Telas sem formulário: resposta enviada e pesquisa encerrada. */
export function PublicSurveyMessage({ projectName, projectAvatar, title, detail, dog, children }: { projectName: string; projectAvatar?: Picture; title: string; detail: string; dog: "pitbull" | "pastor"; children?: React.ReactNode }) {
  return (
    <section className="ps-message">
      <Brand projectName={projectName} picture={projectAvatar} />
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        <p>{detail}</p>
        {children}
      </div>
      <i className="rl-dog" data-dog={dog} aria-hidden="true" />
    </section>
  );
}

type Labels = { "aria-labelledby": string; "aria-invalid"?: true };

/** Mostra o que a pessoa digita e guarda o número. Ao sair do campo, 12000 vira 12.000. */
function NumberField({ value, unit = "", change, label }: { value: Value | undefined; unit?: string; change: (value: Value) => void; label: Labels }) {
  const written = typeof value === "number" ? formatNumber(value) : "";
  const [typing, setTyping] = useState<string | null>(null);
  const before = unit === "R$";
  return (
    <label className="ps-text ps-number">
      {before ? <span>{unit}</span> : null}
      <input
        {...label}
        inputMode="decimal"
        placeholder="0"
        value={typing ?? written}
        onChange={(e) => { const text = e.target.value.replace(/[^\d.,-]/g, ""); setTyping(text); change(parseNumber(text) ?? ""); }}
        onBlur={() => setTyping(null)}
      />
      {unit && !before ? <span>{unit}</span> : null}
    </label>
  );
}

function Answer({ question, value, change, invalid }: { question: SurveyQuestion; value: Value | undefined; change: (value: Value) => void; invalid: boolean }) {
  const label: Labels = { "aria-labelledby": `titulo-${question.id}`, "aria-invalid": invalid || undefined };
  const group = { role: "group", "aria-labelledby": label["aria-labelledby"] };
  const { type } = question;
  const options = questionOptions(question);
  if (type === "short_text") return <input className="ps-text" {...label} value={String(value ?? "")} placeholder="Sua resposta" onChange={(e) => change(e.target.value)} />;
  if (type === "long_text")
    return (
      <div className="ps-text ps-long">
        <InlineNotes {...label} value={String(value ?? "")} placeholder="Escreva à vontade" onChange={(e) => change(e.target.value)} />
      </div>
    );
  if (type === "number") return <NumberField value={value} unit={question.unit} change={change} label={label} />;
  if (type === "date") return <div {...group}><DatePicker className="ps-text ps-date" value={typeof value === "string" ? value : ""} onChange={change} placeholder="Escolher data" /></div>;
  if (type === "scale" || type === "nps") {
    const nps = type === "nps";
    return (
      <div className="ps-scale" data-kind={type}>
        <div {...group}>
          {Array.from({ length: nps ? 11 : 5 }, (_, i) => i + (nps ? 0 : 1)).map((number) => (
            <button type="button" key={number} aria-pressed={value === number} onClick={() => change(number)}>{number}</button>
          ))}
        </div>
        <p><span>{nps ? "Nada provável" : "Nota menor"}</span><span>{nps ? "Muito provável" : "Nota maior"}</span></p>
      </div>
    );
  }
  if (type === "spectrum")
    return (
      <div className="ps-spectrum">
        <p><strong>{options[0]}</strong><strong>{options[1]}</strong></p>
        <div {...group}>
          {[1, 2, 3, 4, 5].map((point) => (
            <button type="button" key={point} aria-label={spectrumText(question, point)} aria-pressed={value === point} onClick={() => change(point)}><i /></button>
          ))}
        </div>
        <small aria-live="polite">{typeof value === "number" ? spectrumText(question, value) : "Toque no ponto mais próximo do que você pensa"}</small>
      </div>
    );
  if (type === "rating") {
    const scores = isRating(value) ? value : {};
    return (
      <div className="ps-rates" {...group}>
        <small>De 1, a menor nota, até 5, a maior</small>
        {options.map((option) => (
          <div key={option} role="group" aria-label={option}>
            <span>{option}</span>
            <div>
              {[1, 2, 3, 4, 5].map((score) => (
                <button type="button" key={score} aria-pressed={scores[option] === score} onClick={() => change({ ...scores, [option]: score })}>{score}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }
  const picked = Array.isArray(value) ? value : [];
  // Lista longa de nomes curtos, como os meses, cabe em colunas.
  const compact = options.length > 6 && options.every((option) => option.length <= 16);
  if (type === "ranking")
    return (
      <div className="ps-choices" data-compact={compact} {...group}>
        <small>{picked.length ? "Toque de novo para tirar da ordem" : "Toque na ordem: primeiro o que mais importa"}</small>
        {options.map((option) => {
          const place = picked.indexOf(option) + 1;
          return (
            <button type="button" key={option} aria-pressed={!!place} onClick={() => change(place ? picked.filter((item) => item !== option) : [...picked.filter((item) => options.includes(item)), option])}>
              <i>{place ? `${place}º` : null}</i>
              {option}
            </button>
          );
        })}
      </div>
    );
  const many = type === "multiple_choice";
  const current = many ? picked : typeof value === "string" ? [value] : [];
  return (
    <div className="ps-choices" data-kind={type} data-compact={compact} role={many ? "group" : "radiogroup"} aria-labelledby={label["aria-labelledby"]}>
      {many ? <small>Pode marcar mais de uma</small> : null}
      {options.map((option) => {
        const chosen = current.find((item) => isPick(option, item));
        const others = current.filter((item) => item !== chosen);
        const set = (next: string) => change(many ? [...others, next] : next);
        return (
          <div key={option}>
            <label>
              <input type={many ? "checkbox" : "radio"} name={question.id} checked={chosen !== undefined} onChange={(e) => (e.target.checked ? set(option) : change(others))} />
              <CompletionMark done={chosen !== undefined} filled />
              {option}
            </label>
            {chosen !== undefined && isOther(option) ? <input className="ps-text" aria-label={`${option}: qual?`} placeholder="Qual?" value={otherText(option, chosen)} onChange={(e) => set(e.target.value ? `${option}: ${e.target.value}` : option)} /> : null}
          </div>
        );
      })}
    </div>
  );
}

export function PublicSurvey({ survey, projectName, projectAvatar, trial, request = sendRequest }: { survey: Survey; projectName: string; projectAvatar?: Picture; /** A equipe vendo como ficou: nada é guardado nem enviado. */ trial?: boolean; request?: SendRequest }) {
  const sections = useMemo(() => surveySections(survey.questions), [survey.questions]);
  // Nome, respostas e bloco são UM rascunho, não três estados soltos: é assim
  // que eles são gravados e restaurados.
  const [draft, setDraft] = useState<Draft>({ nome: "", valores: {}, secao: 0 });
  const [restored, setRestored] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const { nome, valores } = draft;
  const step = Math.min(draft.secao, Math.max(0, sections.length - 1));

  // A leitura acontece depois de montar, e não num inicializador de useState,
  // porque o servidor não tem localStorage: preencher os campos já na primeira
  // renderização faria o HTML do cliente divergir do que veio pronto.
  useEffect(() => {
    if (trial) return;
    try {
      const stored = window.localStorage.getItem(draftKey(survey.token));
      if (!stored) return;
      const saved = JSON.parse(stored) as Draft;
      const values = saved.valores || {};
      /* eslint-disable react-hooks/set-state-in-effect -- só dá para restaurar depois de montar. */
      setDraft({ nome: saved.nome || "", valores: values, secao: saved.secao || 0 });
      setRestored(Object.values(values).some(isAnswered));
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {
      // Janela anônima ou armazenamento bloqueado: o formulário continua
      // funcionando, só não lembra de nada.
    }
  }, [survey.token, trial]);

  function update(patch: Partial<Draft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (trial) return;
    try { window.localStorage.setItem(draftKey(survey.token), JSON.stringify(next)); } catch { /* idem */ }
  }
  function answer(id: string, value: Value) {
    update({ valores: { ...valores, [id]: value } });
    setMissing((current) => current.filter((item) => item !== id));
  }

  const section = sections[step];
  const last = step >= sections.length - 1;
  const answered = survey.questions.filter((question) => isAnswered(valores[question.id])).length;
  const started = answered > 0;

  function go(next: number) {
    setMissing([]);
    setError("");
    setRestored(false);
    update({ secao: next });
    top.current?.scrollIntoView({ block: "start" });
    window.setTimeout(() => top.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true }), 0);
  }

  /** Aponta a primeira obrigatória em branco do bloco. Verdadeiro se está tudo certo. */
  function check() {
    const blank = (section?.items || []).filter((question) => question.required && (!isAnswered(valores[question.id]) || unrated(question, valores[question.id]).length)).map((question) => question.id);
    setMissing(blank);
    if (blank.length) document.getElementById(`pergunta-${blank[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    return !blank.length;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // Enter num campo curto no meio do formulário avança, não envia.
    if (!check() || sending) return;
    if (!last) return go(step + 1);
    if (trial) return setDone(true);
    setSending(true);
    setError("");
    const answers: SurveyAnswer[] = survey.questions.filter((question) => isAnswered(valores[question.id])).map((question) => ({ questionId: question.id, value: valores[question.id] }));
    try {
      const response = await request(`/api/p/${survey.token}`, jsonBody("POST", { respondentName: nome, answers }));
      if (!response.ok) return setError(await responseError(response, "enviar as respostas"));
      try { window.localStorage.removeItem(draftKey(survey.token)); } catch { /* idem */ }
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch {
      setError(networkError("enviar as respostas"));
    } finally {
      setSending(false);
    }
  }

  const Root = trial ? "div" : "main";
  if (done)
    return (
      <Root className="ps-root" data-trial={trial}>
        <PublicSurveyMessage projectName={projectName} projectAvatar={projectAvatar} dog="pitbull" title={nome.trim() ? `Obrigado, ${nome.trim().split(/\s+/)[0]}!` : "Obrigado!"} detail="Suas respostas já estão com a equipe da Vizantu. Pode fechar esta página.">
          {trial ? <button type="button" className="pc-manage" onClick={() => { setDone(false); setDraft({ nome: "", valores: {}, secao: 0 }); }}><RotateCcw size={15} /> Ver do começo</button> : null}
        </PublicSurveyMessage>
      </Root>
    );

  return (
    <Root className="ps-root" data-trial={trial}>
      <form onSubmit={submit} noValidate>
        <header className="ps-cover" data-short={step > 0}>
          <Brand projectName={projectName} picture={projectAvatar} />
          <h1>{survey.title}</h1>
          {step === 0 ? <p>{survey.description || "Responda com calma. Quanto mais detalhe, melhor a gente entende o seu negócio."}</p> : null}
        </header>
        <div ref={top} className="ps-progress">
          {sections.length > 1 ? (
            <>
              <div className="ps-steps" aria-hidden="true">{sections.map((item, index) => <i key={item.name} data-state={index < step ? "done" : index === step ? "now" : ""} />)}</div>
              <p>Bloco {step + 1} de {sections.length}<span>{answered} de {survey.questions.length} respondidas</span></p>
              <h2 tabIndex={-1}>{section.name || `Bloco ${step + 1}`}</h2>
            </>
          ) : null}
          {restored ? <p className="ps-restored" role="status"><Save size={15} /> Retomamos de onde você parou. Nada foi enviado ainda.</p> : null}
        </div>

        {step === 0 ? (
          <label className="ps-question">
            <strong>Seu nome</strong>
            <input className="ps-text" autoComplete="name" placeholder="Para sabermos com quem falamos" value={nome} onChange={(e) => update({ nome: e.target.value })} />
          </label>
        ) : null}
        {(section?.items || []).map((question) => {
          const blank = missing.includes(question.id);
          return (
            <div className="ps-question" data-missing={blank} id={`pergunta-${question.id}`} key={question.id}>
              <strong id={`titulo-${question.id}`}>{question.title}{question.required ? null : <small>Opcional</small>}</strong>
              {question.description ? <p>{question.description}</p> : null}
              <Answer question={question} value={valores[question.id]} change={(value) => answer(question.id, value)} invalid={blank} />
              {blank ? <p role="alert">{isAnswered(valores[question.id]) ? `Falta dar nota em ${unrated(question, valores[question.id]).join(", ")}.` : "Esta pergunta é obrigatória."}</p> : null}
            </div>
          );
        })}

        {error ? <p role="alert" className="ps-error">{error} Suas respostas continuam aqui.</p> : null}
        <footer>
          {step > 0 ? <button type="button" className="pc-manage" onClick={() => go(step - 1)}><ArrowLeft size={16} /> Voltar</button> : <span />}
          <button type="submit" className="os-new" disabled={sending || !survey.questions.length} key={last ? "send" : "next"} onClick={last ? undefined : (event) => { event.preventDefault(); if (check()) go(step + 1); }}>
            {last ? (sending ? "Enviando…" : "Enviar respostas") : <>Continuar <ArrowRight size={16} /></>}
          </button>
        </footer>
        <p className="ps-note">{trial ? "Assim o cliente vê. Aqui nada é enviado." : started ? "Guardado neste aparelho. Dá para fechar e voltar depois." : "O que você escrever fica guardado neste aparelho."}</p>
      </form>
    </Root>
  );
}
