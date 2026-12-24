import { notFound } from "next/navigation";
import { DemoRelationship } from "../relationship";
export const metadata = { title: "Comunicação · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { aba } = await searchParams;
  return <DemoRelationship area="comunicados" start={aba} />;
}
