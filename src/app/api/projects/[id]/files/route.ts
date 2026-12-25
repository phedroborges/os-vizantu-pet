import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser } from "@/lib/authz";
import { todayIso } from "@/lib/dates";
import { DriveError, driveConfigured, listDrives, monthFolder, openFolder, searchDrive } from "@/lib/drive/google";
import { getProjectDrive, setProjectDrive } from "@/lib/drive/store";
import { ROLES_QUE_PLANEJAM, podePlanejar, podeVer } from "@/lib/permissions";

// Os arquivos do cliente, lidos do drive compartilhado dele. Só leitura.
const notFound = () => NextResponse.json({ error: "Projeto não encontrado." }, { status: 404 });
const failure = (error: unknown, action: string) => (error instanceof DriveError ? NextResponse.json({ error: error.message }, { status: error.status }) : apiFailure(error, action));
const reply = (body: unknown) => NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id)) return notFound();
  try {
    if (!driveConfigured()) return reply({ state: "sem-chave" });
    const drive = await getProjectDrive(id);
    if (!drive) return reply({ state: "sem-drive", drives: podePlanejar(auth.role) ? await listDrives() : [] });
    const query = request.nextUrl.searchParams;
    const documents = podeVer(auth.role, "contratos");
    const search = query.get("busca")?.trim();
    if (search) return reply({ state: "pasta", drive, path: [], entries: await searchDrive(drive.id, search, documents) });
    const view = query.has("mes") ? await monthFolder(drive.id, todayIso(), documents) : await openFolder(drive.id, query.get("pasta"), documents);
    return reply({ state: "pasta", drive, ...view });
  } catch (error) {
    return failure(error, "abrir os arquivos do cliente");
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id)) return notFound();
  try {
    const { driveId } = await request.json();
    // O nome vem do Google, e só entra um drive em que o sistema foi convidado.
    const drive = driveId ? (await listDrives()).find((item) => item.id === driveId) : null;
    if (drive === undefined) return NextResponse.json({ error: "Este drive não está na lista. Atualize a página e escolha de novo." }, { status: 400 });
    await setProjectDrive(id, drive);
    return reply({ ok: true });
  } catch (error) {
    return failure(error, "ligar o drive ao projeto");
  }
}
