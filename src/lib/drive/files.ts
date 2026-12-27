// O que a tela e o servidor sabem sobre os arquivos do cliente. Sem segredo aqui.

export type FileKind = "pasta" | "imagem" | "video" | "audio" | "pdf" | "editavel" | "google" | "outro";
export type DriveEntry = { id: string; name: string; kind: FileKind; size?: number; updatedAt?: string; thumb?: boolean; url: string; where?: string };
export type DrivePlace = { id: string; name: string };
export type DriveView =
  | { state: "sem-google" | "sem-drive" }
  | { state: "pasta"; drive: DrivePlace; path: DrivePlace[]; entries: DriveEntry[]; more?: boolean };

/** O que a aba Integrações das Configurações recebe. `linked` é projeto → drive. */
export type GoogleState = { ready: boolean; email?: string; connectedAt?: string; problem?: string; drives?: DrivePlace[]; linked?: Record<string, string> };

export const FOLDER = "application/vnd.google-apps.folder";
const EDITABLE = /\.(psd|psb|ai|eps|indd|idml|prproj|aep|aepx|drp|fig|sketch|xd|cdr|afdesign|afphoto|mogrt|proj|project)$/i;

export function kindOf(name: string, mimeType: string): FileKind {
  if (mimeType === FOLDER) return "pasta";
  if (EDITABLE.test(name)) return "editavel";
  if (mimeType.startsWith("image/")) return "imagem";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("audio/")) return "audio";
  if (mimeType === "application/pdf") return "pdf";
  if (mimeType.startsWith("application/vnd.google-apps.")) return "google";
  return "outro";
}

export const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "Março", "03 - março" e "MARÇO 2026" são o mês 2. */
export const monthIndex = (name: string) => MONTHS.findIndex((month) => new RegExp(`(^|[^a-z])${month}([^a-z]|$)`).test(plain(name)));
/** Contratos, propostas e autorizações: só para quem já vê contratos no sistema. */
export const isPrivateFolder = (name: string) => /^(\d+\s*[-._]?\s*)?documentos?$/.test(plain(name));
export const isWorkFolder = (name: string) => /^(\d+\s*[-._]?\s*)?(assets?|editave(l|is))$/.test(plain(name));

const ORDER = ["gestao de marca", "marca", "documentos", "banco de imagens"];
const rank = (name: string) => (ORDER.indexOf(plain(name)) + ORDER.length + 1) % (ORDER.length + 1);
const isYear = (name: string) => /^20\d\d$/.test(name.trim());
/** Pastas antes dos arquivos, as quatro do padrão da casa na ordem delas, meses na ordem do ano, ano mais novo primeiro e
 * "2.png" antes de "10.png". Os editáveis ficam no fim das pastas. */
export function sortEntries<T extends { name: string; kind: FileKind }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const folders = Number(b.kind === "pasta") - Number(a.kind === "pasta");
    if (folders) return folders;
    if (a.kind === "pasta") {
      const work = Number(isWorkFolder(a.name)) - Number(isWorkFolder(b.name));
      if (work) return work;
      if (rank(a.name) !== rank(b.name)) return rank(a.name) - rank(b.name);
      if (isYear(a.name) && isYear(b.name)) return b.name.localeCompare(a.name);
      const months = [monthIndex(a.name), monthIndex(b.name)];
      if (months[0] >= 0 && months[1] >= 0 && months[0] !== months[1]) return months[0] - months[1];
    }
    return a.name.localeCompare(b.name, "pt-BR", { numeric: true });
  });
}

export function sizeLabel(bytes?: number) {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB"];
  const step = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** step;
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: value < 10 && step > 1 ? 1 : 0 })} ${units[step]}`;
}

/** O drive, ou a conta de anúncios, que tem o nome do projeto já vem sugerido. */
export function suggestDrive<T extends DrivePlace>(project: string, drives: T[]) {
  const name = plain(project);
  return drives.find((drive) => plain(drive.name) === name) ?? drives.find((drive) => plain(drive.name).includes(name) || name.includes(plain(drive.name)));
}
