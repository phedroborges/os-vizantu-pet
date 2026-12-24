import { notFound } from "next/navigation";
import { DemoWorkspace } from "../../workspace";
export const metadata = { title: "Produção · Vizantu OS" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string; pacote?: string; perfil?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { id } = await params;
  const { aba, pacote, perfil } = await searchParams;
  // A aba fica fora da chave: trocar de aba não pode remontar a tela e fechar um diálogo aberto.
  return <DemoWorkspace key={id + perfil} area="planos" id={id} aba={aba} pacote={pacote} creative={perfil === "criativo"} />;
}
