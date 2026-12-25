"use client";

import { LoginScreen, problemOf } from "@/components/auth-forms";
import { destinoDoLogin } from "@/lib/login-next";
import { createClient } from "@/lib/supabase/browser-client";

export function LoginForm({ google, next, error }: { google: boolean; next?: string; error?: string }) {
  return (
    <LoginScreen
      google={google ? `/api/google/connect?${new URLSearchParams({ para: "entrar", next: destinoDoLogin(next) })}` : undefined}
      expiredLink={error === "link_invalido"}
      error={error}
      signIn={async (email, password) => {
        const { error: refused } = await createClient().auth.signInWithPassword({ email, password });
        return refused ? problemOf(refused.status) : "ok";
      }}
      // Navegação completa, não router.push + refresh: o refresh corria em cima do
      // /login, o proxy via a pessoa logada e mandava para a tela inicial (/planos
      // do social media), perdendo o link da tarefa.
      enter={() => window.location.assign(destinoDoLogin(next))}
    />
  );
}
