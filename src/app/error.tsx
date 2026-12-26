"use client";

import { useEffect } from "react";
import { AuthShell } from "@/components/auth-shell";

// Uma tela que não abriu. Sem isto, a pessoa vê a página de erro padrão, em inglês.
export default function ErrorScreen({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <AuthShell title="Esta tela não abriu" subtitle="O sistema não respondeu agora. Espere um instante e tente de novo." client>
      <div className="au-form">
        <button type="button" className="os-new" onClick={() => window.location.reload()}>Tentar de novo</button>
      </div>
    </AuthShell>
  );
}
