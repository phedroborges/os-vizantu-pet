// O PDF do mês de uma pessoa do criativo: a prévia, o fechamento e o
// comprovante são o mesmo documento, com o número que está na tela.

import { jsPDF } from "jspdf";
import type { ContractAssets } from "../contract-assets";
import { shortDate } from "../contract-summary";
import { isoDateInSaoPaulo } from "../dates";
import { drawMesh } from "../pdf-mesh";
import { brl, monthName } from "./calculations";
import type { PersonMonth } from "./team";

const C = { strong: "#7032e5", soft: "#f2ecff", bg: "#f6f6fa", line: "#ebecf2", text: "#14151c", muted: "#6d7183", white: "#ffffff", green: "#1c7a3f", amber: "#92561a" };
const LEFT = 16;
const RIGHT = 194;
const BOTTOM = 274;
const LOGO_RATIO = 295.55 / 1518.08;
const COLUMNS = { client: 92, format: 132, date: 158 };
const TITLES = { aberto: "Prévia do mês", fechado: "Fechamento do mês", pago: "Comprovante de pagamento" };

export function buildMonthPdf(data: PersonMonth, person: { name: string }, assets: ContractAssets) {
  const pdf = new jsPDF({ putOnlyUsedFonts: true, compress: true });
  pdf.addFileToVFS("VizantuPDF-Regular.ttf", assets.regular);
  pdf.addFont("VizantuPDF-Regular.ttf", "VizantuPDF", "normal");
  pdf.addFileToVFS("VizantuPDF-Semibold.ttf", assets.semibold);
  pdf.addFont("VizantuPDF-Semibold.ttf", "VizantuPDF", "bold");
  const title = TITLES[data.state];
  const number = data.closing ? `nº ${String(data.closing.number).padStart(5, "0")}` : "";
  const month = monthName(data.month);
  pdf.setProperties({ title: `${title} - ${person.name} - ${data.month}`, author: "Vizantu" });

  const font = (size: number, bold = false, color = C.text) => {
    pdf.setFont("VizantuPDF", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
  };
  const text = (value: string, x: number, y: number, size = 9, bold = false, color = C.text, align: "left" | "right" = "left") => {
    font(size, bold, color);
    pdf.text(value, x, y, { align });
  };
  const wrap = (value: string, width: number, size: number, bold = false): string[] => {
    font(size, bold);
    return pdf.splitTextToSize(value, width) as string[];
  };

  pdf.setFillColor(C.strong);
  pdf.rect(0, 0, 210, 74, "F");
  drawMesh(pdf, 118, 0, 92, 74, 9);
  pdf.addImage(assets.logoWhite, "PNG", LEFT, 13, 38, 38 * LOGO_RATIO, "vizantu-logo-branca");
  text([title, number].filter(Boolean).join(" "), LEFT, 38, 10, false, C.soft);
  text(wrap(person.name, 105, 21, true)[0], LEFT, 49, 21, true, C.white);
  text(month, LEFT, 58, 11, false, C.white);
  text(data.state === "pago" ? "Total pago" : "Total", RIGHT, 38, 10, false, C.soft, "right");
  text(brl(data.total), RIGHT, 50, 22, true, C.white, "right");
  const paid = data.pieces.filter((piece) => piece.amount !== null);
  text(`${paid.length} ${paid.length === 1 ? "peça" : "peças"}`, RIGHT, 58, 11, false, C.white, "right");

  let y = 88;
  const page = () => {
    pdf.addPage();
    pdf.addImage(assets.logo, "PNG", LEFT, 11, 28, 28 * LOGO_RATIO, "vizantu-logo");
    text(`${person.name}, ${month}`, RIGHT, 15.5, 8.5, true, C.muted, "right");
    y = 30;
  };
  const head = () => {
    text("Peça", LEFT, y, 8, true, C.muted);
    text("Cliente", COLUMNS.client, y, 8, true, C.muted);
    text("Tipo de peça", COLUMNS.format, y, 8, true, C.muted);
    text("Aprovada", COLUMNS.date, y, 8, true, C.muted);
    text("Valor", RIGHT, y, 8, true, C.muted, "right");
    y += 3.5;
  };
  const rule = () => {
    pdf.setDrawColor(C.line);
    pdf.setLineWidth(0.3);
    pdf.line(LEFT, y, RIGHT, y);
  };
  if (data.pieces.length) head();
  for (const piece of data.pieces) {
    const cells = [wrap(piece.name, COLUMNS.client - LEFT - 5, 9), wrap(piece.client || "Sem cliente", COLUMNS.format - COLUMNS.client - 4, 8.5), wrap(piece.format || "Sem tipo", COLUMNS.date - COLUMNS.format - 3, 8.5)];
    const height = Math.max(...cells.map((lines) => lines.length)) * 4.3 + 4.6;
    if (y + height > BOTTOM) {
      page();
      head();
    }
    rule();
    cells[0].forEach((line, i) => text(line, LEFT, y + 5.6 + i * 4.3, 9));
    cells[1].forEach((line, i) => text(line, COLUMNS.client, y + 5.6 + i * 4.3, 8.5, false, C.muted));
    cells[2].forEach((line, i) => text(line, COLUMNS.format, y + 5.6 + i * 4.3, 8.5, false, C.muted));
    text(piece.date ? shortDate(piece.date) : "", COLUMNS.date, y + 5.6, 8.5, false, C.muted);
    if (piece.amount === null) text(piece.issue === "Incluída no salário" ? "No salário" : "Sem valor", RIGHT, y + 5.6, 8.5, false, C.amber, "right");
    else text(brl(piece.amount), RIGHT, y + 5.6, 9, true, C.text, "right");
    y += height;
  }
  if (data.others.length) {
    y += 9;
    if (y + 16 > BOTTOM) page();
    text("Ajustes e outros valores", LEFT, y, 11, true);
    y += 4;
    for (const item of data.others) {
      const lines = wrap(item.description, 130, 9);
      const height = lines.length * 4.3 + 4.6;
      if (y + height > BOTTOM) page();
      rule();
      lines.forEach((line, i) => text(line, LEFT, y + 5.6 + i * 4.3, 9));
      text(brl(item.amount), RIGHT, y + 5.6, 9, true, item.amount < 0 ? C.amber : C.text, "right");
      y += height;
    }
  }

  const notes = data.state === "aberto"
    ? "Prévia: o valor muda conforme novas peças são aprovadas, até o mês fechar."
    : data.state === "fechado" ? "Emita a nota fiscal neste valor e envie em Meu financeiro." : data.closing?.invoiceName ? "Nota fiscal recebida." : "Emita a nota fiscal neste valor e envie em Meu financeiro.";
  y += 8;
  if (y + 27 > BOTTOM + 4) page();
  pdf.setFillColor(C.bg);
  pdf.roundedRect(LEFT, y, RIGHT - LEFT, 26, 2.5, 2.5, "F");
  text(data.closing?.paidOn ? `Pago em ${shortDate(data.closing.paidOn)}` : data.closing ? `Fechado em ${shortDate(isoDateInSaoPaulo(Date.parse(data.closing.closedAt)))}, a pagar` : "Mês em aberto", LEFT + 7, y + 10.5, 10.5, true, data.closing?.paidOn ? C.green : C.text);
  text(notes, LEFT + 7, y + 18, 8.5, false, C.muted);
  text(brl(data.total), RIGHT - 7, y + 15.4, 15, true, C.strong, "right");

  const count = pdf.getNumberOfPages();
  for (let i = 1; i <= count; i++) {
    pdf.setPage(i);
    text("Vizantu Ltda, CNPJ 45.724.220/0001-04", LEFT, 289, 7.5, false, C.muted);
    text(`Página ${i} de ${count}`, RIGHT, 289, 7.5, true, C.strong, "right");
  }
  const slug = person.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase();
  return { pdf, filename: `vizantu-${data.state === "pago" ? "comprovante" : data.state === "fechado" ? "fechamento" : "previa"}-${slug}-${data.month}.pdf` };
}
