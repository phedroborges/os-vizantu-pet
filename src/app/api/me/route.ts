import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { updateMember } from "@/lib/storage";

/** Nome e foto de quem está logado. Cargo e acessos continuam com o dono. */
export async function PATCH(request: NextRequest) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const body = (await request.json().catch(() => null)) ?? {};
  const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim() : undefined;
  if (name !== undefined && (!name || name.length > 80)) return NextResponse.json({ error: "Escreva um nome de até 80 letras." }, { status: 400 });
  const avatarUrl = body.avatarUrl === null || (typeof body.avatarUrl === "string" && /^https:\/\//.test(body.avatarUrl)) ? (body.avatarUrl as string | null) : undefined;
  if (name === undefined && avatarUrl === undefined) return NextResponse.json({ error: "Nada para salvar." }, { status: 400 });
  try {
    return NextResponse.json({ member: await updateMember(auth.id, { name, avatarUrl }) });
  } catch (error) {
    return apiFailure(error, "salvar o seu perfil");
  }
}
