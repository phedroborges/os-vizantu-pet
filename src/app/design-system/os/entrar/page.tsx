import { notFound } from "next/navigation";
import { DemoAuth } from "./demo";
export const metadata = { title: "Entrar · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<{ tela?: string; next?: string; error?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DemoAuth {...await searchParams} />;
}
