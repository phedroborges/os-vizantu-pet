import { redirect } from "next/navigation";
export default async function Page({ params }: { params: Promise<{ id: string; pacoteId: string }> }) {
  const { id, pacoteId } = await params;
  redirect("/planos/" + encodeURIComponent(id) + "?pacote=" + encodeURIComponent(pacoteId));
}
