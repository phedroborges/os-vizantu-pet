import { NextResponse, type NextRequest } from "next/server";
import { readOpenMeeting } from "@/lib/crm/meeting";
import { bodyOf, crmRoute } from "@/lib/crm/route";
import { agendaOf, createMeeting, shareWithTeam } from "@/lib/google/events";

// Os eventos do Google na Agenda do CRM. Cada um vê os seus e os da equipe.
export const dynamic = "force-dynamic";

export const GET = (request: NextRequest) => crmRoute("abrir os eventos do Google", async (user) => {
  const month = request.nextUrl.searchParams.get("mes") ?? "";
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Confira o mês." }, { status: 400 });
  return agendaOf(user.id, month);
});
export const POST = (request: NextRequest) => crmRoute("salvar no Google Agenda", async (user) => {
  const body = await bodyOf(request);
  if ((body.action === "equipe" || body.team === true) && user.role !== "dono") return NextResponse.json({ error: "Só o dono marca um evento para a equipe toda." }, { status: 403 });
  if (body.action === "equipe") { await shareWithTeam(user.id, body.eventId, body.on === true); return { ok: true }; }
  if (body.action === "criar") return { ok: true, meet: (await createMeeting(user.id, readOpenMeeting(body))).meet };
  return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
});
