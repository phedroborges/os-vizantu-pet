import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser } from "@/lib/authz";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import { SERVICE_CLIENTS } from "@/lib/service/clients";
import { checkHours } from "@/lib/service/hours";
import { saveHours } from "@/lib/service/tintim";

// Horário de atendimento do cliente: o tempo de resposta só conta dentro dele.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id) || !Object.hasOwn(SERVICE_CLIENTS, id)) return NextResponse.json({ error: "Projeto não encontrado." }, { status: 404 });
  const hours = checkHours((await request.json().catch(() => null))?.hours);
  if (!hours) return NextResponse.json({ error: "Confira os horários: a loja precisa abrir antes de fechar, e em pelo menos um dia." }, { status: 400 });
  try {
    await saveHours(id, hours);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiFailure(error, "salvar o horário de atendimento");
  }
}
