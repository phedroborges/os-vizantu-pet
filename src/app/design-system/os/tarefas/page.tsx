import { notFound } from "next/navigation";
import { DemoWorkspace } from "../workspace";
export const metadata = { title: "Tarefas · Vizantu OS — Prévia local" };
export default async function Tasks({ searchParams }: { searchParams: Promise<{ tarefa?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return <DemoWorkspace area="tarefas" taskId={(await searchParams).tarefa} />;
}
