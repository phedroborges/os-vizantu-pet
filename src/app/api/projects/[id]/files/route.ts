import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser } from "@/lib/authz";
import { todayIso } from "@/lib/dates";
import { readConnection } from "@/lib/drive/connection";
import { GoogleError } from "@/lib/google/oauth";
import { monthFolder, openFolder, searchDrive } from "@/lib/drive/google";
import { getProjectDrive } from "@/lib/drive/store";
import { podeVer } from "@/lib/permissions";

// Os arquivos do cliente, lidos do drive compartilhado dele. Só leitura.
const notFound = () => NextResponse.json({ error: "Projeto não encontrado." }, { status: 404 });
const failure = (error: unknown, action: string) => (error instanceof GoogleError ? NextResponse.json({ error: error.message }, { status: error.status }) : apiFailure(error, action));
const reply = (body: unknown) => NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id)) return notFound();
  try {
    if (!(await readConnection())) return reply({ state: "sem-google" });
    const drive = await getProjectDrive(id);
    if (!drive) return reply({ state: "sem-drive" });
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
