import { ArrowRight } from "lucide-react";

export type WelcomeState = {
  /** Mês do plano por extenso ("dezembro"); vazio em campanha. */
  month: string;
  formats: (string | null)[];
  /** Conteúdos esperando a resposta do cliente. */
  pending: number;
  resolved: number;
  /** Algum conteúdo desta etapa já teve resposta. */
  started: boolean;
  /** Tudo o que falta responder já é arte ou vídeo pronto. */
  onlyMaterials: boolean;
  allApproved: boolean;
  hasRequests: boolean;
};

const KINDS = [
  { test: /reels|v[ií]deo/i, one: "vídeo", many: "vídeos" },
  { test: /carross/i, one: "carrossel", many: "carrosséis" },
  { test: /est[aá]t|imagem/i, one: "estático", many: "estáticos" },
  { test: /stor(y|ies)/i, one: "story", many: "stories" },
  { test: /./, one: "outro", many: "outros" },
];

/** O total do plano e quanto há de cada formato. A soma sempre fecha. */
export function formatCounts(formats: (string | null)[]) {
  const counts = KINDS.map(() => 0);
  for (const format of formats) counts[KINDS.findIndex((kind) => kind.test.test(format || "outro"))] += 1;
  const label = (count: number, one: string, many: string) => ({ count, label: count === 1 ? one : many });
  return [
    label(formats.length, "conteúdo", "conteúdos"),
    ...KINDS.map((kind, index) => label(counts[index], kind.one, kind.many)).filter((entry) => entry.count),
  ];
}

export function welcomeCopy(state: WelcomeState): { title: string; detail: string; action?: string } {
  const { month, pending, resolved } = state;
  const preparing = state.formats.length - pending - resolved;
  if (pending && !state.started) {
    const title = state.onlyMaterials
      ? `Os materiais ${month ? `de ${month}` : "da campanha"} chegaram`
      : month ? `Seu plano de ${month} chegou` : "Sua campanha chegou";
    return { title, detail: "Dá uma olhada e diz o que achou.", action: "Começar a aprovar" };
  }
  if (pending) return { title: `${pending === 1 ? "Falta" : "Faltam"} ${pending} para você ver`, detail: "Continue de onde parou.", action: "Continuar" };
  if (!state.formats.length) return { title: "Tudo certo por aqui", detail: "Nada para revisar agora." };
  if (preparing) return { title: "Você está em dia", detail: `${preparing} ${preparing === 1 ? "conteúdo ainda está" : "conteúdos ainda estão"} em preparação.` };
  if (state.allApproved) return { title: "Tudo aprovado. Obrigado!", detail: "Agora é com a gente." };
  if (state.hasRequests) return { title: "Tudo respondido. Obrigado!", detail: "Vamos cuidar do que você pediu." };
  return { title: "Tudo certo por aqui", detail: "Agora é com a gente." };
}

/** A chegada do portal: diz o que chegou, quanto falta e onde tocar. */
export function ClientWelcome({ state, onStart }: { state: WelcomeState; onStart?: () => void }) {
  const copy = welcomeCopy(state);
  const total = state.formats.length;
  const preparing = total - state.pending - state.resolved;
  const arriving = state.pending > 0 && !state.started;
  return (
    <div className="cd-welcome">
      <div className="cd-welcome-dog" aria-hidden="true" />
      <div className="cd-welcome-text">
        <h1>{copy.title}</h1>
        <p>{copy.detail}</p>
      </div>
      {arriving ? (
        <ul className="cd-welcome-counts">
          {formatCounts(state.formats).map((entry) => (
            <li key={entry.label}><strong>{entry.count}</strong> <span>{entry.label}</span></li>
          ))}
        </ul>
      ) : total ? (
        <div className="cd-welcome-progress">
          <div role="progressbar" aria-label="Conteúdos resolvidos" aria-valuemin={0} aria-valuemax={total} aria-valuenow={state.resolved}>
            <i style={{ width: `${(state.resolved / total) * 100}%` }} />
          </div>
          <span>{state.resolved} de {total} {total === 1 ? "resolvido" : "resolvidos"}</span>
          {preparing ? <span>{preparing} em preparação</span> : null}
        </div>
      ) : null}
      {copy.action && onStart ? <button type="button" onClick={onStart}>{copy.action} <ArrowRight size={18} /></button> : null}
    </div>
  );
}
