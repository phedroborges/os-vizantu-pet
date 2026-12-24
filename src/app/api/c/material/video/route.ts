import { NextRequest, NextResponse } from "next/server";
import { requireClientAccess } from "@/lib/client-access";
import { streamDriveVideo } from "@/lib/drive-media";
import { clientMaterialLink } from "@/lib/storage";

// Um vídeo da pasta da demanda, para tocar no player do portal.
export async function GET(request: NextRequest) {
  const projectId = await requireClientAccess();
  if (projectId instanceof NextResponse) return projectId;
  const query = request.nextUrl.searchParams;
  const link = await clientMaterialLink(projectId, query.get("taskId") || "");
  if (!link) return new Response(null, { status: 404 });
  return streamDriveVideo(link, query.get("id") || "", request);
}
