"use client";

import { Megaphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { ProjectSelect } from "@/components/project-choice";
import type { People } from "@/components/settings-members";
import type { Ask } from "@/components/settings-view";
import { VzLoading } from "@/components/vz/loading";
import { formatDateTime } from "@/lib/dates";
import { suggestDrive } from "@/lib/drive/files";
import { daysLeft, WARN_DAYS, type MetaState } from "@/lib/meta/types";
import { jsonBody } from "@/lib/send-request";

/** O símbolo da Meta, no azul dela. */
export function MetaMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#0866FF" d="M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113C.704 9.208 0 11.883 0 14.449c0 .706.07 1.369.21 1.973a6.624 6.624 0 0 0 .265.86 5.297 5.297 0 0 0 .371.761c.696 1.159 1.818 1.927 3.593 1.927 1.497 0 2.633-.671 3.965-2.444.76-1.012 1.144-1.626 2.663-4.32l.756-1.339.186-.325c.061.1.121.196.183.3l2.152 3.595c.724 1.21 1.665 2.556 2.47 3.314 1.046.987 1.992 1.22 3.06 1.22 1.075 0 1.876-.355 2.455-.843a3.743 3.743 0 0 0 .81-.973c.542-.939.861-2.127.861-3.745 0-2.72-.681-5.357-2.084-7.45-1.282-1.912-2.957-2.93-4.716-2.93-1.047 0-2.088.467-3.053 1.308-.652.57-1.257 1.29-1.82 2.05-.69-.875-1.335-1.547-1.958-2.056-1.182-.966-2.315-1.303-3.454-1.303zm10.16 2.053c1.147 0 2.188.758 2.992 1.999 1.132 1.748 1.647 4.195 1.647 6.4 0 1.548-.368 2.9-1.839 2.9-.58 0-1.027-.23-1.664-1.004-.496-.601-1.343-1.878-2.832-4.358l-.617-1.028a44.908 44.908 0 0 0-1.255-1.98c.07-.109.141-.224.211-.327 1.12-1.667 2.118-2.602 3.358-2.602zm-10.201.553c1.265 0 2.058.791 2.675 1.446.307.327.737.871 1.234 1.579l-1.02 1.566c-.757 1.163-1.882 3.017-2.837 4.338-1.191 1.649-1.81 1.817-2.486 1.817-.524 0-1.038-.237-1.383-.794-.263-.426-.464-1.13-.464-2.046 0-2.221.63-4.535 1.66-6.088.454-.687.964-1.226 1.533-1.533a2.264 2.264 0 0 1 1.088-.285z" />
    </svg>
  );
}

const RESULTS: Record<string, string> = {
  cancelado: "Você saiu antes de permitir. Nada foi ligado.",
  falhou: "A conexão não terminou. Tente de novo e deixe permitida a leitura dos anúncios.",
};
const date = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric", month: "long" });

/** A conta da Meta conectada uma vez, e a conta de anúncios de cada projeto. Só o dono abre. */
export function MetaAds({ people, ask, preview, result }: { people: People; ask: Ask; preview: boolean; result?: string }) {
  const [data, setData] = useState<MetaState>();
  const [notice, setNotice] = useState<{ text: string; ok?: boolean } | undefined>(result && RESULTS[result] ? { text: RESULTS[result] } : undefined);
  /** O que mudou na tela e ainda não foi salvo. */
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { confirm, ConfirmDialog } = useConfirm();
  const projects = people.projects.filter((project) => project.status !== "concluido");

  const load = useCallback(async () => {
    const answer = await ask<MetaState>("/api/meta", "abrir a conexão com a Meta");
    if (answer.error) return setNotice({ text: answer.error });
    setData(answer.data);
    // O projeto sem conta já vem com a que tem o nome dele, para conferir e salvar.
    const { accounts, linked } = answer.data!;
    setDraft(accounts && linked ? Object.fromEntries(people.projects.flatMap((project) => {
      const match = project.status === "concluido" || linked[project.id] ? undefined : suggestDrive(project.name, accounts);
      return match ? [[project.id, match.id]] : [];
    })) : {});
  }, [ask, people.projects]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    const { error } = await ask("/api/meta", "salvar as contas dos projetos", jsonBody("PUT", { links: draft }));
    if (!error) await load();
    setBusy(false);
    setNotice(error ? { text: error } : { text: "Pronto. Os números já abrem em Resultados, no caminho Tráfego de cada projeto.", ok: true });
  }
  async function disconnect() {
    if (!(await confirm({ title: "Desconectar a Meta?", message: "Os números de anúncios param de atualizar em todos os projetos. Nada muda nas campanhas, e a escolha de cada projeto fica guardada.", confirmLabel: "Desconectar", danger: true }))) return;
    const { error } = await ask("/api/meta", "desconectar a Meta", { method: "DELETE" });
    setNotice(error ? { text: error } : undefined);
    if (!error) await load();
  }
  const connect = (label: string) => preview
    ? <button type="button" className="os-new" onClick={async () => { await ask("/api/meta", "conectar", { method: "POST" }); setNotice(undefined); await load(); }}>{label}</button>
    : <a className="os-new" href="/api/meta/connect">{label}</a>;

  const message = notice ? <p className="st-problem" data-ok={notice.ok} role={notice.ok ? "status" : "alert"}>{notice.text}</p> : null;
  if (!data) return notice ? <div className="rl-alert" role="alert"><span>{notice.text}</span><button type="button" onClick={() => { setNotice(undefined); void load(); }}>Tentar de novo</button></div> : <VzLoading label="Abrindo a conexão…" />;
  if (!data.connectedAt) return (
    <div className="rl-empty pl-surface">
      <Megaphone size={30} />
      <h2>Conecte a Meta uma vez</h2>
      <p>{data.ready ? "Vale para todos os projetos. O sistema só lê os anúncios: não cria, não muda e não pausa nada." : "Falta o cadastro do sistema na Meta. Depois dele, o botão de conectar aparece aqui."}</p>
      {message}
      {data.ready ? connect("Conectar com a Meta") : null}
    </div>
  );
  const { accounts = [], linked = {} } = data;
  const waiting = Object.keys(draft).length;
  const left = daysLeft(data.expiresAt);
  const ending = !data.problem && left <= WARN_DAYS;
  return (
    <>
      <section className="pl-surface st-block">
        <header className="st-head">
          <div><h2>Conta conectada</h2><p>{data.name ? `${data.name} · ` : ""}desde {formatDateTime(data.connectedAt)}{data.expiresAt && !ending && !data.problem ? ` · vale até ${date(data.expiresAt)}` : ""}</p></div>
          <div className="pl-actions">{data.problem || ending ? connect("Conectar de novo") : null}<button type="button" className="pc-manage" onClick={() => void disconnect()}>Desconectar</button></div>
        </header>
        {data.problem ? <p className="st-problem" role="alert">{data.problem}</p> : null}
        {ending ? <p className="st-problem" role="alert">A conexão vence em {date(data.expiresAt!)}. Conecte de novo antes disso para os números não pararem. As escolhas dos projetos continuam.</p> : null}
      </section>
      {data.problem ? null : (
        <section className="pl-surface st-block">
          <header className="st-head">
            <div><h2>Conta de anúncios de cada projeto</h2><p>{waiting ? "A que tem o mesmo nome já veio escolhida. Confira e salve." : "Os números e as capas aparecem em Resultados, no caminho Tráfego."}</p></div>
            <button type="button" className="os-new" disabled={!waiting || busy} onClick={() => void save()}>{busy ? "Salvando…" : waiting > 1 ? `Salvar ${waiting} projetos` : "Salvar"}</button>
          </header>
          {message}
          <ul className="st-drives">
            {projects.map((project) => {
              const chosen = draft[project.id] ?? linked[project.id] ?? "";
              return (
                <li key={project.id}>
                  <strong>{project.name}</strong>
                  <small>{project.id in draft ? "Falta salvar" : ""}</small>
                  <ProjectSelect label="Escolha a conta" value={chosen} options={[{ value: "", label: "Sem conta" }, ...accounts.map((account) => ({ value: account.id, label: account.name }))]} change={(id) => setDraft((current) => { const next = { ...current }; if (id === (linked[project.id] ?? "")) delete next[project.id]; else next[project.id] = id; return next; })} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {ConfirmDialog}
    </>
  );
}
