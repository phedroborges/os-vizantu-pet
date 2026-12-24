"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LoginScreen, problemOf } from "@/components/auth-forms";
import { destinoDoLogin } from "@/lib/login-next";
import { createClient } from "@/lib/supabase/browser-client";

function Login() {
  const params = useSearchParams();
  return (
    <LoginScreen
      expiredLink={params.get("error") === "link_invalido"}
      refused={params.get("error") === "entrada"}
      signIn={async (email, password) => {
        const { error } = await createClient().auth.signInWithPassword({ email, password });
        return error ? problemOf(error.status) : "ok";
      }}
      // Navegação completa, não router.push + refresh: o refresh corria em cima do
      // /login, o proxy via a pessoa logada e mandava para a tela inicial (/planos
      // do social media), perdendo o link da tarefa.
      enter={() => window.location.assign(destinoDoLogin(params.get("next")))}
    />
  );
}

export default function LoginPage() {
  return <Suspense><Login /></Suspense>;
}
