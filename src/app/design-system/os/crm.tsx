"use client";
import { useState, useSyncExternalStore } from "react";
import { AdminShell } from "@/components/admin-shell";
import { CrmView } from "@/components/crm-view";
import { VzLoading } from "@/components/vz/loading";
import { USUARIO } from "../previa/mock";
import { crmRequest, DEMO_MEMBERS, demoCrm, demoFiles } from "./demo-crm";

const subscribe = () => () => {};
type Start = { aba?: string; funil?: string; lead?: string; ficha?: string; conversa?: string };
function Ready({ start }: { start: Start }) {
  const [initial] = useState(demoCrm);
  return <CrmView initial={initial} start={start} members={DEMO_MEMBERS} me="m1" files={demoFiles} base="/design-system/os" request={crmRequest} />;
}
export function DemoCrm({ start }: { start: Start }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  return <AdminShell active="crm" user={USUARIO} preview>{ready ? <Ready start={start} /> : <VzLoading label="Abrindo prévia…" />}</AdminShell>;
}
