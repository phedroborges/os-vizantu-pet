import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser } from "@/lib/authz";
import { DriveError } from "@/lib/drive/connection";
import { openFile, streamFile, streamThumb } from "@/lib/drive/google";
import { getProjectDrive } from "@/lib/drive/store";
import { podeVer } from "@/lib/permissions";

// Um arquivo do drive do cliente: a miniatura, o arquivo na tela ou o download.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const { id, fileId } = await params;
  const drive = podeAbrirProjeto(auth, id) ? await getProjectDrive(id).catch(() => null) : null;
  if (!drive) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  try {
    const { file } = await openFile(drive.id, fileId, podeVer(auth.role, "contratos"));
    const query = request.nextUrl.searchParams;
    return query.has("miniatura") ? await streamThumb(file) : await streamFile(file, request, query.has("baixar"));
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    return error instanceof DriveError ? NextResponse.json({ error: error.message }, { status: error.status }) : apiFailure(error, "abrir o arquivo");
  }
}
