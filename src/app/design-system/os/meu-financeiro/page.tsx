import { notFound } from "next/navigation";
import { DemoOwnFinance } from "../finance";
export const metadata = { title: "Meu financeiro · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DemoOwnFinance month={(await searchParams).mes} />;
}
