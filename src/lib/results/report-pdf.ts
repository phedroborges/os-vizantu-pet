// O PDF do relatório de resultados.
//
// Mesma linguagem visual do extrato de produção (finance/statement-pdf.ts):
// faixa roxa no topo, logo, bloco de abertura lilás, números em caixas, cartões
// brancos com contorno fino e rodapé com paginação. A diferença é o conteúdo:
// aqui o documento é para o cliente, então o texto é o do relatório e nada
// aponta para dentro do sistema.

import { comparison } from "./comparison";
import { AcroFormTextField, jsPDF } from "jspdf";
import { drawMesh } from "../pdf-mesh";
import type { StatementAssets } from "../finance/statement-assets";
import type { ResultsMetric, ResultsReport, ResultsSection } from "./types";

// A paleta de impressão espelha src/styles/vizantu.css (tema claro).
const C = {
  brand: "#8652f0",
  strong: "#7032e5",
  deep: "#4b23b8",
  soft: "#f2ecff",
  bg: "#f6f6fa",
  line: "#ebecf2",
  text: "#14151c",
  muted: "#6d7183",
  white: "#ffffff",
  green: "#1c7a3f",
  red: "#b3322b",
  redBg: "#fdeeee",
  redLine: "#f3c9c6",
  gray: "#b9a4ec",
};

/** Imagem já carregada: os bytes em data URL e o tamanho original, para manter
 * a proporção. */
export type ResultsImage = { data: string; width: number; height: number };

/** Um emoji inteiro, com seletor de variação e sequências unidas por ZWJ. */
export const EMOJI = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}️?)*/gu;

const LEFT = 16;

export function buildResultsPdf(input: {
  clientName: string;
  title: string;
  report: ResultsReport;
  assets: StatementAssets;
  images?: Record<string, ResultsImage>;
  emoji?: Record<string, ResultsImage>;
}) {
  const { clientName, title, report, assets, images = {}, emoji = {} } = input;
  // Com compressão, o jsPDF grava os campos de formulário como fluxos e o
  // Chrome deixa de reconhecê-los: documento com campo sai sem comprimir.
  const hasFields = report.sections.some((section) => section.callouts?.some((item) => item.editable));
  // Deitado é para apresentar na tela: mesma margem, página mais larga, e cada
  // seção abre a sua própria página, como um slide.
  const landscape = report.orientation === "landscape";
  const PAGE_W = landscape ? 297 : 210;
  const PAGE_H = landscape ? 210 : 297;
  const RIGHT = PAGE_W - LEFT;
  const WIDTH = RIGHT - LEFT;
  const BOTTOM = PAGE_H - 24;
  // O que sobra de largura em relação à página em pé vai para as barras.
  const EXTRA = PAGE_W - 210;
  const pdf = new jsPDF({
    orientation: landscape ? "landscape" : "portrait",
    putOnlyUsedFonts: true,
    compress: !hasFields,
  });
  pdf.addFileToVFS("VizantuPDF-Regular.ttf", assets.regular);
  pdf.addFont("VizantuPDF-Regular.ttf", "VizantuPDF", "normal");
  pdf.addFileToVFS("VizantuPDF-Semibold.ttf", assets.semibold);
  pdf.addFont("VizantuPDF-Semibold.ttf", "VizantuPDF", "bold");
  pdf.setProperties({ title: `${title} - ${clientName} - ${report.period}`, author: "Vizantu" });

  const font = (size: number, bold = false, color = C.text) => {
    pdf.setFont("VizantuPDF", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
  };
  const text = (
    value: string,
    x: number,
    y: number,
    size = 9,
    bold = false,
    color = C.text,
    align: "left" | "center" | "right" = "left",
  ) => {
    font(size, bold, color);
    pdf.text(value, x, y, { align });
  };
  const wrap = (value: string, width: number, size = 9, bold = false): string[] => {
    font(size, bold);
    return pdf.splitTextToSize(value, width) as string[];
  };
  const box = (x: number, y: number, width: number, height: number, fill: string, stroke = fill) => {
    pdf.setFillColor(fill);
    pdf.setDrawColor(stroke);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(x, y, width, height, 2.5, 2.5, "FD");
  };
  const trendColor = (metric: ResultsMetric, onDark = false) =>
    onDark ? C.white : metric.trend === "up" ? C.green : metric.trend === "down" ? C.red : C.muted;

  const mesh = (x: number, top: number, w: number, h: number) => drawMesh(pdf, x, top, w, h);
  const fit = (value: string, width: number, size: number, bold = true) => {
    font(size, bold);
    return Math.min(size, (size * width) / Math.max(1, pdf.getTextWidth(value)));
  };
  const rule = (top: number) => {
    pdf.setDrawColor(C.line);
    pdf.setLineWidth(0.3);
    pdf.line(LEFT, top, RIGHT, top);
  };
  const heading = report.labels?.header?.trim() || "Resultados";
  const header = (continued = false) => {
    pdf.setFillColor(C.white);
    pdf.rect(0, 0, PAGE_W, PAGE_H, "F");
    pdf.addImage(assets.logo, "PNG", LEFT, 10, 35, (35 * 295.55) / 1518.08, "vizantu-logo");
    text(
      continued ? clientName : heading.toUpperCase(),
      RIGHT,
      12,
      fit(continued ? clientName : heading, 120, 8),
      true,
      C.strong,
      "right",
    );
    const when = (report.labels?.period ? report.labels.period + " · " : "") + report.period;
    text(when, RIGHT, 17, fit(when, 125, 10), true, C.text, "right");
    if (continued) rule(23);
  };
  let y = 0;
  const page = () => {
    pdf.addPage();
    header(true);
    y = 30;
  };
  const ensure = (height: number) => {
    if (y + height > BOTTOM) page();
  };
  header();
  const names = wrap(clientName, 132 + EXTRA, 25, true);
  const titles = wrap(title, 133 + EXTRA, 11, true);
  const banner = Math.max(35, 16 + names.length * 10 + titles.length * 5.2);
  pdf.setFillColor(C.strong);
  pdf.rect(0, 24, PAGE_W, banner, "F");
  mesh(PAGE_W - 75, 24, 75, banner);
  names.forEach((name, i) => text(name, LEFT, 41 + i * 10, 25, true, C.white));
  titles.forEach((line, i) => text(line, LEFT, 40 + names.length * 10 + i * 5.2, 11, true, C.soft));
  y = 24 + banner + 8;
  if (report.intro?.trim()) {
    for (const line of wrap(report.intro.trim(), WIDTH, 10)) {
      ensure(5.2);
      text(line, LEFT, y + 3.5, 10);
      y += 5.2;
    }
    y += 6;
  }

  // As barras de cada linha têm escala própria. Números, datas e variações
  // vêm do relatório, inclusive quando o custo cai e o resultado melhora.
  const kpis = report.kpis ?? [];
  const paired = kpis.some((k) => k.previous);
  const lineHeight = 14;
  const startMetrics = () => {
    text(paired ? "Evolução no período" : "Indicadores do período", LEFT, y + 5, 15, true);
    if (paired) {
      const key = (x: number, label: string, color: string) => {
        pdf.setFillColor(color);
        pdf.circle(x, y + 3.8, 1.2, "F");
        text(label, x + 3, y + 4.9, fit(label, 32, 7.2), true, C.muted);
      };
      key(121 + EXTRA, report.previousPeriod || "Anterior", C.gray);
      key(160 + EXTRA, report.period, C.strong);
    }
    y += 10;
  };
  if (kpis.length) {
    ensure(11 + Math.min(4, kpis.length) * lineHeight);
    startMetrics();
    for (const metric of kpis) {
      const labelLines = wrap(metric.label, paired ? 50 : 75, 9, true);
      const deltaLines = metric.delta ? wrap(metric.delta, 29, 8, true) : [];
      const height = Math.max(lineHeight, 5 + Math.max(labelLines.length, deltaLines.length) * 4.3);
      if (y + height > BOTTOM) {
        page();
        startMetrics();
      }
      const middle = y + height / 2;
      rule(y);
      labelLines.forEach((line, i) =>
        text(line, LEFT, middle + 1.2 + (i - (labelLines.length - 1) / 2) * 4.3, 9, true),
      );
      const ratios = comparison(metric.previous, metric.value);
      if (ratios) {
        ratios.forEach((ratio, i) => {
          const by = middle + (i ? 0.7 : -3.5);
          pdf.setFillColor(C.bg);
          pdf.roundedRect(69, by, 48 + EXTRA, 2.8, 1, 1, "F");
          if (ratio > 0) {
            pdf.setFillColor(i ? C.strong : C.gray);
            const r = Math.min(1, ratio * 24);
            pdf.roundedRect(69, by, (48 + EXTRA) * ratio, 2.8, r, r, "F");
          }
        });
      }
      if (metric.previous) {
        text(metric.previous, 157 + EXTRA, middle - 1.8, fit(metric.previous, 37, 8, false), false, C.muted, "right");
        text(metric.value, 157 + EXTRA, middle + 3.8, fit(metric.value, 37, 12), true, C.text, "right");
      } else {
        text(metric.value, 157 + EXTRA, middle + 2, fit(metric.value, paired ? 86 : 59, 14), true, C.strong, "right");
      }
      if (deltaLines.length) {
        const pillHeight = 4 + deltaLines.length * 4.1;
        box(
          162 + EXTRA,
          middle - pillHeight / 2,
          32,
          pillHeight,
          metric.trend === "up" ? "#e2f6ed" : metric.trend === "down" ? C.redBg : C.bg,
        );
        deltaLines.forEach((line, i) =>
          text(
            line,
            178 + EXTRA,
            middle + 1.2 + (i - (deltaLines.length - 1) / 2) * 4.1,
            8,
            true,
            trendColor(metric),
            "center",
          ),
        );
      }
      y += height;
    }
    rule(y);
    y += 8;
  }

  // ---------- Seções ----------
  const paragraph = (value: string, size = 9, color = C.text) => {
    for (const line of wrap(value, WIDTH, size)) {
      ensure(5);
      text(line, LEFT, y + 3, size, false, color);
      y += size * 0.5;
    }
    y += 3;
  };

  const metricGrid = (metrics: ResultsMetric[]) => {
    const columns = metrics.length === 4 ? 2 : Math.min(3, metrics.length);
    const gap = 4;
    const width = (WIDTH - gap * (columns - 1)) / columns;
    for (let start = 0; start < metrics.length; start += columns) {
      ensure(24);
      metrics.slice(start, start + columns).forEach((metric, index) => {
        const x = LEFT + index * (width + gap);
        box(x, y, width, 21, C.bg);
        const label = metric.label.toUpperCase();
        const paired = !!metric.previous && columns <= 2;
        text(label, x + 4, y + 6.5, fit(label, paired ? width * 0.54 : width - 8, 6.5), true, C.muted);
        if (paired)
          text(
            "Antes " + metric.previous,
            x + width - 4,
            y + 6.5,
            fit("Antes " + metric.previous, width * 0.36, 7, false),
            false,
            C.muted,
            "right",
          );
        text(metric.value, x + 4, y + 14.5, metric.value.length > 16 ? 9.5 : 12, true);
        if (metric.delta) text(metric.delta, x + width - 4, y + 14.5, 7.5, true, trendColor(metric), "right");
        if (metric.detail) text(metric.detail, x + 4, y + 18.8, fit(metric.detail, width - 8, 7, false), false, C.muted);
      });
      y += 24;
    }
    y += 2;
  };

  const barChart = (chart: NonNullable<ResultsSection["bars"]>) => {
    const items = chart.items.filter((item) => Number.isFinite(item.value));
    if (!items.length) return;
    const maximum = Math.max(...items.map((item) => item.value), 1);
    // O gráfico fica inteiro numa página sempre que couber em uma.
    const total = (chart.title ? 7 : 0) + items.length * 7.5;
    ensure(total < Math.min(200, BOTTOM - 30) ? total : 14);
    if (chart.title) {
      text(chart.title, LEFT, y + 3, 8, true, C.muted);
      y += 7;
    }
    // O valor pode ser uma frase ("223 · 73% compraram"): a barra cede espaço.
    pdf.setFont("VizantuPDF", "bold").setFontSize(8.5);
    const track = Math.min(
      84 + EXTRA,
      RIGHT - 82 - 4 - Math.max(...items.map((item) => pdf.getTextWidth(item.display ?? String(item.value)))),
    );
    for (const item of items) {
      ensure(8);
      text(
        wrap(item.label, 62, 8.5, Boolean(item.highlight))[0],
        LEFT,
        y + 4,
        8.5,
        Boolean(item.highlight),
        item.highlight ? C.strong : C.text,
      );
      pdf.setFillColor(C.bg);
      pdf.roundedRect(82, y + 0.5, track, 4.5, 2, 2, "F");
      // Numa comparação, só a barra do cliente fica na cor da marca.
      const compared = items.some((entry) => entry.highlight);
      pdf.setFillColor(compared && !item.highlight ? C.gray : C.brand);
      if (item.value > 0) pdf.roundedRect(82, y + 0.5, (item.value / maximum) * track, 4.5, 2, 2, "F");
      text(item.display ?? String(item.value), RIGHT, y + 4, 8.5, true, item.highlight ? C.strong : C.text, "right");
      y += 7.5;
    }
    y += 3;
  };

  const table = (data: NonNullable<ResultsSection["table"]>): void => {
    const columns = data.columns.length;
    if (!columns) return;
    const covers = (data.previews ?? []).flatMap((item, i) => {
      const image = images[item?.poster || item?.video || ""];
      return image && data.rows[i] ? [{ image, name: item?.title || data.rows[i][0], i }] : [];
    });
    // Cada bloco mantém as capas ao lado dos respectivos números.
    if (covers.length > 6 || (covers.length && data.rows.length > 16)) {
      const cut = Math.min(covers[6]?.i ?? 16, 16);
      table({ ...data, rows: data.rows.slice(0, cut), previews: data.previews?.slice(0, cut) });
      page();
      table({ ...data, rows: data.rows.slice(cut), previews: data.previews?.slice(cut) });
      return;
    }
    let left = LEFT;
    let galleryEnd = 0;
    if (covers.length) {
      // Até três linhas, as capas ficam numa fileira só, na altura da tabela.
      const short = landscape && data.rows.length <= 3;
      const cols = short ? covers.length : Math.min(3, Math.ceil(covers.length / 2));
      const tile = 33;
      const tall = short ? 40 : 49;
      const step = tall + 14;
      const height = Math.ceil(covers.length / cols) * step;
      ensure(height);
      galleryEnd = y + height;
      left += cols * tile + 5;
      covers.forEach(({ image, name }, i) => {
        const cx = LEFT + (i % cols + 0.5) * tile;
        const top = y + Math.floor(i / cols) * step;
        const scale = Math.min((tile - 3) / image.width, tall / image.height);
        const w = image.width * scale, h = image.height * scale;
        pdf.addImage(image.data, image.data.startsWith("data:image/png") ? "PNG" : "JPEG",
          cx - w / 2, top + (tall - h) / 2, w, h, undefined, "FAST");
        wrap(name, tile - 2, 7.2, true).slice(0, 2).forEach((line, n) =>
          text(line, cx, top + tall + 4 + n * 3.2, 7.2, true, C.deep, "center"));
      });
      if (!landscape) {
        y = galleryEnd;
        galleryEnd = 0;
        left = LEFT;
      }
    }
    const width = RIGHT - left;
    // A primeira coluna costuma ser o nome (campanha, post): fica mais larga.
    const first = columns > 1 ? width * 0.4 : width;
    const rest = columns > 1 ? (width - first) / (columns - 1) : 0;
    // Coluna de número alinha à direita; coluna de texto, à esquerda.
    const numeric = data.columns.map(
      (_, index) =>
        index > 0 && data.rows.filter((cells) => /\d/.test(String(cells[index] ?? ""))).length * 2 > data.rows.length,
    );
    const description = columns === 3 && numeric[1] && !numeric[2] && landscape;
    const sizes = description ? [width * 0.34, width * 0.12, width * 0.54] : data.columns.map((_, i) => i ? rest : first);
    const x = (index: number) =>
      left + sizes.slice(0, index).reduce((sum, w) => sum + w, 0) + (numeric[index] ? sizes[index] - 3 : 3);
    const row = (cells: string[], headerRow: boolean) => {
      const size = headerRow ? 6.8 : 8.5;
      // Texto comprido quebra em linhas em vez de ser cortado.
      const lines = cells
        .slice(0, columns)
        .map((cell, index) =>
          wrap(String(cell), sizes[index] - 6, size, headerRow || index === 0).slice(
            0,
            headerRow ? 2 : 4,
          ),
        );
      const step = headerRow ? 3.4 : 4.2;
      const height = 7 + (Math.max(...lines.map((cell) => cell.length), 1) - 1) * step;
      if (!headerRow && y + height + 1 > BOTTOM) {
        page();
        row(data.columns.map(column => column.toUpperCase()), true);
      }
      ensure(height + 1);
      if (headerRow) {
        pdf.setFillColor(C.bg);
        pdf.rect(left, y, width, height, "F");
      }
      lines.forEach((cell, index) =>
        cell.forEach((line, rowIndex) =>
          text(
            line,
            x(index),
            y + 4.8 + rowIndex * step,
            size,
            headerRow || index === 0,
            headerRow ? C.muted : C.text,
            numeric[index] ? "right" : "left",
          ),
        ),
      );
      y += height;
      if (!headerRow) {
        pdf.setDrawColor(C.line);
        pdf.setLineWidth(0.2);
        pdf.line(left, y, RIGHT, y);
      }
    };
    // O cabeçalho não fica sozinho no fim da página: precisa caber junto com
    // as primeiras linhas (a tabela inteira, se for curta).
    ensure(Math.min(10 + data.rows.length * 8, 40));
    row(
      data.columns.map((column) => column.toUpperCase()),
      true,
    );
    data.rows.forEach((cells) => row(cells, false));
    y = Math.max(y, galleryEnd) + 5;
  };

  // Fluxograma: etapas em caixas da mesma altura, ligadas por setas desenhadas
  // (a fonte do PDF não tem o caractere de seta).
  const flows = (items: NonNullable<ResultsSection["flows"]>) => {
    const arrow = 7;
    for (const flow of items) {
      const steps = flow.steps.slice(0, 5);
      if (!steps.length) continue;
      const width = (WIDTH - arrow * (steps.length - 1)) / steps.length;
      const laid = steps.map((step) => ({
        label: wrap(step.label, width - 6, 8.5, true).slice(0, 3),
        detail: step.detail ? wrap(step.detail, width - 6, 7.5).slice(0, 4) : [],
      }));
      const height = Math.max(
        ...laid.map((step) => 8 + step.label.length * 3.9 + (step.detail.length ? 1.2 + step.detail.length * 3.4 : 0)),
      );
      const head = flow.title || flow.tag ? 8 : 0;
      ensure(head + height + 6);
      if (flow.title) text(wrap(flow.title, WIDTH - 60, 9.5, true)[0], LEFT, y + 4, 9.5, true);
      if (flow.tag) {
        font(6.8, true);
        const tagWidth = pdf.getTextWidth(flow.tag) + 5;
        pdf.setFillColor(C.deep);
        pdf.roundedRect(RIGHT - tagWidth, y, tagWidth, 5.5, 1.5, 1.5, "F");
        text(flow.tag, RIGHT - 2.5, y + 3.8, 6.8, true, C.white, "right");
      }
      y += head;
      laid.forEach((step, index) => {
        const x = LEFT + index * (width + arrow);
        const first = index === 0;
        box(x, y, width, height, first ? C.strong : C.soft);
        step.label.forEach((line, row) => text(line, x + 3, y + 6.5 + row * 3.9, 8.5, true, first ? C.white : C.text));
        const top = y + 6.5 + step.label.length * 3.9 + 1.2;
        step.detail.forEach((line, row) => text(line, x + 3, top + row * 3.4, 7.5, false, first ? C.soft : C.muted));
        if (index < laid.length - 1) {
          const middle = y + height / 2;
          pdf.setDrawColor(C.brand);
          pdf.setFillColor(C.brand);
          pdf.setLineWidth(0.5);
          pdf.line(x + width + 1, middle, x + width + arrow - 2.6, middle);
          pdf.triangle(
            x + width + arrow - 1,
            middle,
            x + width + arrow - 3,
            middle - 1.6,
            x + width + arrow - 3,
            middle + 1.6,
            "F",
          );
        }
      });
      y += height + 6;
    }
  };

  const bullets = (items: string[], heading: string) => {
    ensure(16);
    text(heading, LEFT, y + 3, 8, true, C.muted);
    y += 7;
    for (const item of items) {
      const lines = wrap(item, WIDTH - 7, 9);
      ensure(lines.length * 4.6 + 2);
      pdf.setFillColor(C.brand);
      pdf.circle(LEFT + 1.5, y + 2, 0.9, "F");
      lines.forEach((line, rowIndex) => text(line, LEFT + 6, y + 3 + rowIndex * 4.6, 9));
      y += lines.length * 4.6 + 2;
    }
    y += 3;
  };

  // A fonte do PDF não tem emoji. No título dos cartões (onde vão as mensagens
  // prontas) cada emoji entra como imagem, na linha do texto; o que não veio
  // desenhado some junto com o espaço que o antecede.
  const emojiSide = (size: number) => size * 0.37;
  const known = (value: string) =>
    value.replace(new RegExp(`\\s*(${EMOJI.source})`, "gu"), (match, symbol: string) => (emoji[symbol] ? match : ""));
  const pieces = (value: string) => {
    const parts: { value: string; emoji: boolean }[] = [];
    let last = 0;
    for (const match of value.matchAll(EMOJI)) {
      if (match.index > last) parts.push({ value: value.slice(last, match.index), emoji: false });
      parts.push({ value: match[0], emoji: true });
      last = match.index + match[0].length;
    }
    if (last < value.length) parts.push({ value: value.slice(last), emoji: false });
    return parts;
  };
  const richWidth = (value: string, size: number, bold: boolean) => {
    font(size, bold);
    return pieces(value).reduce((sum, part) => sum + (part.emoji ? emojiSide(size) : pdf.getTextWidth(part.value)), 0);
  };
  const richWrap = (value: string, width: number, size: number, bold: boolean): string[] => {
    const lines: string[] = [];
    let line = "";
    for (const word of known(value).split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && richWidth(next, size, bold) > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  };
  const richText = (value: string, x: number, lineY: number, size: number, bold: boolean, color = C.text) => {
    const side = emojiSide(size);
    for (const part of pieces(value)) {
      if (part.emoji) {
        pdf.addImage(emoji[part.value].data, "PNG", x, lineY - side * 0.84, side, side, `emoji-${part.value}`, "FAST");
        x += side;
        continue;
      }
      text(part.value, x, lineY, size, bold, color);
      x += pdf.getTextWidth(part.value);
    }
  };

  // Alertas saem em vermelho; os trechos de destaque (callouts), em lilás.
  let fields = 0;
  const cards = (items: NonNullable<ResultsSection["callouts"]>, tone: "alert" | "callout") => {
    const fill = tone === "alert" ? C.redBg : C.soft;
    const stroke = tone === "alert" ? C.redLine : C.soft;
    const accent = tone === "alert" ? C.red : C.strong;
    for (const item of items) {
      const titleLines = richWrap(item.title, WIDTH - 16, 10, true);
      const detailLines = item.detail ? wrap(item.detail, WIDTH - 16, 8.5) : [];
      const textHeight = 15 + titleLines.length * 4.8 + (detailLines.length ? detailLines.length * 4.2 + 2 : 0);
      // O campo digitável leva o mesmo texto, sem emoji (campo de formulário
      // não tem imagem). Texto mais longo rola dentro do campo.
      const fieldHeight = item.editable ? titleLines.length * 4.6 + 4 : 0;
      const height = textHeight + (fieldHeight ? fieldHeight + 11 : 0);
      ensure(height + 4);
      box(LEFT, y, WIDTH, height, fill, stroke);
      if (fieldHeight) {
        const top = y + textHeight + 5;
        text((item.editableLabel?.trim() || "Sua versão").toUpperCase(), LEFT + 7, top, 6.5, true, accent);
        box(LEFT + 7, top + 2.5, WIDTH - 14, fieldHeight, C.white, C.line);
        // O campo é desenhado em Helvetica, que só entra no arquivo se for
        // usada em algum texto: sem isto, o campo aparece vazio.
        if (!fields) {
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(1);
          pdf.text(" ", 0, 0);
        }
        const field = new AcroFormTextField();
        field.fieldName = `texto-${(fields += 1)}`;
        field.multiline = true;
        field.fontSize = 9;
        field.value = item.title.replace(new RegExp(`\\s*(${EMOJI.source})`, "gu"), "");
        field.x = LEFT + 8;
        field.y = top + 3.5;
        field.width = WIDTH - 16;
        field.height = fieldHeight - 2;
        pdf.addField(field);
      }
      pdf.setFillColor(accent);
      pdf.rect(LEFT, y + 2.5, 1.4, height - 5, "F");
      const tag = item.tag.toUpperCase();
      font(6.5, true);
      const tagWidth = pdf.getTextWidth(tag) + 5;
      pdf.setFillColor(accent);
      pdf.roundedRect(LEFT + 7, y + 4.5, tagWidth, 5, 1.5, 1.5, "F");
      text(tag, LEFT + 9.5, y + 8, 6.5, true, C.white);
      titleLines.forEach((line, row) => richText(line, LEFT + 7, y + 15.5 + row * 4.8, 10, true));
      detailLines.forEach((line, row) =>
        text(line, LEFT + 7, y + 16.5 + titleLines.length * 4.8 + row * 4.2, 8.5, false, C.muted),
      );
      y += height + 4;
    }
    y += 2;
  };

  // Gatilhos: a frase à esquerda e, à direita, a mensagem de exemplo com a
  // frase em destaque (trecho entre **).
  const triggerRows = (items: NonNullable<ResultsSection["triggers"]>) => {
    const leftW = 48,
      gap = 4,
      rightW = WIDTH - leftW - gap,
      size = 8.8,
      step = 4.5,
      pad = 5;
    ensure(30);
    text("GATILHO", LEFT, y + 3, 6.8, true, C.muted);
    text("MENSAGEM COM O GATILHO", LEFT + leftW + gap, y + 3, 6.8, true, C.muted);
    y += 6;
    for (const item of items) {
      type Word = { value: string; bold: boolean; space: boolean; w: number };
      const words: Word[] = [];
      let gapBefore = false;
      known(item.message)
        .split("**")
        .forEach((chunk, index) => {
          let first = true;
          for (const match of chunk.matchAll(/(\s*)(\S+)/g)) {
            words.push({
              value: match[2],
              bold: index % 2 === 1,
              space: match[1].length > 0 || (first ? gapBefore : true),
              w: richWidth(match[2], size, index % 2 === 1),
            });
            first = false;
          }
          // O espaço entre o trecho comum e o destaque fica colado em um dos dois.
          gapBefore = /\s$/.test(chunk);
        });
      font(size);
      const spaceW = pdf.getTextWidth(" ");
      const lines: Word[][] = [[]];
      let used = 0;
      for (const word of words) {
        const add = word.w + (word.space && lines[lines.length - 1].length ? spaceW : 0);
        if (lines[lines.length - 1].length && used + add > rightW - pad * 2) {
          lines.push([word]);
          used = word.w;
        } else {
          lines[lines.length - 1].push(word);
          used += add;
        }
      }
      const tagLines = wrap(item.stage.toUpperCase(), leftW - 10, 6.5, true).slice(0, 2);
      const phraseLines = wrap(item.phrase, leftW - 10, 11, true).slice(0, 2);
      const leftHeight = 9 + tagLines.length * 3 + phraseLines.length * 5 + 3;
      const height = Math.max(leftHeight, pad * 2 + lines.length * step - 1);
      ensure(height + 4);
      box(LEFT, y, leftW, height, C.soft);
      pdf.setFillColor(C.strong);
      pdf.rect(LEFT, y + 2.5, 1.4, height - 5, "F");
      tagLines.forEach((line, row) => text(line, LEFT + 6, y + 6.5 + row * 3, 6.5, true, C.strong));
      phraseLines.forEach((line, row) =>
        text(line, LEFT + 6, y + 8.5 + tagLines.length * 3 + row * 5, 11, true, C.deep),
      );
      const rx = LEFT + leftW + gap;
      box(rx, y, rightW, height, C.white, C.line);
      const top = y + (height - lines.length * step) / 2 + 3.3;
      lines.forEach((line, row) => {
        let x = rx + pad;
        line.forEach((word, index) => {
          if (index && word.space) x += spaceW;
          const rowY = top + row * step;
          richText(word.value, x, rowY, size, word.bold, word.bold ? C.strong : C.text);
          if (word.bold) {
            const start = index && word.space && line[index - 1].bold ? x - spaceW : x;
            pdf.setDrawColor(C.strong);
            pdf.setLineWidth(0.3);
            pdf.line(start, rowY + 0.9, x + word.w, rowY + 0.9);
          }
          x += word.w;
        });
      });
      y += height + 4;
    }
    y += 2;
  };

  const gallery = (items: NonNullable<ResultsSection["images"]>, columns = 2) => {
    const loaded = items.flatMap((item) => (images[item.url] ? [{ ...item, image: images[item.url] }] : []));
    const gap = columns > 2 ? 4 : 6;
    const width = (WIDTH - gap * (columns - 1)) / columns;
    for (let start = 0; start < loaded.length; start += columns) {
      const pair = loaded.slice(start, start + columns).map((item) => {
        // Cabe na coluna e não passa de 95 mm de altura, mantendo a proporção.
        const scale = Math.min(width / item.image.width, 95 / item.image.height);
        return {
          ...item,
          w: item.image.width * scale,
          h: item.image.height * scale,
          caption: item.caption ? wrap(item.caption, width, 7.5) : [],
        };
      });
      const height = Math.max(
        ...pair.map((item) => item.h + (item.caption.length ? item.caption.length * 3.8 + 3 : 0)),
      );
      ensure(height + 4);
      pair.forEach((item, index) => {
        const x = LEFT + index * (width + gap);
        pdf.addImage(
          item.image.data,
          item.image.data.startsWith("data:image/png") ? "PNG" : "JPEG",
          x,
          y,
          item.w,
          item.h,
          undefined,
          "FAST",
        );
        pdf.setDrawColor(C.line);
        pdf.setLineWidth(0.25);
        pdf.rect(x, y, item.w, item.h);
        item.caption.forEach((line, rowIndex) => text(line, x, y + item.h + 4.5 + rowIndex * 3.8, 7.5, false, C.muted));
      });
      y += height + 6;
    }
  };

  // Conversas de exemplo, duas por linha: fundo de WhatsApp, cliente à
  // esquerda em balão branco, loja à direita em balão verde.
  const chats = (items: NonNullable<ResultsSection["conversations"]>) => {
    const gap = 6;
    const width = (WIDTH - gap) / 2;
    const bubbleMax = width * 0.78;
    const pad = 2.6;
    const step = 3.9;
    const layout = (item: (typeof items)[number]) => {
      let height = 15;
      const messages = item.messages.map((message) => {
        // A fonte do PDF não tem emoji: na conversa ele simplesmente sai.
        const value = message.text
          .replace(EMOJI, "")
          .replace(/\s{2,}/g, " ")
          .trim();
        const note = message.from === "note";
        const lines = wrap(value, note ? width - 16 : bubbleMax - pad * 2, note ? 6.8 : 8);
        font(note ? 6.8 : 8);
        const inner = Math.max(...lines.map((line) => pdf.getTextWidth(line)));
        const bubble = {
          lines,
          note,
          from: message.from,
          w: inner + (note ? 6 : pad * 2),
          h: lines.length * (note ? 3.2 : step) + (note ? 2.4 : pad * 1.6),
          top: height,
        };
        height += bubble.h + 2.2;
        return bubble;
      });
      const caption = item.caption ? wrap(item.caption, width, 7.5) : [];
      return { item, messages, chatHeight: height + 1.8, caption };
    };
    for (let start = 0; start < items.length; start += 2) {
      const pair = items.slice(start, start + 2).map(layout);
      const chatHeight = Math.max(...pair.map((entry) => entry.chatHeight));
      const height =
        chatHeight + Math.max(...pair.map((entry) => (entry.caption.length ? entry.caption.length * 3.8 + 3 : 0)));
      ensure(height + 4);
      pair.forEach(({ item, messages, caption }, index) => {
        const x = LEFT + index * (width + gap);
        box(x, y, width, chatHeight, "#efeae2", C.line);
        const accent = item.tone === "bad" ? C.red : item.tone === "good" ? C.green : C.strong;
        const tag = item.title.toUpperCase();
        font(6.5, true);
        pdf.setFillColor(accent);
        pdf.roundedRect(x + 4, y + 4, pdf.getTextWidth(tag) + 5, 5, 1.5, 1.5, "F");
        text(tag, x + 6.5, y + 7.5, 6.5, true, C.white);
        for (const message of messages) {
          const top = y + message.top;
          if (message.note) {
            const left = x + (width - message.w) / 2;
            pdf.setFillColor("#fff3c4");
            pdf.roundedRect(left, top, message.w, message.h, 1.5, 1.5, "F");
            message.lines.forEach((line, row) => {
              font(6.8);
              text(line, x + width / 2 - pdf.getTextWidth(line) / 2, top + 3.4 + row * 3.2, 6.8, false, C.muted);
            });
            continue;
          }
          const store = message.from === "store";
          const left = store ? x + width - 4 - message.w : x + 4;
          pdf.setFillColor(store ? "#d9fdd3" : C.white);
          pdf.roundedRect(left, top, message.w, message.h, 1.8, 1.8, "F");
          message.lines.forEach((line, row) => text(line, left + pad, top + pad + 2.2 + row * step, 8));
        }
        caption.forEach((line, row) => text(line, x, y + chatHeight + 4.5 + row * 3.8, 7.5, false, C.muted));
      });
      y += height + 6;
    }
  };

  let skip = -1;
  // Dois painéis compactos dividem a página quando os textos cabem.
  // Conteúdo longo, tabelas e outros formatos seguem com a largura inteira.
  function compactPanel(section: ResultsSection) {
    if (
      landscape ||
      section.metrics?.length ||
      section.triggers?.length ||
      section.table ||
      section.conversations?.length ||
      section.alerts?.length ||
      section.images?.length ||
      section.callouts?.length ||
      section.bars?.title
    )
      return null;
    const bars = section.bars?.items;
    const flow = section.flows?.[0];
    const steps = flow?.steps;
    if (Boolean(bars) === Boolean(steps) || flow?.title || flow?.tag || (section.flows?.length ?? 0) > 1) return null;
    if (
      (bars ?? steps ?? []).length !== 3 ||
      wrap(section.title, 74, 12, true).length > 1 ||
      wrap(section.eyebrow || "", 74, 7, true).length > 1
    )
      return null;
    if (
      bars?.some(
        (b) =>
          !Number.isFinite(b.value) ||
          b.value < 0 ||
          wrap(b.label, 48, 8).length > 1 ||
          wrap(b.display || String(b.value), 23, 8, true).length > 1,
      )
    )
      return null;
    if (steps?.some((s) => wrap(s.label, 47, 8.5, true).length > 1 || wrap(s.detail || "", 20, 10, true).length > 1))
      return null;
    if ((section.highlights?.length ?? 0) > 1 || (section.summary && section.highlights?.length)) return null;
    const note = section.summary || section.highlights?.[0] || "";
    const lines = wrap(note, 74, 8.2);
    if (lines.length > 3) return null;
    return (x: number, top: number) => {
      box(x, top, 86, 66, C.bg);
      text(
        String(report.sections.indexOf(section) + 1).padStart(2, "0") + "   " + (section.eyebrow || "").toUpperCase(),
        x + 6,
        top + 7,
        7,
        true,
        C.strong,
      );
      text(section.title, x + 6, top + 14, 12, true);
      if (bars) {
        const max = Math.max(1, ...bars.map((b) => b.value));
        bars.forEach((b, i) => {
          const pos = top + 21 + i * 10.3;
          text(b.label, x + 6, pos, 8);
          text(b.display ?? b.value.toLocaleString("pt-BR"), x + 80, pos, 8.5, true, C.text, "right");
          pdf.setFillColor("#e6e4ec");
          pdf.roundedRect(x + 6, pos + 2, 74, 3.3, 1, 1, "F");
          const w = (b.value / max) * 74;
          if (w > 0) {
            pdf.setFillColor(b.highlight ? C.strong : "#ab8cf4");
            pdf.roundedRect(x + 6, pos + 2, w, 3.3, Math.min(w / 2, 1), 1, "F");
          }
        });
      }
      steps?.forEach((step, i) => {
        const pos = top + 17 + i * 10.6;
        const fill = [C.strong, "#dcd0ff", "#ebe4ff"][i];
        const ink = i ? C.deep : C.white;
        pdf.setFillColor(fill);
        pdf.lines(
          [
            [70, 0],
            [4, 4.5],
            [-4, 4.5],
            [-70, 0],
            [0, -9],
          ],
          x + 6,
          pos,
          [1, 1],
          "F",
          true,
        );
        text(step.label, x + 10, pos + 5.9, 8.5, true, ink);
        text(step.detail || "", x + 73, pos + 6, 10, true, ink, "right");
      });
      if (section.highlights?.length)
        text(
          section.highlightsTitle || "O que funcionou",
          x + 6,
          top + 52,
          fit(section.highlightsTitle || "O que funcionou", 74, 7.3),
          true,
          C.strong,
        );
      lines.forEach((line, i) => text(line, x + 6, top + 56 + i * 3.7, 8.2, false, C.text));
    };
  }
  for (const [index, section] of report.sections.entries()) {
    if (skip === index) continue;
    const first = compactPanel(section),
      next = report.sections[index + 1];
    const second = first && next && compactPanel(next);
    if (first && second) {
      ensure(66);
      first(LEFT, y);
      second(108, y);
      skip = index + 1;
      y += 72;
      continue;
    }
    const height = section.bars
      ? 32 + section.bars.items.length * 7.5
      : 24 + Math.ceil((section.metrics?.length ?? 0) / 3) * 24;
    const fitsBelow = section.keepWithPrevious && y + height <= BOTTOM;
    if (landscape && !fitsBelow && (index > 0 || y > PAGE_H * 0.55)) page();
    ensure(
      24 +
        (section.summary ? 8 : 0) +
        (section.metrics?.length
          ? 26
          : section.triggers?.length
            ? 40
            : section.callouts?.[0]?.editable
              ? 56
              : section.callouts?.length || section.alerts?.length
                ? 30
                : section.conversations?.length
                  ? 60
                  : section.flows?.length
                    ? 36
                    : 14),
    );
    const titleLines = wrap(section.title, WIDTH - 17, 14, true);
    box(LEFT, y, 11, 10, C.strong);
    text(String(index + 1).padStart(2, "0"), LEFT + 5.5, y + 6.3, 9, true, C.white, "center");
    if (section.eyebrow) text(section.eyebrow.toUpperCase(), LEFT + 15, y + 2, 7, true, C.strong);
    titleLines.forEach((line, i) => text(line, LEFT + 15, y + (section.eyebrow ? 9 : 7) + i * 6, 14, true));
    y += 15 + (titleLines.length - 1) * 6;
    if (section.summary?.trim()) paragraph(section.summary.trim(), 9, C.muted);
    if (section.metrics?.length) metricGrid(section.metrics);
    if (section.bars) barChart(section.bars);
    if (section.table) table(section.table);
    if (section.funnel) {
      ensure(116);
      const {total, buyers} = section.funnel;
      const center = LEFT + WIDTH / 2;
      const stage = (x:number, top:number, w:number, value:number, label:string, bg:string, ink=C.white) => {
        box(x-w/2,top,w,19,bg);
        text(value.toLocaleString("pt-BR"),x,top+8.5,16,true,ink,"center");
        text(label,x,top+15,9,false,ink,"center");
      };
      const taper = (x:number, top:number, w:number, end:number,h:number,color:string) => {
        pdf.setFillColor(color);
        pdf.lines([[w,0],[(end-w)/2,h],[-end,0]], x-w/2,top,[1,1],"F",true);
      };
      const w = WIDTH*0.426, a=center-WIDTH*0.23,b=center+WIDTH*0.23;
      taper(center,y+15,WIDTH,WIDTH*.84,15,"#e8dcfc");
      taper(a,y+39,w,w*.61,50,"#f5dce9");
      taper(b,y+39,w,w*.61,50,"#d2eee3");
      stage(center,y,WIDTH,total.reach,"Pessoas alcançadas",C.strong);
      stage(a,y+26,w,total.visits,"Visitas ao perfil","#fceef5","#a52769");
      stage(a,y+76,w*.65,total.followers,"Novos seguidores","#b22972");
      stage(b,y+26,w,total.conversations,"Conversas na Meta","#e9f7f0","#137d57");
      stage(b,y+51,w*.82,buyers.contacts,"Contatos no Tintim","#e9f7f0","#137d57");
      stage(b,y+76,w*.65,buyers.people,"Compradores","#137d57");
      if(total.followers && total.visits) text("1 seguidor a cada "+(total.visits/total.followers).toLocaleString("pt-BR",{maximumFractionDigits:1})+" visitas",a,y+103,9,true,C.text,"center");
      if(buyers.contacts) text(Math.round(buyers.people/buyers.contacts*100)+"% compraram após o clique",b,y+103,9,true,C.text,"center");
      y+=112;
    }
    if (section.flows?.length) flows(section.flows);
    if (section.triggers?.length) triggerRows(section.triggers);
    if (section.callouts?.length) cards(section.callouts, "callout");
    if (section.highlights?.length)
      bullets(section.highlights, (section.highlightsTitle || "O que funcionou").toUpperCase());
    if (section.alerts?.length) cards(section.alerts, "alert");
    if (section.conversations?.length) chats(section.conversations);
    if (section.images?.length) gallery(section.images, section.imageColumns ?? 2);
    y += 4;
  }

  if (report.nextSteps?.length) {
    const actionHeight =
      10 + report.nextSteps.reduce((sum, step) => sum + wrap(step, WIDTH - 14, 9.2).length * 4.7 + 4, 0);
    const notesHeight = report.notes?.length
      ? 6 + report.notes.reduce((sum, note) => sum + wrap(note, WIDTH, 7.5).length * 3.8, 0)
      : 0;
    ensure(Math.min(actionHeight + notesHeight, 52));
    text(report.nextStepsTitle?.trim() || "Próximos passos", LEFT, y + 4.5, 14, true);
    y += 9;
    for (const [i, step] of report.nextSteps.entries()) {
      const lines = wrap(step, WIDTH - 14, 9.2);
      ensure(9);
      pdf.setFillColor(C.strong);
      pdf.lines(
        [
          [6, 0],
          [2, 3],
          [-2, 3],
          [-6, 0],
          [0, -6],
        ],
        LEFT,
        y,
        [1, 1],
        "F",
        true,
      );
      text(String(i + 1), LEFT + 3.2, y + 4.2, 7.4, true, C.white, "center");
      for (const line of lines) {
        ensure(5);
        text(line, LEFT + 12, y + 4.1, 9.2);
        y += 4.7;
      }
      y += 4;
    }
    y += 2;
  }
  if (report.notes?.length) {
    ensure(10);
    text(report.labels?.notes?.trim() || "Sobre este relatório", LEFT, y + 3, 8, true, C.muted);
    y += 5;
    for (const note of report.notes) {
      for (const line of wrap(note, WIDTH, 7.5)) {
        ensure(4);
        text(line, LEFT, y + 3, 7.5, false, C.muted);
        y += 3.8;
      }
    }
  }
  const count = pdf.getNumberOfPages();
  const emitted = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  for (let i = 1; i <= count; i++) {
    pdf.setPage(i);
    rule(PAGE_H - 16);
    text("VIZANTU", LEFT, PAGE_H - 9, 7.5, true, C.strong);
    text("Emitido em " + emitted, 34, PAGE_H - 9, 7.5, false, C.muted);
    text(report.period, 169 + EXTRA, PAGE_H - 9, fit(report.period, 85, 7.5), true, C.muted, "right");
    text(
      String(i).padStart(2, "0") + " / " + String(count).padStart(2, "0"),
      RIGHT,
      PAGE_H - 9,
      8,
      true,
      C.strong,
      "right",
    );
  }
  const slug = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase();
  return { pdf, filename: `vizantu-resultados-${slug(clientName)}-${slug(report.period)}.pdf` };
}
