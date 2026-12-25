import { NextResponse } from "next/server";
import { crmRoute } from "@/lib/crm/route";
import { loadDeal } from "@/lib/crm/storage";

export const dynamic = "force-dynamic";
export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  crmRoute("abrir o lead", async () => {
    const { id } = await params;
    const detail = /^[0-9a-f-]{36}$/i.test(id) ? await loadDeal(id) : null;
    return detail ?? NextResponse.json({ error: "Este lead não existe mais." }, { status: 404 });
  });
