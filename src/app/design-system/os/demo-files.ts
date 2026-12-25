// Um drive de mentira, no mesmo padrão de pastas da Vizantu, para ver a seção
// Arquivos sem ligar o Google. Nada aqui é arquivo de cliente.
import { todayIso } from "@/lib/dates";
import { FOLDER, kindOf, monthIndex, plain, sortEntries, type DriveEntry, type DriveView } from "@/lib/drive/files";
import type { SendRequest } from "@/lib/send-request";
import { readDemo, writeDemo } from "./demo-store";

type Node = { id: string; name: string; parent: string; mime: string; size?: number };
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const nodes: Node[] = [];
const add = (parent: string, name: string, mime = FOLDER, size?: number) => { const id = `demo-${nodes.length}`; nodes.push({ id, name, parent, mime, size }); return id; };
const MB = 1024 ** 2;
function build() {
  if (nodes.length) return;
  const [year, month] = todayIso().split("-").map(Number);
  const brand = add("", "Gestão de Marca");
  for (const past of [year - 1, year]) {
    const folder = add(brand, String(past));
    MONTHS.slice(0, past === year ? month : 12).forEach((name, index) => {
      const here = add(folder, name);
      if (past !== year) return;
      ["Banho e tosa sem estresse", "Bastidores da creche", "Check-up do seu pet"].forEach((title, turn) => {
        const piece = add(here, `E${index * 3 + turn + 1} · ${title}`);
        const assets = add(piece, "Assets");
        add(assets, "carrossel.psd", "image/vnd.adobe.photoshop", 184 * MB);
        add(assets, "capa.ai", "application/postscript", 12 * MB);
        add(assets, "edição.prproj", "application/octet-stream", 3 * MB);
        if (turn === 1) add(piece, "Vídeo final.mp4", "video/mp4", 86 * MB);
        for (let tela = 1; tela <= (turn === 1 ? 1 : 5); tela++) add(piece, turn === 1 ? "Capa.png" : `Carrossel ${tela}.png`, "image/png", 1.4 * MB);
        add(piece, "Legenda", "application/vnd.google-apps.document");
      });
    });
  }
  const identity = add("", "Marca");
  const logo = add(identity, "Logo");
  add(logo, "logo-colorida.png", "image/png", 0.3 * MB);
  add(logo, "logo-branca.png", "image/png", 0.3 * MB);
  add(logo, "logo.ai", "application/postscript", 2 * MB);
  for (const name of ["Padrões", "Ícones", "Apresentação", "Outros"]) add(identity, name);
  add(add(identity, "Manual de marca"), "Manual de marca.pdf", "application/pdf", 24 * MB);
  const papers = add("", "Documentos");
  for (const name of ["Termos", "Proposta", "Autorizações", "Outros"]) add(papers, name);
  const photos = add(add("", "Banco de imagens"), `Imagens loja set ${year}`);
  for (let photo = 1; photo <= 8; photo++) add(photos, `Loja ${photo}.jpg`, "image/jpeg", 4.2 * MB);
}
const pathOf = (id: string): Node[] => { const node = nodes.find((item) => item.id === id); return node ? [...pathOf(node.parent), node] : []; };
const entry = ({ id, name, mime, size }: Node, where?: string): DriveEntry => ({ id, name, kind: kindOf(name, mime), size, updatedAt: new Date().toISOString(), thumb: /^(image\/(png|jpeg)|video)/.test(mime) || undefined, url: "https://drive.google.com/", where });
const inside = (parent: string) => sortEntries(nodes.filter((node) => node.parent === parent).map((node) => entry(node)));

const COLORS = ["#7033df,#e07bd0", "#1b7f79,#8fd694", "#c2502b,#f3b562", "#305ba8,#8ec5e8", "#b1466b,#f2a7a0"];
export function demoFileUrl(id: string) {
  const index = nodes.findIndex((node) => node.id === id);
  const [from, to] = COLORS[Math.max(0, index) % COLORS.length].split(",");
  return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350" width="1080" height="1350"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#g)"/><text x="80" y="1210" font-family="sans-serif" font-size="82" font-weight="700" fill="#fff">${(nodes[index]?.name ?? "").replace(/\.\w+$/, "")}</text><text x="80" y="1280" font-family="sans-serif" font-size="40" fill="#fff">Arte de exemplo</text></svg>`);
}

export const filesRequest: SendRequest = async (url, init) => {
  build();
  await new Promise((resolve) => window.setTimeout(resolve, 220));
  const [address, search] = url.split("?");
  const key = "demo-drive-" + address.split("/")[3];
  if (init?.method === "PUT") { writeDemo(key, JSON.parse(String(init.body)).driveId); return Response.json({ ok: true }); }
  const names = ["Casa Caramelo", "Spa dos Peludos", "Clínica Pata Azul", "Banco geral"].map((name, index) => ({ id: `drive-${index}`, name }));
  const linked = readDemo<string | null>(key, address.includes("/pet-0/") ? "drive-0" : null);
  if (!linked) return Response.json({ state: "sem-drive", drives: names } satisfies DriveView);
  const query = new URLSearchParams(search);
  const drive = names.find((item) => item.id === linked) ?? names[0];
  const text = plain(query.get("busca") ?? "");
  if (text) return Response.json({ state: "pasta", drive, path: [], entries: nodes.filter((node) => plain(node.name).includes(text)).reverse().slice(0, 40).map((node) => entry(node, pathOf(node.parent).map((step) => step.name).join(" › "))) } satisfies DriveView);
  let id = query.get("pasta") ?? "";
  if (query.has("mes")) {
    const [year, month] = todayIso().split("-");
    for (const step of [(name: string) => plain(name) === "gestao de marca", (name: string) => name === year, (name: string) => monthIndex(name) === Number(month) - 1]) id = nodes.find((node) => node.parent === id && step(node.name))?.id ?? id;
  }
  return Response.json({ state: "pasta", drive, path: pathOf(id).map(({ id, name }) => ({ id, name })), entries: inside(id) } satisfies DriveView);
};
