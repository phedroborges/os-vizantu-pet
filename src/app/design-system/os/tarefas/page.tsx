import { notFound } from "next/navigation";
import { DemoWorkspace } from "../workspace";
export const metadata = { title: "Tarefas · Vizantu OS — Prévia local" };
export default async function Tasks({ searchParams }: { searchParams: Promise<{ tarefa?: string; aviso?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { tarefa, aviso } = await searchParams;
  // ?aviso=paradas abre a janela das tarefas paradas em "Pronto para criação".
  return <DemoWorkspace area="tarefas" taskId={tarefa} nudge={aviso === "paradas"} />;
}
