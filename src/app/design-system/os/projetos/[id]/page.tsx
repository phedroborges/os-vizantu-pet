import { notFound } from "next/navigation";
import { readLocalMonth } from "../../local-month";
import { DemoWorkspace } from "../../workspace";
export const metadata = { title: "Projeto · Vizantu OS" };
export default async function Project({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { id } = await params;
  const { aba } = await searchParams;
  return <DemoWorkspace key={id + aba} area="projetos" id={id} aba={aba} local={id === "pet-0" && (aba === "resultados" || aba === "atendimento") ? await readLocalMonth() : undefined} />;
}
