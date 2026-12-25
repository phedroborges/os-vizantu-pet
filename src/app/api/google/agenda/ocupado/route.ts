import { NextResponse, type NextRequest } from "next/server";
import { crmRoute } from "@/lib/crm/route";
import { validDate } from "@/lib/finance/calculations";
import { busyTimes } from "@/lib/google/events";

// As horas ocupadas de quem vai atender. O dono vê as de todos; os outros, só as suas.
export const dynamic = "force-dynamic";
const isId = (id: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

export const GET = (request: NextRequest) => crmRoute("ver as horas ocupadas", async (user) => {
  const day = request.nextUrl.searchParams.get("dia") ?? "", person = request.nextUrl.searchParams.get("pessoa") ?? "";
  if (!validDate(day) || !isId(person)) return NextResponse.json({ error: "Confira o dia e a pessoa." }, { status: 400 });
  if (person !== user.id && user.role !== "dono") return NextResponse.json({ error: "Você só pode ver a sua agenda." }, { status: 403 });
  return busyTimes(person, day, request.nextUrl.searchParams.get("exceto") ?? "");
});
