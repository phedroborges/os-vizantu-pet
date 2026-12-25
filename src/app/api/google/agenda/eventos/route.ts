import { NextResponse, type NextRequest } from "next/server";
import { readEdit, readOpenMeeting } from "@/lib/crm/meeting";
import { bodyOf, crmRoute } from "@/lib/crm/route";
import { agendaOf, cancelMeeting, changeEvent, createMeeting, shareWithTeam } from "@/lib/google/events";

// Os eventos do Google na Agenda do CRM. Cada um vê os seus e os da equipe.
export const dynamic = "force-dynamic";

export const GET = (request: NextRequest) => crmRoute("abrir os eventos do Google", async (user) => {
  const month = request.nextUrl.searchParams.get("mes") ?? "";
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Confira o mês." }, { status: 400 });
  return agendaOf(user.id, month);
});
export const POST = (request: NextRequest) => crmRoute("salvar no Google Agenda", async (user) => {
  const body = await bodyOf(request);
  if ((body.team === true || (body.action === "mudar" && body.team !== undefined)) && user.role !== "dono") return NextResponse.json({ error: "Só o dono marca um evento para a equipe toda." }, { status: 403 });
  if (body.action === "mudar") {
    if (!await changeEvent(user.id, body.eventId, readEdit(body))) return NextResponse.json({ error: "Este evento não existe mais no Google." }, { status: 404 });
    // No que se repete, quem vê vale para todas as vezes.
    if (typeof body.team === "boolean") await shareWithTeam(user.id, body.series ?? body.eventId, body.team);
    return { ok: true };
  }
  if (body.action === "apagar") { await cancelMeeting(user.id, body.eventId); return { ok: true }; }
  if (body.action === "criar") return { ok: true, meet: (await createMeeting(user.id, readOpenMeeting(body))).meet };
  return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
});
