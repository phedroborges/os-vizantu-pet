import { NextRequest, NextResponse } from "next/server";
import { requireClientAccess } from "@/lib/client-access";
import { cleanReviewerName } from "@/lib/reviewers";
import { addClientReviewer } from "@/lib/storage";

export async function POST(request: NextRequest) {
  const projectId = await requireClientAccess();
  if (projectId instanceof NextResponse) return projectId;
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? cleanReviewerName(body.name) : "";
  if (!name) return NextResponse.json({ error: "Informe seu nome." }, { status: 400 });
  return NextResponse.json({ name: await addClientReviewer(projectId, name) });
}
