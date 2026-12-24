"use client";

import { ChevronRight, UserRoundPlus, X } from "lucide-react";
import { useState } from "react";

/** O link é um só e vai no grupo. Na primeira vez a pessoa escreve o nome;
 * depois, em qualquer aparelho, ela só toca nele. Não fecha tocando fora: sem
 * saber quem é, a resposta chegaria sem dono. */
export function IdentificationGate({
  known,
  current,
  onConfirm,
  onClose,
}: {
  known: string[];
  current: string;
  onConfirm: (name: string) => void;
  /** Sem nome ainda, fechar também fecha o conteúdo. */
  onClose: () => void;
}) {
  const [writing, setWriting] = useState(!known.length);
  const [name, setName] = useState("");
  return (
    <div className="cd-overlay cd-identify">
      <form
        className="cd-approval-modal cd-identify-modal"
        aria-label="Identificação"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(name);
        }}
      >
        <button className="cd-close" type="button" onClick={onClose} aria-label="Fechar">
          <X size={16} />
        </button>
        <h3>{writing ? "Como podemos te chamar?" : "Quem é você?"}</h3>
        <div className="cd-meta">
          {writing
            ? "É só desta vez. Na próxima, você toca no seu nome e entra."
            : "Seu nome acompanha as respostas enviadas à equipe."}
        </div>
        {writing ? (
          <>
            <label className="cd-reviewer-field">
              <span>Seu nome</span>
              <input
                autoFocus
                maxLength={60}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nome e sobrenome"
              />
            </label>
            <button type="submit" className="os-new" disabled={!name.trim()}>
              Continuar
            </button>
            {known.length ? (
              <button type="button" className="cd-note-toggle" onClick={() => setWriting(false)}>
                Voltar para a lista
              </button>
            ) : null}
          </>
        ) : (
          <div className="cd-people">
            {known.map((person) => (
              <button
                type="button"
                key={person}
                aria-current={person === current || undefined}
                onClick={() => onConfirm(person)}
              >
                <i aria-hidden="true">{person.charAt(0).toLocaleUpperCase("pt-BR")}</i>
                <strong>{person}</strong>
                <ChevronRight size={16} />
              </button>
            ))}
            <button type="button" onClick={() => setWriting(true)}>
              <i aria-hidden="true">
                <UserRoundPlus size={16} />
              </i>
              <strong>Sou outra pessoa</strong>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
