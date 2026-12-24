import { notFound } from "next/navigation";
export default async function Page({ searchParams }: { searchParams: Promise<{ nome?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <main className="pl-material">
      <p>Vizantu OS · Exemplo de material · Prévia local</p>
      <h1>{(await searchParams).nome}</h1>
    </main>
  );
}
