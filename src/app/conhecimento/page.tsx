import { redirect } from "next/navigation";

// A base mora em Configurações. O endereço antigo continua levando até lá.
export default function KnowledgePage() {
  redirect("/configuracoes?aba=conhecimento");
}
