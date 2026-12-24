import { redirect } from "next/navigation";

// Membros mora em Configurações. O endereço antigo continua levando até lá.
export default function MembersPage() {
  redirect("/configuracoes?aba=membros");
}
