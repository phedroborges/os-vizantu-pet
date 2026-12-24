import { notFound } from "next/navigation";
import { DemoWorkspace } from "../workspace";
import { isMonth } from "@/lib/plan-month";
export const metadata = { title: "Planos · Vizantu OS" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string; novo?: string; mes?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { cliente, novo, mes } = await searchParams;
  return (
    <DemoWorkspace
      area="planos"
      key={[cliente, novo, mes].join()}
      client={cliente}
      create={novo === "1"}
      month={isMonth(mes) ? mes : undefined}
    />
  );
}
