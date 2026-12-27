import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser } from "@/lib/authz";
import { SERVICE_CLIENTS } from "@/lib/service/clients";
import { checkReading } from "@/lib/service/reading";
import { saveReading } from "@/lib/service/tintim";

// A leitura das conversas de um mês, pronta. Só o dono envia, e a nova troca a anterior.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id) || !Object.hasOwn(SERVICE_CLIENTS, id)) return NextResponse.json({ error: "Projeto não encontrado." }, { status: 404 });
  const file = checkReading(await request.json().catch(() => null), id);
  if (!file) return NextResponse.json({ error: "Este arquivo não é a leitura das conversas deste cliente." }, { status: 400 });
  try {
    await saveReading(file);
    return NextResponse.json({ month: file.month });
  } catch (error) {
    return apiFailure(error, "guardar a leitura das conversas");
  }
}
