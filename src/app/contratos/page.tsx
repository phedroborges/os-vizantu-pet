import { AdminShell } from "@/components/admin-shell";
import { ContractManager } from "@/components/contract-manager";
import { requirePageAccess } from "@/lib/page-guard";
import { contractsWithClient, listContracts, listProjects } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function ContratosPage({ searchParams }: { searchParams: Promise<{ contrato?: string }> }) {
  // Contrato tem valor, CNPJ e condição comercial. O gestor acompanha; escrever
  // é do dono, igual à rota que grava.
  const [user, { contrato }] = await Promise.all([requirePageAccess("contratos"), searchParams]);
  const [contracts, projects] = await Promise.all([listContracts().then(contractsWithClient), listProjects()]);

  return (
    <AdminShell active="contratos" user={user}>
      <ContractManager initialContracts={contracts} projects={projects} initialContractId={contrato} canEdit={user.role === "dono"} aiEnabled={user.aiEnabled} />
    </AdminShell>
  );
}
