import { notFound } from "next/navigation";
import type { SettingsStart } from "@/components/settings-view";
import { DemoSettings } from "../settings";
export const metadata = { title: "Configurações · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<SettingsStart & { como?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { como, ...start } = await searchParams;
  return <DemoSettings start={start} team={como === "equipe"} />;
}
