"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AdminShell } from "@/components/admin-shell";
import { ContractManager } from "@/components/contract-manager";
import { ProjectSetupView } from "@/components/project-setup-view";
import { VzLoading } from "@/components/vz/loading";
import { MEMBROS, USUARIO } from "../previa/mock";
import { contractRequest, demoContracts, demoProfile, demoProjects, demoTeam } from "./demo-contracts";

const OS = "/design-system/os";
const subscribe = () => () => {};
const useReady = () => useSyncExternalStore(subscribe, () => true, () => false);

function Contracts({ start }: { start?: string }) {
  const [data] = useState(() => ({ contracts: demoContracts(), projects: demoProjects() }));
  return <ContractManager initialContracts={data.contracts} projects={data.projects} initialContractId={start} canEdit aiEnabled base={OS} request={contractRequest} />;
}
function Setup({ id }: { id?: string }) {
  const [data] = useState(() => {
    const project = demoProjects().find((item) => item.id === id);
    return { project, profile: project ? demoProfile(project) : null, contract: demoContracts().find((item) => item.projectId === id && item.status === "rascunho"), team: id ? demoTeam(id) : [] };
  });
  // Como no sistema de verdade: quem já terminou o cadastro vai para o projeto.
  const router = useRouter();
  const elsewhere = id && !data.project?.setupStep ? OS + "/projetos" + (data.project ? "/" + id : "") : "";
  useEffect(() => {
    if (elsewhere) router.replace(elsewhere);
  }, [elsewhere, router]);
  if (elsewhere) return <VzLoading label="Abrindo o projeto…" />;
  return <ProjectSetupView initialProject={data.project} initialProfile={data.profile} initialContract={data.contract} initialTeam={data.team} members={MEMBROS} canContract canTeam preview base={OS} request={contractRequest} />;
}

export function DemoContracts(props: { start?: string }) {
  return <AdminShell active="contratos" user={USUARIO} preview>{useReady() ? <Contracts {...props} /> : <VzLoading label="Abrindo prévia…" />}</AdminShell>;
}
export function DemoSetup(props: { id?: string }) {
  return <AdminShell active="projetos" user={USUARIO} preview>{useReady() ? <Setup {...props} /> : <VzLoading label="Abrindo prévia…" />}</AdminShell>;
}
