import type { CSSProperties, ReactNode } from "react";
import { docLines, docParts, lineClass } from "@/lib/markdown-doc";

function inline(text: string): ReactNode[] {
  return docParts(text).map((part, index) => {
    if (part.type === "code") return <code key={index}>{part.text}</code>;
    if (part.type === "strong") return <strong key={index}>{inline(part.text)}</strong>;
    if (part.type === "em") return <em key={index}>{inline(part.text)}</em>;
    if (part.type === "link") return <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a>;
    return part.text;
  });
}

/** Documento em markdown só para leitura, com o mesmo desenho do editor. */
export function DocText({ text }: { text: string }) {
  return (
    <div className="md-doc">
      {docLines(text).map((line, index) => (
        <div key={index} className={lineClass(line)} data-mark={line.mark} style={line.depth ? ({ "--depth": line.depth } as CSSProperties) : undefined} {...(line.kind === "heading" ? { role: "heading", "aria-level": line.level } : {})}>
          {line.cells ? line.cells.slice(1, -1).map((cell, at) => <span key={at} className="md-cell">{inline(cell.trim())}</span>) : line.kind === "code" ? line.text || <br /> : line.text ? inline(line.text) : line.kind === "split" ? null : <br />}
        </div>
      ))}
    </div>
  );
}
