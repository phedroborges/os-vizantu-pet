import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { DashboardReport, type DashboardQuery } from "@/components/dashboard-report";
import { CANAIS, FORMATOS, MEMBROS, USUARIO } from "../previa/mock";
import { sampleReport } from "./sample";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard · Vizantu OS — Prévia local" };

export default async function Preview({ searchParams }: { searchParams: Promise<DashboardQuery> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <AdminShell active="dashboard" user={USUARIO} preview>
      <DashboardReport
        {...sampleReport()}
        members={MEMBROS}
        tags={[...CANAIS, ...FORMATOS]}
        query={await searchParams}
        preview
      />
    </AdminShell>
  );
}
