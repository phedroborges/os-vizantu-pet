import { AdminShell } from "@/components/admin-shell";
import { FinanceDashboard } from "@/components/finance-dashboard";
import { requirePageAccess } from "@/lib/page-guard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Financeiro — Vizantu" };

export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [user, start] = await Promise.all([requirePageAccess("financeiro"), searchParams]);
  return <AdminShell active="financeiro" user={user}><FinanceDashboard start={start} /></AdminShell>;
}
