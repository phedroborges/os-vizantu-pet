"use client";

import { ExternalLink, Plus, X } from "lucide-react";
import { useState } from "react";
import { siteMeta } from "@/components/markdown-lite";
import { asLink, referenceLeftover, referenceLinks } from "@/lib/content-fields";

function LinkCard({ href }: { href: string }) {
  const site = siteMeta(href);
  const { pathname, hostname } = new URL(href);
  return (
    <a className="reference-card" href={href} target="_blank" rel="noopener noreferrer" title={href}>
      <span className="reference-card__icon">{site.icon}</span>
      <span className="reference-card__copy"><strong>{site.label}</strong><small>{hostname.replace(/^www\./, "")}{pathname.replace(/\/$/, "")}</small></span>
      <ExternalLink className="reference-card__open" size={13} aria-hidden />
    </a>
  );
}

/** Referência para ler: só os links. Sem link, não aparece nada. */
export function ReferenceList({ value }: { value: string | null | undefined }) {
  const links = referenceLinks(value);
  return links.length ? <ul className="reference-links">{links.map((href) => <li key={href}><LinkCard href={href} /></li>)}</ul> : null;
}

/** Referência para editar. Texto antigo não some sozinho: quem edita leva para o direcionamento. */
export function ReferenceField({ value, disabled, onChange, onMoveText }: {
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  /** Recebe o texto antigo e os links que ficam. */
  onMoveText: (text: string, links: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState("");
  const links = referenceLinks(value);
  const old = referenceLeftover(value);
  const save = (next: string[]) => onChange([old, ...next].filter(Boolean).join("\n"));

  function add(text: string) {
    if (!text.trim()) return setProblem("");
    const alone = asLink(text);
    const found = alone ? [alone] : referenceLinks(text);
    if (!found.length) return setProblem("Aqui entram só links. O texto vai no direcionamento.");
    setProblem("");
    setTyped("");
    const next = [...new Set([...links, ...found])];
    if (next.length > links.length) save(next);
  }

  return (
    <div className="reference-field">
      {links.length ? (
        <ul className="reference-links">
          {links.map((href) => (
            <li key={href}>
              <LinkCard href={href} />
              {disabled ? null : <button type="button" className="reference-remove" aria-label={`Remover ${href}`} onClick={() => save(links.filter((link) => link !== href))}><X size={13} /></button>}
            </li>
          ))}
        </ul>
      ) : null}
      {disabled ? null : (
        <form className="reference-add" onSubmit={(event) => { event.preventDefault(); add(typed); }}>
          <input
            value={typed}
            inputMode="url"
            aria-label="Link de referência"
            aria-invalid={problem ? true : undefined}
            placeholder={links.length ? "Colar outro link" : "Colar um link"}
            onChange={(event) => { setTyped(event.target.value); setProblem(""); }}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData("text/plain");
              if (typed || !(asLink(pasted) || referenceLinks(pasted).length)) return;
              event.preventDefault();
              add(pasted);
            }}
            onBlur={() => add(typed)}
          />
          {typed.trim() ? <button type="submit" onMouseDown={(event) => event.preventDefault()}><Plus size={13} />Adicionar</button> : null}
        </form>
      )}
      {problem ? <p className="reference-problem" role="alert">{problem}</p> : null}
      {old ? (
        <div className="reference-old">
          <p>{old}</p>
          {disabled ? null : <button type="button" onClick={() => onMoveText(old, links.join("\n"))}>Levar texto para o direcionamento</button>}
        </div>
      ) : null}
    </div>
  );
}
