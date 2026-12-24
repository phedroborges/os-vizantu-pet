"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { CompletionMark } from "@/components/project-controls";
import { clauseTitle, inlineRuns, parseContractBlocks } from "@/lib/contract-blocks";
import { renderContract } from "@/lib/contract-render";
import { contractDate, contractSummary } from "@/lib/contract-summary";
import type { Contract } from "@/lib/types";

// O contrato na tela, com a mesma ordem e o mesmo texto do PDF (contract-pdf.ts):
// capa, resumo e cláusulas. Os dois leem os mesmos blocos.
const inline = (text: string): ReactNode[] =>
  inlineRuns(text).map((run, i) => (run.style === "bold" ? <strong key={i}>{run.text}</strong> : run.style === "pending" ? <mark className="contract-pending" key={i}>{run.text}</mark> : run.text));

export function ContractDocument({ contract }: { contract: Contract }) {
  const { text } = renderContract(contract.body, contract.fields, contract.paymentMode, contract.paymentStructure);
  const summary = contractSummary(contract);
  const blocks = parseContractBlocks(text);
  const title = blocks.flatMap((block) => (block.kind === "titulo" ? [block.text] : []))[0];
  return (
    <article className="ct-doc">
      <header className="ct-cover">
        <Image src="/brand/vizantu-white.svg" width={1518} height={296} alt="Vizantu" />
        <div>
          <span>Contrato</span>
          <h1>{summary.service}</h1>
          <p>{summary.client}</p>
        </div>
        <small>{contractDate(contract)}</small>
      </header>
      {summary.items.length ? (
        <section className="ct-summary">
          <h2>O contrato em resumo</h2>
          <dl>
            {summary.items.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
                {item.detail ? <small>{item.detail}</small> : null}
              </div>
            ))}
          </dl>
          {summary.scope.length ? (
            <div className="ct-scope">
              <h3>O que está incluído</h3>
              <ul>{summary.scope.map((item) => <li key={item}><CompletionMark done />{item}</li>)}</ul>
            </div>
          ) : null}
          {summary.guarantee ? (
            <div className="ct-guarantee">
              <h3>Garantia</h3>
              <p><strong>{summary.guarantee.goal}</strong> {summary.guarantee.detail}</p>
            </div>
          ) : null}
          <p className="ct-note">Este resumo ajuda na leitura. O que vale são as cláusulas a seguir.</p>
        </section>
      ) : null}
      <div className="ct-clauses">
        {title ? <h2 className="ct-title">{inline(title)}</h2> : null}
        {blocks.map((block, index) => {
          if (block.kind === "titulo") return null;
          if (block.kind === "clausula") return <h3 key={index}>{inline(clauseTitle(block.text))}</h3>;
          if (block.kind === "lista") return <ul key={index}>{block.items.map((item, i) => <li key={i}>{inline(item)}</li>)}</ul>;
          if (block.kind === "assinaturas") {
            return (
              <div className="ct-signatures" key={index}>
                {block.text.split("\n\n").map((part, i) => (
                  <p key={i}>{part.split("\n").map((line, j) => <span key={j}>{inline(line)}</span>)}</p>
                ))}
              </div>
            );
          }
          return <p key={index}>{inline(block.text)}</p>;
        })}
      </div>
    </article>
  );
}
