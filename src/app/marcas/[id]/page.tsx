import { redirect } from "next/navigation";

// As etapas de uma marca antiga são tarefas de um plano: ele continua abrindo.
export default async function BrandPage({ params }: { params: Promise<{ id: string }> }) {
  redirect("/planos/" + encodeURIComponent((await params).id));
}
