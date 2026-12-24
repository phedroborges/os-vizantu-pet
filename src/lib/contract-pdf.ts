// O PDF do contrato, na mesma linguagem do relatório de resultados: capa roxa
// com a malha, uma página de resumo e as cláusulas em fundo branco, para ler e
// imprimir. O texto é o mesmo da tela (contract-document.tsx).

import { jsPDF } from "jspdf";
import type { ContractAssets } from "./contract-assets";
import { clauseTitle, inlineRuns, parseContractBlocks, type InlineRun } from "./contract-blocks";
import { contractFileName, renderContract } from "./contract-render";
import { contractDate, contractSummary } from "./contract-summary";
import { drawMesh } from "./pdf-mesh";
import type { Contract } from "./types";

const C = { strong: "#7032e5", soft: "#f2ecff", bg: "#f6f6fa", line: "#ebecf2", text: "#14151c", muted: "#6d7183", white: "#ffffff", green: "#1c9a6c", amber: "#8a5a00", amberBg: "#fff1cc" };
const PAGE_W = 210;
const PAGE_H = 297;
const LEFT = 20;
const RIGHT = PAGE_W - LEFT;
const WIDTH = RIGHT - LEFT;
const BOTTOM = PAGE_H - 24;
const LOGO_RATIO = 295.55 / 1518.08;

export function buildContractPdf(contract: Contract, assets: ContractAssets) {
  const { text: body } = renderContract(contract.body, contract.fields, contract.paymentMode, contract.paymentStructure);
  const summary = contractSummary(contract);
  const pdf = new jsPDF({ putOnlyUsedFonts: true, compress: true });
  pdf.addFileToVFS("VizantuPDF-Regular.ttf", assets.regular);
  pdf.addFont("VizantuPDF-Regular.ttf", "VizantuPDF", "normal");
  pdf.addFileToVFS("VizantuPDF-Semibold.ttf", assets.semibold);
  pdf.addFont("VizantuPDF-Semibold.ttf", "VizantuPDF", "bold");
  pdf.setProperties({ title: contract.title, author: "Vizantu" });

  const font = (size: number, bold = false, color = C.text) => {
    pdf.setFont("VizantuPDF", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
  };
  const text = (value: string, x: number, y: number, size = 10, bold = false, color = C.text, align: "left" | "right" = "left") => {
    font(size, bold, color);
    pdf.text(value, x, y, { align });
  };
  const wrap = (value: string, width: number, size: number, bold = false): string[] => {
    font(size, bold);
    return pdf.splitTextToSize(value, width) as string[];
  };
  const fit = (value: string, width: number, size: number, bold = true) => {
    font(size, bold);
    return Math.min(size, (size * width) / Math.max(1, pdf.getTextWidth(value)));
  };
  const box = (x: number, top: number, width: number, height: number, fill: string) => {
    pdf.setFillColor(fill);
    pdf.roundedRect(x, top, width, height, 2.5, 2.5, "F");
  };
  const rule = (top: number, from = LEFT, to = RIGHT, color = C.line) => {
    pdf.setDrawColor(color);
    pdf.setLineWidth(0.3);
    pdf.line(from, top, to, top);
  };

  // Quebra um texto com trechos em negrito, palavra por palavra. A fonte muda no
  // meio da linha, então o quebrador do jsPDF não serve.
  type Line = InlineRun[];
  const richLines = (value: string, width: number, size: number): Line[] => {
    const lines: Line[] = [[]];
    let used = 0;
    for (const run of inlineRuns(value))
      for (const word of run.text.split(/(\s+)/)) {
        if (!word) continue;
        font(size, run.style !== "");
        const wide = pdf.getTextWidth(word);
        const space = !word.trim();
        if (used + wide > width && !space && lines.at(-1)!.length) {
          lines.push([]);
          used = 0;
        }
        if (space && !lines.at(-1)!.length) continue;
        lines.at(-1)!.push({ text: word, style: run.style });
        used += wide;
      }
    return lines;
  };
  const drawLine = (line: Line, x: number, y: number, size: number) => {
    let at = x;
    for (const run of line) {
      font(size, run.style !== "", run.style === "pending" ? C.amber : C.text);
      const wide = pdf.getTextWidth(run.text);
      if (run.style === "pending") {
        pdf.setFillColor(C.amberBg);
        pdf.rect(at - 0.3, y - size * 0.31, wide + 0.6, size * 0.42, "F");
      }
      pdf.text(run.text, at, y);
      at += wide;
    }
  };

  let y = 0;
  const page = () => {
    pdf.addPage();
    pdf.addImage(assets.logo, "PNG", LEFT, 12, 30, 30 * LOGO_RATIO, "vizantu-logo");
    text(summary.brand, RIGHT, 16.4, fit(summary.brand, 110, 8.5), true, C.muted, "right");
    rule(23);
    y = 33;
  };
  const ensure = (height: number) => {
    if (y + height > BOTTOM) page();
  };

  // ---------- Capa ----------
  pdf.setFillColor(C.strong);
  pdf.rect(0, 0, PAGE_W, PAGE_H, "F");
  drawMesh(pdf, PAGE_W - 110, 0, 110, PAGE_H, 11);
  pdf.addImage(assets.logoWhite, "PNG", LEFT, 24, 52, 52 * LOGO_RATIO, "vizantu-logo-branca");
  const service = wrap(summary.service, WIDTH - 10, 34, true);
  const client = wrap(summary.client, WIDTH - 10, 15);
  let top = 150 - service.length * 7;
  text("Contrato de prestação de serviços", LEFT, top - 15, 11, false, C.soft);
  service.forEach((line, i) => text(line, LEFT, top + i * 13.5, 34, true, C.white));
  top += service.length * 13.5;
  client.forEach((line, i) => text(line, LEFT, top + i * 7, 15, false, C.white));
  text("Vizantu Ltda, CNPJ 45.724.220/0001-04", LEFT, PAGE_H - 24, 9.5, false, C.soft);
  if (contractDate(contract)) text(contractDate(contract), LEFT, PAGE_H - 30, 9.5, true, C.white);

  // ---------- Resumo ----------
  if (summary.items.length) {
    page();
    text("O contrato em resumo", LEFT, y + 6, 22, true);
    y += 17;
    const gap = 5;
    const wide = (WIDTH - gap) / 2;
    for (let i = 0; i < summary.items.length; i += 2) {
      const row = summary.items.slice(i, i + 2);
      const details = row.map((item) => (item.detail ? wrap(item.detail, wide - 12, 9) : []));
      const height = 22 + Math.max(0, ...details.map((lines) => lines.length)) * 4.4;
      ensure(height);
      row.forEach((item, at) => {
        const x = LEFT + at * (wide + gap);
        const main = i === 0 && at === 0;
        box(x, y, wide, height, main ? C.strong : C.bg);
        text(item.label, x + 6, y + 8.5, 9, false, main ? C.soft : C.muted);
        text(item.value, x + 6, y + 17, fit(item.value, wide - 12, 17), true, main ? C.white : C.text);
        details[at].forEach((line, n) => text(line, x + 6, y + 22.6 + n * 4.4, 9, false, main ? C.soft : C.muted));
      });
      y += height + gap;
    }
    if (summary.scope.length) {
      y += 6;
      ensure(20);
      text("O que está incluído", LEFT, y + 4, 13, true);
      y += 11;
      const rows = Math.ceil(summary.scope.length / 2);
      for (let i = 0; i < rows; i++) {
        const cells = [summary.scope[i], summary.scope[i + rows]].filter(Boolean).map((item) => wrap(item, wide - 10, 10));
        const height = Math.max(...cells.map((lines) => lines.length)) * 4.8 + 3.4;
        ensure(height);
        cells.forEach((lines, at) => {
          const x = LEFT + at * (wide + gap);
          pdf.setFillColor(C.green);
          pdf.circle(x + 2.2, y + 2.6, 2.2, "F");
          pdf.setDrawColor(C.white);
          pdf.setLineWidth(0.5);
          pdf.lines([[0.8, 0.8], [1.5, -1.7]], x + 1.1, y + 2.75);
          lines.forEach((line, n) => text(line, x + 7, y + 3.9 + n * 4.8, 10));
        });
        y += height;
      }
    }
    if (summary.guarantee) {
      y += 6;
      const lines = richLines(`**${summary.guarantee.goal}** ${summary.guarantee.detail}`, WIDTH - 14, 10);
      const height = 17 + lines.length * 5;
      ensure(height);
      box(LEFT, y, WIDTH, height, C.soft);
      text("Garantia", LEFT + 7, y + 9.5, 13, true, C.strong);
      lines.forEach((line, i) => drawLine(line, LEFT + 7, y + 16.5 + i * 5, 10));
      y += height;
    }
    y += 7;
    ensure(6);
    text("Este resumo ajuda na leitura. O que vale são as cláusulas a seguir.", LEFT, y + 3, 8.5, false, C.muted);
  }

  // ---------- Cláusulas ----------
  page();
  const STEP = 5.1;
  const rich = (value: string, indent = 0, after = 3.2) => {
    const lines = richLines(value, WIDTH - indent, 10);
    lines.forEach((line, i) => {
      // Uma linha só, no pé ou no topo da página, atrapalha a leitura.
      const left = lines.length - i;
      ensure(STEP * (i === 0 ? (left === 3 ? 3 : Math.min(2, left)) : left === 2 ? 2 : 1));
      drawLine(line, LEFT + indent, y + 3.6, 10);
      y += STEP;
    });
    y += after;
  };
  for (const block of parseContractBlocks(body)) {
    if (block.kind === "titulo") {
      for (const line of wrap(block.text.replace(/[«»*]/g, ""), WIDTH, 15, true)) {
        text(line, LEFT, y + 5, 15, true);
        y += 7;
      }
      y += 5;
    } else if (block.kind === "clausula") {
      const lines = wrap(clauseTitle(block.text), WIDTH, 13, true);
      ensure(lines.length * 6 + 20);
      y += 4;
      for (const line of lines) {
        text(line, LEFT, y + 4.5, 13, true, C.strong);
        y += 6;
      }
      y += 3;
    } else if (block.kind === "lista") {
      block.items.forEach((item, i) => {
        ensure(STEP);
        pdf.setFillColor(C.strong);
        // O ponto fica na página da primeira linha do item.
        const lines = richLines(item, WIDTH - 6, 10);
        ensure(Math.min(2, lines.length) * STEP);
        pdf.circle(LEFT + 1.6, y + 2.4, 0.7, "F");
        rich(item, 6, i === block.items.length - 1 ? 3.2 : 1.4);
      });
    } else if (block.kind === "assinaturas") {
      const [place, ...parties] = block.text.split("\n\n").map((part) => part.split("\n").filter((line) => line.trim()));
      const wide = (WIDTH - 12) / 2;
      const drawn = parties.map((lines) => lines.flatMap((line) => richLines(line, wide, 9)));
      ensure(48 + Math.max(0, ...drawn.map((lines) => lines.length)) * 4.6);
      y += 6;
      rich(place.join(" "), 0, 0);
      y += 28;
      drawn.forEach((lines, i) => {
        const x = LEFT + (i % 2) * (wide + 12);
        rule(y, x, x + wide, C.text);
        lines.forEach((line, n) => drawLine(line, x, y + 6 + n * 4.6, 9));
      });
      y += 10 + Math.max(0, ...drawn.map((lines) => lines.length)) * 4.6;
    } else {
      // "1.1.2. Tráfego pago:" é o título da lista que vem depois: não fica só no pé.
      if (/^\*\*[^*]+\*\*$/.test(block.text)) ensure(STEP * 3);
      rich(block.text);
    }
  }

  // ---------- Rodapé ----------
  const count = pdf.getNumberOfPages();
  for (let i = 2; i <= count; i++) {
    pdf.setPage(i);
    rule(PAGE_H - 16);
    text(contract.title, LEFT, PAGE_H - 9.5, fit(contract.title, 130, 8, false), false, C.muted);
    text(`Página ${i} de ${count}`, RIGHT, PAGE_H - 9.5, 8, true, C.strong, "right");
  }
  return { pdf, filename: contractFileName(contract.title) + ".pdf" };
}
