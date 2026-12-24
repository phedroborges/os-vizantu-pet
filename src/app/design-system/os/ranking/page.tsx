import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import type { DashboardQuery } from "@/components/dashboard-report";
import { RankingReport } from "@/components/ranking-report";
import { MEMBROS, USUARIO } from "../../previa/mock";
import { sampleReport } from "../sample";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ranking · Vizantu OS — Prévia local" };

// Vista como social media: dono e gestor têm o ranking em Dashboard > Equipe.
export default async function Preview({ searchParams }: { searchParams: Promise<DashboardQuery> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { tasks, nowIso } = sampleReport();
  const { id, name, email, role, avatarUrl } = MEMBROS[0];
  return (
    <AdminShell active="ranking" user={{ ...USUARIO, id, name, email, role, avatarUrl }} preview>
      <RankingReport query={await searchParams} tasks={tasks} members={MEMBROS} nowIso={nowIso} />
    </AdminShell>
  );
}
