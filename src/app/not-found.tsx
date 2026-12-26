import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";

export const metadata = { title: "Página não encontrada · Vizantu" };

export default function NotFound() {
  return (
    <AuthShell client title="Esta página não existe" subtitle="O endereço mudou, foi apagado ou você não tem acesso a ele.">
      <div className="au-form">
        <Link className="os-new" href="/">Ir para o início</Link>
      </div>
    </AuthShell>
  );
}
