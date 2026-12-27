"use client";

// Configurações: o que é de quem usa e do sistema, fora do menu da operação.
// Abre pelo nome da pessoa, no pé do menu.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AiConnections } from "@/components/ai-connections";
import { AvatarPicker } from "@/components/avatar-picker";
import { GoogleAgenda } from "@/components/google-agenda";
import { GoogleDrive } from "@/components/google-drive";
import { GoogleMark } from "@/components/google-mark";
import { MetaAds, MetaMark } from "@/components/meta-ads";
import { KnowledgeBase } from "@/components/knowledge-base";
import { SettingsMembers, type People } from "@/components/settings-members";
import { ThemeSwitch } from "@/components/theme-switch";
import type { CurrentUser } from "@/lib/current-user";
import { abasDeConfiguracoes, type SettingsTab } from "@/lib/permissions";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import { USER_ROLES } from "@/lib/types";
import { useAutosave } from "@/lib/use-autosave";
import { useCurrentTab } from "@/lib/use-current-tab";

const LABELS: Record<SettingsTab, string> = { perfil: "Meu perfil", membros: "Membros", conhecimento: "Base de conhecimento", ias: "Conexões de IA", integracoes: "Integrações" };
export type SettingsStart = { aba?: string; doc?: string; cliente?: string; ver?: string; /** Como terminou a ida ao Google. */ google?: string; /** E a ida à Meta. */ meta?: string };

/** Uma ida ao servidor. O erro volta em texto, pronto para a tela. */
export type Ask = <T>(url: string, action: string, init?: RequestInit) => Promise<{ data?: T; error: string }>;
const asking = (request: SendRequest): Ask => async (url, action, init) => {
  try {
    const response = await request(url, { cache: "no-store", ...init });
    if (!response.ok) return { error: await responseError(response, action) };
    return { data: await response.json(), error: "" };
  } catch {
    return { error: networkError(action) };
  }
};

export function SettingsView({ user, people: initialPeople, start = {}, base = "", request = sendRequest, preview = false }: {
  user: CurrentUser;
  /** Só o dono recebe: é a lista de membros com os acessos de cada um. */
  people?: People;
  start?: SettingsStart;
  /** Início dos endereços: vazio no sistema, o da prévia na prévia. */
  base?: string;
  request?: SendRequest;
  preview?: boolean;
}) {
  const tabs = abasDeConfiguracoes(user.role).filter((tab) => (tab !== "membros" && tab !== "ias") || initialPeople);
  const [tab, setTab] = useState<SettingsTab>(tabs.find((item) => item === start.aba) ?? "perfil");
  const [people, setPeople] = useState(initialPeople);
  const [place, setPlace] = useState(start);
  const bar = useCurrentTab(tab);
  const [ask] = useState(() => asking(request));

  function go(next: SettingsTab, where: Omit<SettingsStart, "aba"> = {}) {
    setTab(next);
    setPlace(where);
    const query = new URLSearchParams([...(preview && user.role !== "dono" ? [["como", "equipe"]] : []), ["aba", next], ...Object.entries(where).filter((entry): entry is [string, string] => Boolean(entry[1]))]);
    window.history.replaceState(null, "", `${window.location.pathname}?${query}`);
    window.scrollTo({ top: 0 });
  }

  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page st-page">
      <header className="os-title"><h1>Configurações</h1></header>
      <nav className="os-tabs" aria-label="Configurações" ref={bar}>
        {tabs.map((id) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>{LABELS[id]}</button>)}
      </nav>
      {tab === "perfil" ? <Profile user={user} ask={ask} preview={preview} changed={(patch) => setPeople((current) => current && { ...current, members: current.members.map((member) => (member.id === user.id ? { ...member, ...patch } : member)) })} /> : null}
      {tab === "membros" && people ? <SettingsMembers people={people} change={setPeople} userId={user.id} ask={ask} preview={preview} /> : null}
      {tab === "conhecimento" ? <KnowledgeBase place={place} go={(where) => go("conhecimento", where)} ask={ask} base={base} /> : null}
      {tab === "ias" && people ? <AiConnections people={people} ask={ask} preview={preview} openBase={() => go("conhecimento", { ver: "ia" })} /> : null}
      {tab === "integracoes" ? <><h2 className="st-brand"><GoogleMark size={20} /> Google</h2><GoogleAgenda ask={ask} preview={preview} result={place.google} />{people ? <GoogleDrive people={people} ask={ask} preview={preview} result={place.google} /> : null}{people ? <><h2 className="st-brand"><MetaMark size={20} /> Meta</h2><MetaAds people={people} ask={ask} preview={preview} result={place.meta} /></> : null}</> : null}
    </main>
  );
}

function Profile({ user, ask, preview, changed }: { user: CurrentUser; ask: Ask; preview: boolean; changed: (patch: { name?: string; avatarUrl?: string | null }) => void }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [photo, setPhoto] = useState(user.avatarUrl);
  const { push, flush, state, error } = useAutosave<{ name?: string; avatarUrl?: string | null }>(async (patch) => {
    const { error: problem } = await ask("/api/me", "salvar o seu perfil", jsonBody("PATCH", patch));
    if (problem) return problem;
    changed(patch);
    // O nome e a foto do menu vêm do servidor.
    router.refresh();
    return "";
  });
  return (
    <div className="st-profile">
      <section className="pl-surface st-block">
        <header className="st-head"><h2>Seus dados</h2><SaveState state={state} /></header>
        <AvatarPicker name={name} imageUrl={photo} preview={preview} onChange={({ avatarUrl }) => { setPhoto(avatarUrl); push({ avatarUrl: avatarUrl ?? null }, true); }} />
        <label className="st-field">Nome
          <input className="vz-input" value={name} maxLength={80} autoComplete="name" onChange={(e) => { setName(e.target.value); if (e.target.value.trim()) push({ name: e.target.value }); }} onBlur={() => { if (name.trim()) void flush(); else setName(user.name); }} />
        </label>
        <dl className="st-facts">
          <div><dt>E-mail de acesso</dt><dd>{user.email}</dd></div>
          <div><dt>Cargo</dt><dd>{USER_ROLES.find((role) => role.value === user.role)?.label ?? "Cargo antigo"}</dd></div>
        </dl>
        {user.role === "dono" ? null : <p className="st-note">Para mudar o e-mail ou o cargo, fale com o dono da conta.</p>}
        {error ? <p className="st-problem" role="alert">{error}</p> : null}
      </section>
      <div className="st-column">
        <section className="pl-surface st-block">
          <h2>Tema</h2>
          <ThemeSwitch />
          <p className="st-note">Vale neste navegador. No automático, acompanha o seu computador ou celular.</p>
        </section>
        <Password ask={ask} />
      </div>
    </div>
  );
}

function Password({ ask }: { ask: Ask }) {
  const [form, setForm] = useState({ current: "", next: "", again: "" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok?: boolean }>();
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (form.next.length < 8) return setNotice({ text: "A senha nova precisa ter pelo menos 8 caracteres." });
    if (form.next !== form.again) return setNotice({ text: "As duas senhas novas estão diferentes." });
    setBusy(true);
    const { error } = await ask("/api/me/password", "trocar a senha", jsonBody("POST", { current: form.current, next: form.next }));
    setBusy(false);
    if (error) return setNotice({ text: error });
    setForm({ current: "", next: "", again: "" });
    setNotice({ text: "Senha trocada. Use a nova no próximo acesso.", ok: true });
  }
  const field = (key: keyof typeof form, label: string, autoComplete: string) => (
    <label className="st-field">{label}
      <input className="vz-input" type="password" autoComplete={autoComplete} value={form[key]} onChange={(e) => { setForm({ ...form, [key]: e.target.value }); setNotice(undefined); }} />
    </label>
  );
  return (
    <form className="pl-surface st-block" onSubmit={save}>
      <h2>Trocar a senha</h2>
      {field("current", "Senha atual", "current-password")}
      <div className="st-pair">{field("next", "Senha nova", "new-password")}{field("again", "Repita a senha nova", "new-password")}</div>
      {notice ? <p className="st-problem" data-ok={notice.ok} role={notice.ok ? "status" : "alert"}>{notice.text}</p> : null}
      <button type="submit" className="pc-manage" disabled={busy || !form.current || !form.next || !form.again}>{busy ? "Trocando…" : "Trocar senha"}</button>
    </form>
  );
}

export function SaveState({ state }: { state: "" | "saving" | "saved" | "error" }) {
  return <span className="st-save" role="status" data-state={state}>{state === "saving" ? "Salvando…" : state === "saved" ? "Salvo" : state === "error" ? "Não salvou" : ""}</span>;
}
