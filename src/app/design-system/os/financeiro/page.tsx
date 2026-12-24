import { notFound } from "next/navigation";
import { DemoFinance } from "../finance";
export const metadata = { title: "Financeiro · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<{ aba?: string; mes?: string; pessoa?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DemoFinance start={await searchParams} />;
}
