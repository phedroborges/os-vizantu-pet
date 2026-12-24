import { notFound } from "next/navigation";
import { DemoAi } from "./demo";
export const metadata = { title: "IA · Vizantu OS" };
export default async function Page({ searchParams }: { searchParams: Promise<{ como?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DemoAi team={(await searchParams).como === "equipe"} />;
}
