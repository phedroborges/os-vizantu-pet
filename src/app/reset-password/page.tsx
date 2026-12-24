"use client";

import { useEffect, useState } from "react";
import { ExpiredLinkScreen, ResetScreen } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { createClient } from "@/lib/supabase/browser-client";

export default function ResetPasswordPage() {
  const [hasSession, setHasSession] = useState<boolean>();
  useEffect(() => {
    // /auth/confirm já autenticou a sessão de recuperação antes de redirecionar
    // para cá: só confirmamos que ela existe antes de mostrar o formulário.
    createClient().auth.getUser().then(({ data }) => setHasSession(Boolean(data.user)), () => setHasSession(false));
  }, []);
  if (hasSession === undefined) return <AuthShell title="Só um instante" subtitle="Estamos conferindo o seu link." />;
  if (!hasSession) return <ExpiredLinkScreen />;
  return (
    <ResetScreen
      save={async (password) => {
        const { error } = await createClient().auth.updateUser({ password });
        if (!error) return "";
        return error.code === "same_password" ? "Escolha uma senha diferente da atual." : "A senha não foi aceita. Tente uma mais longa ou peça outro link.";
      }}
      enter={() => window.location.assign("/")}
    />
  );
}
