import { notFound } from "next/navigation";
import { DemoCrm } from "../crm";
export const metadata = { title: "CRM · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<{ aba?: string; lead?: string; ficha?: string; conversa?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DemoCrm start={await searchParams} />;
}
