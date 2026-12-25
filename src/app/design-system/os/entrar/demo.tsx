"use client";

import { ExpiredLinkScreen, ForgotScreen, LoginScreen, ResetScreen } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { destinoDoLogin } from "@/lib/login-next";

const PASSWORD = "vizantu-demo";
const wait = () => new Promise((resolve) => window.setTimeout(resolve, 500));
const enter = (next?: string) => window.location.assign(destinoDoLogin(next));

export function DemoAuth({ tela, next, error }: { tela?: string; next?: string; error?: string }) {
  if (tela === "esqueci") return <ForgotScreen note="Prévia: nenhum e-mail é enviado." send={async () => { await wait(); return true; }} />;
  if (tela === "nova") return <ResetScreen note="Prévia: nada é salvo. Não digite uma senha sua." save={async () => { await wait(); return ""; }} enter={() => enter()} />;
  if (tela === "vencido") return <ExpiredLinkScreen />;
  if (tela === "cliente") return <AuthShell client title="Este link não vale mais" subtitle="Ele pode ter expirado ou sido trocado. Peça um novo link para a equipe da Vizantu." />;
  return <LoginScreen note={<>Prévia: entre com qualquer e-mail e a senha <b>{PASSWORD}</b>. Não digite uma senha sua.</>} expiredLink={error === "link_invalido"} error={error} google={destinoDoLogin(next)} signIn={async (_, password) => { await wait(); return password === PASSWORD ? "ok" : "invalid"; }} enter={() => enter(next)} />;
}
