import { notFound } from "next/navigation";
import { DemoRelationship } from "../relationship";
export const metadata = { title: "Pesquisas · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<{ pesquisa?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { pesquisa } = await searchParams;
  return <DemoRelationship area="pesquisas" start={pesquisa} />;
}
