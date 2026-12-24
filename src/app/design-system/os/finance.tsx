"use client";
import { useState, useSyncExternalStore } from "react";
import { AdminShell } from "@/components/admin-shell";
import { FinanceDashboard } from "@/components/finance-dashboard";
import { MemberFinanceView } from "@/components/member-finance-view";
import { VzLoading } from "@/components/vz/loading";
import { todayIso } from "@/lib/dates";
import { MEMBROS, USUARIO } from "../previa/mock";
import { demoPerson, financeRequest, openDemoInvoice } from "./demo-finance";

const OS = "/design-system/os";
const subscribe = () => () => {};
const useReady = () => useSyncExternalStore(subscribe, () => true, () => false);

export function DemoFinance({ start }: { start: { aba?: string; mes?: string; pessoa?: string } }) {
  return <AdminShell active="financeiro" user={USUARIO} preview>{useReady() ? <FinanceDashboard start={start} base={OS} request={financeRequest} openInvoice={(closing) => void openDemoInvoice(closing)} /> : <VzLoading label="Abrindo prévia…" />}</AdminShell>;
}

function Own({ month }: { month?: string }) {
  const [data, setData] = useState(() => demoPerson("m2", todayIso()));
  return <MemberFinanceView data={data} startMonth={month} base={OS} request={financeRequest} openInvoice={(closing) => void openDemoInvoice(closing)} reload={() => setData(demoPerson("m2", todayIso()))} />;
}
/** Como a Erika, do criativo, vê. */
export function DemoOwnFinance({ month }: { month?: string }) {
  const { id, name, email, role, avatarUrl } = MEMBROS.find((member) => member.id === "m2")!;
  return <AdminShell active="meu_financeiro" user={{ ...USUARIO, id, name, email, role, avatarUrl }} preview>{useReady() ? <Own month={month} /> : <VzLoading label="Abrindo prévia…" />}</AdminShell>;
}
