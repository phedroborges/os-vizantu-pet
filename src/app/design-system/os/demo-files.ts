// Um drive de mentira, no mesmo padrão de pastas da Vizantu, para ver a seção
// Arquivos sem ligar o Google. Nada aqui é arquivo de cliente.
import type { MetaState } from "@/lib/meta/types";
import type { AgendaState } from "@/components/google-agenda";
import { todayIso } from "@/lib/dates";
import { FOLDER, kindOf, monthIndex, plain, sortEntries, type DriveEntry, type DriveView, type GoogleState } from "@/lib/drive/files";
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

const DRIVES = ["Casa Caramelo", "Spa dos Peludos", "Clínica Pata Azul", "Banco geral"].map((name, index) => ({ id: `drive-${index}`, name }));
const demoGoogle = () => readDemo<{ on: boolean; linked: Record<string, string> }>("demo-google", { on: false, linked: {} });
/** Conectar, escolher os drives e desconectar, sem falar com o Google. */
export function googleRequest(method: string, body: { links?: Record<string, string> }) {
  const current = demoGoogle();
  if (method === "GET") return Response.json({ ready: true, ...(current.on ? { email: "voce@exemplo.test", connectedAt: new Date().toISOString(), drives: DRIVES, linked: current.linked } : {}) } satisfies GoogleState);
  writeDemo("demo-google", method === "PUT" ? { ...current, linked: Object.fromEntries(Object.entries({ ...current.linked, ...body.links }).filter(([, drive]) => drive)) } : { ...current, on: method === "POST" });
  return Response.json({ ok: true });
}
const ACCOUNTS = ["Anúncios | Casa Caramelo", "Anúncios | Spa dos Peludos", "Anúncios | Clínica Pata Azul", "Conta antiga"].map((name, index) => ({ id: String(index + 1), name }));
/** Conectar a Meta, escolher as contas e desconectar, sem falar com a Meta. */
export function metaRequest(method: string, body: { links?: Record<string, string> }) {
  const current = readDemo<{ on: boolean; linked: Record<string, string> }>("demo-meta", { on: false, linked: {} });
  if (method === "GET") return Response.json({ ready: true, ...(current.on ? { name: "Você", connectedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60 * 86_400_000).toISOString(), accounts: ACCOUNTS, linked: current.linked } : {}) } satisfies MetaState);
  writeDemo("demo-meta", method === "PUT" ? { ...current, linked: Object.fromEntries(Object.entries({ ...current.linked, ...body.links }).filter(([, account]) => account)) } : { ...current, on: method === "POST" });
  return Response.json({ ok: true });
}
/** A agenda do CRM no Google, sem falar com o Google. */
export function agendaRequest(method: string) {
  const on = readDemo<boolean>("demo-google-agenda", false);
  const now = new Date().toISOString();
  if (method === "GET") return Response.json({ ready: true, ...(on ? { email: "voce@exemplo.test", connectedAt: now, syncedAt: now, count: 7, meetings: true } : {}) } satisfies AgendaState);
  writeDemo("demo-google-agenda", method === "POST");
  return Response.json({ ok: true });
}
export const filesRequest: SendRequest = async (url) => {
  build();
  await new Promise((resolve) => window.setTimeout(resolve, 220));
  const [address, search] = url.split("?");
  const { on, linked: links } = demoGoogle();
  const linked = links[address.split("/")[3]];
  if (!on || !linked) return Response.json({ state: on ? "sem-drive" : "sem-google" } satisfies DriveView);
  const query = new URLSearchParams(search);
  const drive = DRIVES.find((item) => item.id === linked) ?? DRIVES[0];
  const text = plain(query.get("busca") ?? "");
  if (text) return Response.json({ state: "pasta", drive, path: [], entries: nodes.filter((node) => plain(node.name).includes(text)).reverse().slice(0, 40).map((node) => entry(node, pathOf(node.parent).map((step) => step.name).join(" › "))) } satisfies DriveView);
  let id = query.get("pasta") ?? "";
  if (query.has("mes")) {
    const [year, month] = todayIso().split("-");
    for (const step of [(name: string) => plain(name) === "gestao de marca", (name: string) => name === year, (name: string) => monthIndex(name) === Number(month) - 1]) id = nodes.find((node) => node.parent === id && step(node.name))?.id ?? id;
  }
  return Response.json({ state: "pasta", drive, path: pathOf(id).map(({ id, name }) => ({ id, name })), entries: inside(id) } satisfies DriveView);
};
