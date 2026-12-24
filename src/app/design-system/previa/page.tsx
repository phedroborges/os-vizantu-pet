import { notFound, redirect } from "next/navigation";

// A prévia antiga mostrava as telas de antes, com o menu apontando para o
// sistema real, que pede login. Quem tem o endereço guardado cai na tela nova.
const OS = "/design-system/os";
const TELAS: Record<string, string> = {
  tarefas: "/tarefas",
  plano: "/planos/pet-0-now",
  pacote: "/planos/pet-0-now?pacote=pet-0-now-f1",
  // O portal do cliente lê o que o plano preparou: por isso entra pelo plano.
  cliente: "/planos/pet-0-now?aba=aprovacoes",
  projetos: "/projetos",
  perfil: "/projetos/pet-0?aba=gestao",
  "perfil-vazio": "/projetos/pet-2?aba=gestao",
  contratos: "/contratos",
  formulario: "/pesquisas",
};

export default async function PreviaPage({ searchParams }: { searchParams: Promise<{ tela?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { tela = "" } = await searchParams;
  redirect(OS + (TELAS[tela] ?? ""));
}
