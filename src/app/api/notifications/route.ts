import { NextRequest, NextResponse } from "next/server";
import { isResponse, requireUser } from "@/lib/authz";
import { countUnreadNotifications, listFaces, listNotificationsForMember, markAllNotificationsRead, markNotificationsRead } from "@/lib/storage";

export async function GET(request: NextRequest) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const limit = request.nextUrl.searchParams.get("preview") === "1" ? 60 : 300;
  const [notifications, unread] = await Promise.all([
    listNotificationsForMember(auth.id, limit), countUnreadNotifications(auth.id),
  ]);
  // O sino mostra a foto de quem escreveu. A página já tem a lista de membros.
  const people = limit === 60 ? await listFaces([...new Set(notifications.flatMap((item) => item.actorMemberId ?? []))]) : undefined;
  return NextResponse.json({ notifications, unread, people });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireUser();
  if (isResponse(auth)) return auth;
  const body = await request.json().catch(() => ({}));
  if (body?.all === true) await markAllNotificationsRead(auth.id);
  else if (Array.isArray(body?.ids)) {
    const ids = body.ids.filter((id: unknown): id is string => typeof id === "string").slice(0, 300);
    if (ids.length) await markNotificationsRead(ids, auth.id);
  }
  return NextResponse.json({ ok: true });
}
