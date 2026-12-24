import type { jsPDF } from "jspdf";

// Marca vetorial do OS nos PDFs. A malha usa os mesmos quatro módulos de
// /os/mesh.svg, e cada coluna clareia um pouco da esquerda para a direita.
const TONES = ["#773deb", "#8050ee", "#9165f1", "#9972f3", "#a480f6"];

export function drawMesh(pdf: jsPDF, x: number, top: number, w: number, h: number, unit = 9) {
  pdf.saveGraphicsState();
  pdf.rect(x, top, w, h, null);
  pdf.clip();
  pdf.discardPath();
  pdf.setLineWidth(unit * 0.04);
  const columns = Math.ceil(w / (unit * 2));
  for (let col = 0; col < columns; col++) {
    pdf.setDrawColor(TONES[Math.min(TONES.length - 1, Math.floor((col * TONES.length) / columns))]);
    for (let row = -1; row < Math.ceil(h / (unit * 2)); row++) {
      const cx = x + col * unit * 2 + unit,
        cy = top + row * unit * 2 + unit;
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          pdf.lines(
            [
              [sx * unit, sy * unit * 0.5],
              [0, sy * unit * 0.5],
              [-sx * unit, -sy * unit * 0.5],
              [0, -sy * unit * 0.5],
            ],
            cx,
            cy - sy * unit,
            [1, 1],
            "S",
            true,
          );
    }
  }
  pdf.restoreGraphicsState();
}
