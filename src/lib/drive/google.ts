import { createSign } from "node:crypto";
import { FOLDER, isPrivateFolder, kindOf, monthIndex, plain, sortEntries, type DriveEntry, type DrivePlace } from "./files";

// A leitura dos drives compartilhados, por um usuário de serviço do Google.
//
// Ele entra como Leitor em cada drive, então nada precisa virar "qualquer
// pessoa com o link", e o sistema não consegue apagar nem mudar arquivo.
// GOOGLE_SERVICE_ACCOUNT é o arquivo JSON da chave, inteiro (ou em base64).

const API = "https://www.googleapis.com/drive/v3";
const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const FIELDS = "id,name,mimeType,size,modifiedTime,hasThumbnail,webViewLink,parents,driveId,trashed";
const ID = /^[\w-]{8,}$/;

export type DriveFile = {
  id: string; name: string; mimeType: string; size?: string; modifiedTime?: string; hasThumbnail?: boolean; thumbnailLink?: string;
  webViewLink?: string; parents?: string[]; driveId?: string; trashed?: boolean;
};
export class DriveError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function account(): { client_email: string; private_key: string } | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    const value = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    return typeof value.client_email === "string" && typeof value.private_key === "string" ? { client_email: value.client_email, private_key: value.private_key.replace(/\\n/g, "\n") } : null;
  } catch {
    return null;
  }
}
export const driveConfigured = () => account() !== null;

let token: { value: string; until: number } | null = null;
async function accessToken() {
  if (token && token.until > Date.now()) return token.value;
  const who = account();
  if (!who) throw new DriveError("O Google Drive ainda não está ligado ao sistema.", 409);
  const now = Math.floor(Date.now() / 1000);
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claim = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: who.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${claim}.${createSign("RSA-SHA256").update(claim).sign(who.private_key, "base64url")}` }),
  });
  if (!response.ok) throw new DriveError("O Google não aceitou a chave do Drive. Confira a variável GOOGLE_SERVICE_ACCOUNT.", 502);
  const { access_token, expires_in } = await response.json() as { access_token: string; expires_in: number };
  token = { value: access_token, until: Date.now() + (expires_in - 120) * 1000 };
  return access_token;
}

async function call(path: string, query: Record<string, string>, init: RequestInit = {}) {
  const url = `${API}/${path}?${new URLSearchParams(query)}`;
  const response = await fetch(url, { cache: "no-store", ...init, headers: { ...init.headers, Authorization: `Bearer ${await accessToken()}` } });
  if (response.ok) return response;
  await response.body?.cancel();
  if (response.status === 404 || response.status === 403) throw new DriveError("Este item não existe mais no Drive, ou o sistema perdeu o acesso a ele.", 404);
  if (response.status === 429) throw new DriveError("O Google pediu uma pausa. Tente de novo em um minuto.", 503);
  throw new DriveError("O Google Drive não respondeu. Tente de novo em alguns segundos.", 502);
}
const json = async <T>(path: string, query: Record<string, string>) => (await call(path, query, { signal: AbortSignal.timeout(12_000) })).json() as Promise<T>;

export async function listDrives(): Promise<DrivePlace[]> {
  const { drives = [] } = await json<{ drives?: DrivePlace[] }>("drives", { pageSize: "100", fields: "drives(id,name)" });
  return drives.map(({ id, name }) => ({ id, name: name.trim() })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** O caminho da raiz do drive até a pasta. Pasta de outro drive não abre. */
const folders = new Map<string, { until: number; file: DriveFile }>();
async function getFile(id: string, driveId: string): Promise<DriveFile> {
  if (!ID.test(id)) throw new DriveError("Item não encontrado.", 404);
  const known = folders.get(id);
  const file = known && known.until > Date.now() ? known.file : await json<DriveFile>(`files/${id}`, { fields: `${FIELDS},thumbnailLink`, supportsAllDrives: "true" });
  if (file.driveId !== driveId || file.trashed) throw new DriveError("Item não encontrado.", 404);
  if (file.mimeType === FOLDER) {
    if (folders.size > 2000) folders.clear();
    folders.set(id, { until: Date.now() + 60_000, file });
  }
  return file;
}
async function pathTo(file: DriveFile, driveId: string): Promise<DrivePlace[]> {
  const path: DrivePlace[] = [];
  let parent = file.parents?.[0];
  while (parent && parent !== driveId && path.length < 20) {
    const folder = await getFile(parent, driveId);
    path.unshift({ id: folder.id, name: folder.name });
    parent = folder.parents?.[0];
  }
  // Sem chegar à raiz não dá para saber se está dentro de Documentos.
  if (parent !== driveId) throw new DriveError("Item não encontrado.", 404);
  return path;
}
/** `documents` é de quem já vê contratos. Os outros não abrem a pasta Documentos. */
const allowed = (path: DrivePlace[], documents: boolean) => documents || !path[0] || !isPrivateFolder(path[0].name);

export async function openFile(driveId: string, id: string, documents: boolean) {
  const file = await getFile(id, driveId);
  const path = await pathTo(file, driveId);
  if (!allowed([...path, { id: file.id, name: file.name }], documents)) throw new DriveError("Item não encontrado.", 404);
  return { file, path };
}

function toEntry(file: DriveFile): DriveEntry {
  return {
    id: file.id, name: file.name, kind: kindOf(file.name, file.mimeType),
    size: Number(file.size) || undefined, updatedAt: file.modifiedTime, thumb: Boolean(file.hasThumbnail) || undefined,
    url: file.webViewLink ?? `https://drive.google.com/open?id=${file.id}`,
  };
}

const PAGE = 1000;
async function query(driveId: string, q: string, pageSize = PAGE, orderBy?: string) {
  return json<{ files?: DriveFile[]; nextPageToken?: string }>("files", {
    q: `${q} and trashed = false`, corpora: "drive", driveId, includeItemsFromAllDrives: "true", supportsAllDrives: "true",
    pageSize: String(pageSize), fields: `nextPageToken,files(${FIELDS})`, ...(orderBy ? { orderBy } : {}),
  });
}

export async function openFolder(driveId: string, folderId: string | null, documents: boolean) {
  const path: DrivePlace[] = [];
  if (folderId && folderId !== driveId) {
    const { file, path: above } = await openFile(driveId, folderId, documents);
    if (file.mimeType !== FOLDER) throw new DriveError("Item não encontrado.", 404);
    path.push(...above, { id: file.id, name: file.name });
  }
  const { files = [], nextPageToken } = await query(driveId, `'${path.at(-1)?.id ?? driveId}' in parents`);
  const seen = path.length || documents ? files : files.filter((file) => !isPrivateFolder(file.name));
  return { path, entries: sortEntries(seen.map(toEntry)), more: Boolean(nextPageToken) || undefined };
}

export async function searchDrive(driveId: string, text: string, documents: boolean): Promise<DriveEntry[]> {
  const term = text.trim().slice(0, 80).replace(/[\\']/g, "\\$&");
  const { files = [] } = await query(driveId, `name contains '${term}'`, 40, "modifiedTime desc");
  const found = await Promise.all(files.map(async (file) => {
    const path = await pathTo(file, driveId).catch(() => null);
    return path && allowed([...path, { id: file.id, name: file.name }], documents) ? { ...toEntry(file), where: path.map((step) => step.name).join(" › ") } : null;
  }));
  return found.filter((entry) => entry !== null);
}

/** Gestão de Marca › ano › mês de hoje. Para na pasta mais funda que existir. */
export async function monthFolder(driveId: string, today: string, documents: boolean) {
  const [year, month] = today.split("-");
  const steps = [(name: string) => plain(name) === "gestao de marca", (name: string) => name.trim() === year, (name: string) => monthIndex(name) === Number(month) - 1];
  let view = await openFolder(driveId, null, documents);
  for (const step of steps) {
    const next = view.entries.find((entry) => entry.kind === "pasta" && step(entry.name));
    if (!next) break;
    view = await openFolder(driveId, next.id, documents);
  }
  return view;
}

/** O arquivo inteiro ou o pedaço que o player pediu. */
export async function streamFile(file: DriveFile, request: Request, download: boolean): Promise<Response> {
  if (file.mimeType.startsWith("application/vnd.google-apps.")) throw new DriveError("Este arquivo só abre no Google Drive.", 409);
  const range = request.headers.get("range");
  const upstream = await call(`files/${file.id}`, { alt: "media", supportsAllDrives: "true" }, { signal: request.signal, headers: range ? { Range: range } : {} });
  // Só o que o navegador mostra sem executar nada abre na tela; o resto baixa.
  const shown = !download && /^(image\/(png|jpeg|gif|webp|avif)|video\/|audio\/|application\/pdf$)/.test(file.mimeType);
  const headers = new Headers({
    "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff",
    "Content-Type": shown ? file.mimeType : "application/octet-stream",
    "Content-Disposition": `${shown ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  });
  for (const name of ["content-length", "content-range"]) { const value = upstream.headers.get(name); if (value) headers.set(name, value); }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export async function streamThumb(file: DriveFile): Promise<Response> {
  const link = file.thumbnailLink;
  if (!link || !new URL(link).hostname.endsWith(".googleusercontent.com")) return new Response(null, { status: 404 });
  const upstream = await fetch(link.replace(/=s\d+$/, "=s480"), { headers: { Authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(12_000) });
  if (!upstream.ok) return new Response(null, { status: 404 });
  return new Response(upstream.body, { headers: { "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
