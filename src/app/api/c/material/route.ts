import { NextRequest, NextResponse } from "next/server";
import { requireClientAccess } from "@/lib/client-access";
import { listDriveMedia } from "@/lib/drive-media";
import { clientMaterialLink } from "@/lib/storage";

// Os arquivos da pasta do Drive de um conteúdo, para aparecerem no portal.
export async function GET(request: NextRequest) {
  const projectId = await requireClientAccess();
  if (projectId instanceof NextResponse) return projectId;
  const link = await clientMaterialLink(projectId, request.nextUrl.searchParams.get("taskId") || "");
  if (!link) return NextResponse.json({ error: "Material não encontrado." }, { status: 404 });
  return NextResponse.json({ files: await listDriveMedia(link) }, { headers: { "Cache-Control": "private, max-age=60" } });
}
