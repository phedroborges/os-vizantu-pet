import { notFound } from "next/navigation";
import { DemoSetup } from "../../contracts";
export const metadata = { title: "Novo projeto · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<{ projeto?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { projeto } = await searchParams;
  return <DemoSetup id={projeto} />;
}
