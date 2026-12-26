import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { MemberFinanceView } from "@/components/member-finance-view";
import { getCurrentUser } from "@/lib/current-user";
import { todayIso } from "@/lib/dates";
import { loadFinanceProduction } from "@/lib/finance/storage";
import { readTeam } from "@/lib/finance/team";
import { podeVerFinanceiroDe, telaInicial } from "@/lib/permissions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meu financeiro — Vizantu" };

const one = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value);

export default async function MemberFinancePage({ searchParams }: { searchParams: Promise<{ membro?: string | string[]; mes?: string | string[] }> }) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  if (!user) redirect("/login?error=inativo");
  // O dono abre a pessoa por dentro do Financeiro, onde também fecha e paga.
  if (user.role === "dono") redirect("/financeiro?" + new URLSearchParams({ aba: "equipe", ...(one(params.membro) ? { pessoa: one(params.membro)! } : {}) }));
  if (!podeVerFinanceiroDe(user.role, user.id, user.id)) redirect(telaInicial(user.role));
  const data = await loadFinanceProduction();
  const member = data.members.find((item) => item.id === user.id);
  if (!member) redirect(telaInicial(user.role));
  // Só o recorte desta pessoa vai para a tela: nada de colega nem de contrato.
  return <AdminShell active="meu_financeiro" user={user}><MemberFinanceView data={readTeam(data).person(member, todayIso())} startMonth={one(params.mes)} /></AdminShell>;
}
