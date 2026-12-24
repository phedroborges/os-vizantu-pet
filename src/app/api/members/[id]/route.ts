import { NextRequest, NextResponse } from "next/server";
import { isResponse, requireUser } from "@/lib/authz";
import { updateMember } from "@/lib/storage";
import { USER_ROLES } from "@/lib/types";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  const body = await request.json();
  if (body.role !== undefined && !USER_ROLES.some((role) => role.value === body.role)) return NextResponse.json({ error: "Cargo inválido." }, { status: 400 });
  // Ninguém se tranca para fora: sem dono, não sobra quem devolva o acesso.
  if (id === auth.id && (body.active === false || (body.role !== undefined && body.role !== "dono"))) {
    return NextResponse.json({ error: "Você não pode tirar o próprio acesso de dono." }, { status: 400 });
  }
  const member = await updateMember(id, {
    name: body.name,
    active: body.active,
    role: body.role,
    aiEnabled: body.aiEnabled,
    avatarUrl: body.avatarUrl,
  });
  if (!member) return NextResponse.json({ error: "Membro não encontrado." }, { status: 404 });
  return NextResponse.json({ member });
}
