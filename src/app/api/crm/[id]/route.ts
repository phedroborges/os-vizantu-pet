import { NextResponse } from "next/server";
import { crmRoute } from "@/lib/crm/route";
import { loadDeal } from "@/lib/crm/storage";
import { attends, seesAll } from "@/lib/crm/visible";

export const dynamic = "force-dynamic";
export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  crmRoute("abrir o lead", async (user) => {
    const { id } = await params;
    const detail = /^[0-9a-f-]{36}$/i.test(id) ? await loadDeal(id) : null;
    if (detail && !seesAll(user.role)) {
      // Com outra pessoa: a mesma resposta de quem não existe.
      if (detail.deal.ownerId !== user.id) return NextResponse.json({ error: "Este lead não existe mais." }, { status: 404 });
      const others = detail.others.filter((other) => other.ownerId === user.id);
      return attends([detail.deal, ...detail.others], user.id) ? { ...detail, others } : { ...detail, others, deal: { ...detail.deal, chat: null }, chatId: null };
    }
    return detail ?? NextResponse.json({ error: "Este lead não existe mais." }, { status: 404 });
  });
