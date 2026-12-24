import { redirect } from "next/navigation";

// Marcas deixou de ser uma tela. Quem tem o endereço guardado cai em Planos.
export default function BrandsPage() {
  redirect("/planos");
}
