import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { clientBlock, setClientBlock } from "@/lib/client-access";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };

// Pausar o acesso do cliente é decisão do dono: quem sabe do combinado é ele.
export async function GET(_request: NextRequest, { params }: Params) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    return NextResponse.json(await clientBlock((await params).id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiFailure(error, "abrir o acesso do cliente");
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  const body = await request.json().catch(() => null);
  if (typeof body?.blocked !== "boolean") return NextResponse.json({ error: "Situação do acesso inválida." }, { status: 400 });
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (body.blocked && !reason) return NextResponse.json({ error: "Escreva o motivo da pausa." }, { status: 400 });
  try {
    await setClientBlock((await params).id, body.blocked, reason, auth.id);
    return NextResponse.json({ blocked: body.blocked, reason: body.blocked ? reason : "" });
  } catch (error) {
    return apiFailure(error, "mudar o acesso do cliente");
  }
}
