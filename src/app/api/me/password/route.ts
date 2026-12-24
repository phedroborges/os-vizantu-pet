import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { confirmLogin } from "@/lib/confirm-login";
import { getSupabase } from "@/lib/supabase-client";

/** Trocar a senha exige a atual: tela aberta e sem ninguém não basta. */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const { current, next } = (await request.json().catch(() => null)) ?? {};
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
  if (typeof current !== "string" || !current) return fail("Digite a senha atual.");
  if (typeof next !== "string" || next.length < 8) return fail("A senha nova precisa ter pelo menos 8 caracteres.");
  if (next === current) return fail("A senha nova precisa ser diferente da atual.");
  try {
    const result = await confirmLogin(auth, current);
    if (result === "limited") return fail("Muitas tentativas. Espere um minuto e tente de novo.", 429);
    if (result === "invalid") return fail("A senha atual não confere.");
    if (result !== "confirmed") return fail("Não foi possível conferir a senha agora. Tente de novo.", 503);
    const { error } = await getSupabase().auth.admin.updateUserById(auth.id, { password: next });
    if (error) return fail("A senha nova não foi aceita. Tente uma mais longa.");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiFailure(error, "trocar a senha");
  }
}
