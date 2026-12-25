"use client";
import { useState, useSyncExternalStore } from "react";
import { AdminShell } from "@/components/admin-shell";
import { CrmView } from "@/components/crm-view";
import { VzLoading } from "@/components/vz/loading";
import { USUARIO } from "../previa/mock";
import type { SendRequest } from "@/lib/send-request";
import { seesAll, visibleCrm } from "@/lib/crm/visible";
import { demoTeamEvents } from "./demo-agenda";
import { crmRequest, DEMO_MEMBERS, demoCrm, demoFiles } from "./demo-crm";

const subscribe = () => () => {};
type Start = { aba?: string; funil?: string; lead?: string; ficha?: string; conversa?: string; /** Ver como outra pessoa da equipe: ?como=m2 */ como?: string };
// O mesmo filtro do servidor, para a prévia mostrar o que cada pessoa vê.
const demoAs = (me: (typeof DEMO_MEMBERS)[number]): SendRequest => async (url, init) => {
  const response = await crmRequest(url, init);
  if (seesAll(me.role) || init?.method === "POST" || !response.ok) return response;
  if (url === "/api/crm") return Response.json(visibleCrm(await response.json(), me));
  if (url.startsWith("/api/google/agenda/eventos")) return Response.json(demoTeamEvents(await response.json()));
  if (url !== "/api/crm/conversas") return response;
  const all = await response.json();
  const mine = new Set(visibleCrm(demoCrm(), me).deals.flatMap((deal) => (deal.chat ? [deal.chat.id] : [])));
  return Response.json({ ...all, chats: all.chats.filter((chat: { id: string }) => mine.has(chat.id)) });
};
function Ready({ start }: { start: Start }) {
  const me = DEMO_MEMBERS.find((member) => member.id === start.como) ?? DEMO_MEMBERS[0];
  const [initial] = useState(() => visibleCrm(demoCrm(), me));
  const [request] = useState(() => demoAs(me));
  return <CrmView initial={initial} start={start} members={DEMO_MEMBERS} me={me.id} files={demoFiles} base="/design-system/os" request={request} />;
}
export function DemoCrm({ start }: { start: Start }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  return <AdminShell active="crm" user={USUARIO} preview>{ready ? <Ready start={start} /> : <VzLoading label="Abrindo prévia…" />}</AdminShell>;
}
