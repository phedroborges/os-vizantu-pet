"use client";

import { ForgotScreen, problemOf } from "@/components/auth-forms";
import { createClient } from "@/lib/supabase/browser-client";

export default function ForgotPasswordPage() {
  return (
    <ForgotScreen
      send={async (email) => {
        const { error } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/confirm?next=/reset-password` });
        // Só a falta de resposta aparece. Qualquer recusa mostra a mesma tela de
        // sucesso, para ninguém descobrir quais e-mails têm conta.
        return !error || problemOf(error.status) !== "offline";
      }}
    />
  );
}
