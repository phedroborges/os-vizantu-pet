"use client";

import { ArrowUpRight, HardDrive } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { ProjectSelect } from "@/components/project-choice";
import type { People } from "@/components/settings-members";
import type { Ask } from "@/components/settings-view";
import { VzLoading } from "@/components/vz/loading";
import { formatDateTime } from "@/lib/dates";
import { suggestDrive, type GoogleState } from "@/lib/drive/files";
import { jsonBody } from "@/lib/send-request";

const RESULTS: Record<string, string> = {
  cancelado: "Você saiu antes de permitir. Nada foi ligado.",
  falhou: "A conexão não terminou. Tente de novo e deixe marcada a opção de ver os arquivos do Google Drive.",
};

/** A conta do Google conectada uma vez, e o drive de cada projeto. Só o dono abre. */
export function GoogleDrive({ people, ask, preview, result }: { people: People; ask: Ask; preview: boolean; result?: string }) {
  const [data, setData] = useState<GoogleState>();
  const [notice, setNotice] = useState<{ text: string; ok?: boolean } | undefined>(result && RESULTS[result] ? { text: RESULTS[result] } : undefined);
  /** O que mudou na tela e ainda não foi salvo. */
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { confirm, ConfirmDialog } = useConfirm();
  const projects = people.projects.filter((project) => project.status !== "concluido");

  const load = useCallback(async () => {
    const answer = await ask<GoogleState>("/api/google", "abrir a conexão com o Google");
    if (answer.error) return setNotice({ text: answer.error });
    setData(answer.data);
    // O projeto sem drive já vem com o que tem o nome dele, para conferir e salvar.
    const { drives, linked } = answer.data!;
    setDraft(Object.fromEntries(drives && linked ? people.projects.filter((project) => project.status !== "concluido" && !linked[project.id]).flatMap((project) => { const drive = suggestDrive(project.name, drives); return drive ? [[project.id, drive.id]] : []; }) : []));
  }, [ask, people.projects]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    const { error } = await ask("/api/google", "salvar os drives dos projetos", jsonBody("PUT", { links: draft }));
    if (!error) await load();
    setBusy(false);
    setNotice(error ? { text: error } : { text: "Pronto. Os arquivos já abrem na aba Arquivos de cada projeto.", ok: true });
  }
  async function disconnect() {
    if (!(await confirm({ title: "Desconectar o Google?", message: "Os arquivos param de abrir dentro dos projetos para toda a equipe. Nada muda no Drive, e a escolha de cada projeto fica guardada.", confirmLabel: "Desconectar", danger: true }))) return;
    const { error } = await ask("/api/google", "desconectar o Google", { method: "DELETE" });
    setNotice(error ? { text: error } : undefined);
    if (!error) await load();
  }
  const connect = (label: string) => preview
    ? <button type="button" className="os-new" onClick={async () => { await ask("/api/google", "conectar", { method: "POST" }); setNotice(undefined); await load(); }}>{label}</button>
    : <a className="os-new" href="/api/google/connect">{label} <ArrowUpRight size={16} /></a>;

  const message = notice ? <p className="st-problem" data-ok={notice.ok} role={notice.ok ? "status" : "alert"}>{notice.text}</p> : null;
  if (!data) return notice ? <div className="rl-alert" role="alert"><span>{notice.text}</span><button type="button" onClick={() => { setNotice(undefined); void load(); }}>Tentar de novo</button></div> : <VzLoading label="Abrindo a conexão…" />;
  if (!data.email && !data.connectedAt) return (
    <div className="rl-empty pl-surface">
      <HardDrive size={30} />
      <h2>Conecte o Google uma vez</h2>
      <p>{data.ready ? "Vale para o sistema inteiro. A equipe abre os arquivos de cada projeto sem entrar no Google, e o sistema só lê: não muda nem apaga nada." : "Falta o cadastro do sistema no Google. Depois dele, o botão de conectar aparece aqui."}</p>
      {message}
      {data.ready ? connect("Conectar com o Google") : null}
    </div>
  );
  const { drives = [], linked = {} } = data;
  const waiting = Object.keys(draft).length;
  return (
    <>
      <section className="pl-surface st-block">
        <header className="st-head">
          <div><h2>Google conectado</h2><p>{data.email}{data.connectedAt ? ` · desde ${formatDateTime(data.connectedAt)}` : ""}</p></div>
          <div className="pl-actions">{data.problem ? connect("Conectar de novo") : null}<button type="button" className="pc-manage" onClick={() => void disconnect()}>Desconectar</button></div>
        </header>
        {data.problem ? <p className="st-problem" role="alert">{data.problem}</p> : null}
      </section>
      {data.problem ? null : (
        <section className="pl-surface st-block">
          <header className="st-head">
            <div><h2>Drive de cada projeto</h2><p>{waiting ? "O que tem o mesmo nome já veio escolhido. Confira e salve." : "Cada equipe abre só o drive dos projetos dela."}</p></div>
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
                  <ProjectSelect label="Escolha o drive" value={chosen} options={[{ value: "", label: "Sem drive" }, ...drives.map((drive) => ({ value: drive.id, label: drive.name }))]} change={(id) => setDraft((current) => { const next = { ...current }; if (id === (linked[project.id] ?? "")) delete next[project.id]; else next[project.id] = id; return next; })} />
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
