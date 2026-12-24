import { notFound } from "next/navigation";
import { DemoContracts } from "../contracts";
export const metadata = { title: "Contratos · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<{ contrato?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { contrato } = await searchParams;
  return <DemoContracts start={contrato} />;
}
