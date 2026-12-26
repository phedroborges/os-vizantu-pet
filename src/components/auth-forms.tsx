"use client";

import { Eye, EyeOff, MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AuthShell } from "@/components/auth-shell";
import { GoogleMark } from "@/components/google-mark";

// As telas de entrada, sem saber quem confere a senha: o sistema real passa o
// Supabase e a prévia passa uma resposta de exemplo.
export const MIN_PASSWORD = 8;
export type SignInResult = "ok" | "invalid" | "limited" | "offline";
const PROBLEM: Record<Exclude<SignInResult, "ok">, string> = {
  invalid: "E-mail ou senha não conferem.",
  limited: "Muitas tentativas seguidas. Espere um minuto e tente de novo.",
  offline: "Não conseguimos falar com o sistema. Confira a internet e tente de novo.",
};
/** O provedor responde com um número quando recusa e sem número quando nem chegou lá. */
export const problemOf = (status?: number): Exclude<SignInResult, "ok"> => (status === 429 ? "limited" : status && status < 500 ? "invalid" : "offline");

function PasswordField({ label, value, change, autoComplete, invalid, autoFocus, children }: { label: string; value: string; change: (value: string) => void; autoComplete: string; invalid?: boolean; autoFocus?: boolean; children?: React.ReactNode }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="au-field">
      <label>
        <span>{label}</span>
        <input className="vz-input" type={shown ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(event) => change(event.target.value)} aria-invalid={invalid || undefined} autoFocus={autoFocus} required />
      </label>
      <button type="button" className="au-eye" onClick={() => setShown(!shown)} aria-label={shown ? "Esconder a senha" : "Mostrar a senha"} aria-pressed={shown}>{shown ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      {children}
    </div>
  );
}

const OTHER_PROBLEM: Record<string, string> = {
  google: "A entrada pelo Google não terminou. Tente de novo.",
  inativo: "Sua sessão terminou. Entre de novo. Se não der certo, fale com quem cuida da equipe na Vizantu.",
  "google-conta": "Essa conta do Google não tem acesso. Escolha a do seu e-mail na Vizantu, ou use a senha.",
};

export function LoginScreen({ signIn, enter, google, expiredLink = false, error, note }: { signIn: (email: string, password: string) => Promise<SignInResult>; enter: () => void; /** Endereço que leva ao Google. Sem ele, o botão não aparece. */ google?: string; expiredLink?: boolean; /** Motivo que veio no endereço. */ error?: string; note?: React.ReactNode }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<Exclude<SignInResult, "ok"> | undefined>(error === "entrada" ? "invalid" : undefined);
  const [otherProblem, setOtherProblem] = useState(OTHER_PROBLEM[error ?? ""]);
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setProblem(undefined);
    setOtherProblem("");
    setBusy(true);
    const result = await signIn(email.trim(), password).catch(() => "offline" as const);
    // Deu certo: continua ocupado até a próxima tela abrir, para ninguém clicar de novo.
    if (result === "ok") return enter();
    setBusy(false);
    setProblem(result);
  }
  return (
    <AuthShell title="Entrar" subtitle="Use o e-mail e a senha da sua conta na Vizantu.">
      <form className="au-form" onSubmit={submit}>
        {expiredLink ? <p className="au-notice">O link do e-mail não vale mais. <Link href="/forgot-password">Pedir outro</Link></p> : null}
        <div className="au-field">
          <label><span>E-mail</span><input className="vz-input" type="email" autoComplete="username" value={email} onChange={(event) => { setEmail(event.target.value); setProblem(undefined); }} aria-invalid={problem === "invalid" || undefined} autoFocus required /></label>
        </div>
        <PasswordField label="Senha" value={password} change={(value) => { setPassword(value); setProblem(undefined); }} autoComplete="current-password" invalid={problem === "invalid"} />
        {problem ? <p className="au-problem" role="alert">{PROBLEM[problem]}</p> : null}
        <button type="submit" className="os-new" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
        {google ? <><p className="au-or">ou</p><a className="au-google" href={google}><GoogleMark /> Entrar com o Google</a></> : null}
        {otherProblem ? <p className="au-problem" role="alert">{otherProblem}</p> : null}
        <Link className="au-link" href="/forgot-password">Esqueci minha senha</Link>
      </form>
      {note ? <p className="au-note">{note}</p> : null}
    </AuthShell>
  );
}

/** `send` devolve falso só quando o pedido não chegou. Se a conta existe ou não, a tela nunca conta. */
export function ForgotScreen({ send, note }: { send: (email: string) => Promise<boolean>; note?: React.ReactNode }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFailed(false);
    setBusy(true);
    const ok = await send(email.trim()).catch(() => false);
    setBusy(false);
    setSent(ok);
    setFailed(!ok);
  }
  if (sent) return (
    <AuthShell title="Confira seu e-mail" subtitle={`Se ${email.trim()} tiver conta aqui, o link para criar a senha nova chega em instantes.`}>
      <div className="au-form">
        <p className="au-notice" data-ok="true"><MailCheck size={18} /> Não chegou? Olhe também no spam.</p>
        <Link className="os-new" href="/login">Voltar para entrar</Link>
        <button type="button" className="au-link" onClick={() => setSent(false)}>Usar outro e-mail</button>
      </div>
      {note ? <p className="au-note">{note}</p> : null}
    </AuthShell>
  );
  return (
    <AuthShell title="Criar uma senha nova" subtitle="Diga seu e-mail e mandamos um link para você escolher outra senha.">
      <form className="au-form" onSubmit={submit}>
        <div className="au-field"><label><span>E-mail</span><input className="vz-input" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} autoFocus required /></label></div>
        {failed ? <p className="au-problem" role="alert">{PROBLEM.offline}</p> : null}
        <button type="submit" className="os-new" disabled={busy}>{busy ? "Enviando…" : "Enviar link"}</button>
        <Link className="au-link" href="/login">Voltar para entrar</Link>
      </form>
      {note ? <p className="au-note">{note}</p> : null}
    </AuthShell>
  );
}

/** `save` devolve o motivo da recusa, ou vazio quando trocou. */
export function ResetScreen({ save, enter, note }: { save: (password: string) => Promise<string>; enter: () => void; note?: React.ReactNode }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const enough = password.length >= MIN_PASSWORD;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!enough) return setProblem(`Use pelo menos ${MIN_PASSWORD} letras ou números.`);
    if (password !== again) return setProblem("As duas senhas estão diferentes.");
    setBusy(true);
    const refused = await save(password).catch(() => PROBLEM.offline);
    if (!refused) return enter();
    setBusy(false);
    setProblem(refused);
  }
  return (
    <AuthShell title="Escolha a senha nova" subtitle="Ela passa a valer agora, em todos os seus aparelhos.">
      <form className="au-form" onSubmit={submit}>
        <PasswordField label="Senha nova" value={password} change={(value) => { setPassword(value); setProblem(""); }} autoComplete="new-password" autoFocus>
          <small data-ok={enough || undefined}>{enough ? "Tamanho certo" : `Pelo menos ${MIN_PASSWORD} letras ou números`}</small>
        </PasswordField>
        <PasswordField label="Repita a senha nova" value={again} change={(value) => { setAgain(value); setProblem(""); }} autoComplete="new-password" />
        {problem ? <p className="au-problem" role="alert">{problem}</p> : null}
        <button type="submit" className="os-new" disabled={busy}>{busy ? "Salvando…" : "Salvar e entrar"}</button>
      </form>
      {note ? <p className="au-note">{note}</p> : null}
    </AuthShell>
  );
}

export function ExpiredLinkScreen() {
  return (
    <AuthShell title="Este link não vale mais" subtitle="Ele serve uma vez só e vence depois de um tempo. Peça outro e use o mais recente.">
      <div className="au-form"><Link className="os-new" href="/forgot-password">Pedir outro link</Link><Link className="au-link" href="/login">Voltar para entrar</Link></div>
    </AuthShell>
  );
}
