"use client";

// Avisos da equipe: o que o grupo do TIME recebe no WhatsApp. É a mesma fila
// dos avisos de cliente, com o próprio interruptor e o próprio grupo.

import { RefreshCw, Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { ProjectSelect } from "@/components/project-choice";
import { SaveBar, type Notice } from "@/components/save-bar";
import { ChatBubble, PhonePreview, Switch, WhatsappIcon } from "@/components/whatsapp-parts";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, type SendRequest } from "@/lib/send-request";
import type { TeamNoticeSettings } from "@/lib/whatsapp/messages";

type Group = { id: string; name: string };
type Preview = { type: string; title: string; body: string };
type Kind = "overdue" | "missingInfo" | "fastest";

const KINDS: { key: Kind; label: string; help: string }[] = [
  { key: "overdue", label: "Tarefas atrasadas", help: "As cinco mais atrasadas, com cliente, dias e responsável. Sem atraso, não sai nada." },
  { key: "missingInfo", label: "Tarefas sem informação", help: "O que está sem legenda, responsável, prazo, tipo de peça ou canal, separado por quem planeja o cliente." },
  { key: "fastest", label: "Mais rápido da equipe", help: "Só quando a liderança muda. Entra quem fechou pelo menos 3 entregas nos últimos 30 dias." },
];

export function TeamNoticesPanel({ initialTeam, configured, paused, sendHour, sendUntilHour, visible, request }: { initialTeam: TeamNoticeSettings; configured: boolean; paused: boolean; sendHour: number; sendUntilHour: number; visible: boolean; request: SendRequest }) {
  const [team, setTeam] = useState(initialTeam);
  const [saved, setSaved] = useState(initialTeam);
  const [groups, setGroups] = useState<Group[]>([]);
  const [preview, setPreview] = useState<Preview[] | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "send">("");
  const [notice, setNotice] = useState<Notice>(null);
  const loaded = useRef(false);
  const { confirm, ConfirmDialog } = useConfirm();
  const dirty = JSON.stringify(team) !== JSON.stringify(saved);

  const loadPreview = useCallback(async () => {
    setPreviewError("");
    setPreview(null);
    try {
      const response = await request("/api/whatsapp/team", { cache: "no-store" });
      if (!response.ok) return setPreviewError(await responseError(response, "montar a prévia"));
      setPreview((await response.json()).notices as Preview[]);
    } catch {
      setPreviewError(networkError("montar a prévia"));
    }
  }, [request]);

  // Os grupos e a prévia só são buscados quando a aba abre pela primeira vez.
  useEffect(() => {
    if (!visible || loaded.current) return;
    loaded.current = true;
    void Promise.resolve().then(loadPreview);
    if (!configured) return;
    request("/api/whatsapp/groups", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { groups: [] }))
      .then((result: { groups?: Group[] }) => setGroups(result.groups ?? []))
      .catch(() => {});
  }, [visible, configured, request, loadPreview]);

  // O grupo salvo aparece na lista mesmo se a busca de grupos falhar.
  const options = team.groupId && !groups.some((group) => group.id === team.groupId) ? [{ id: team.groupId, name: team.groupName || team.groupId }, ...groups] : groups;
  const shown = preview?.filter((item) => team[item.type === "info" ? "missingInfo" : (item.type as Kind)] !== false);

  function change(patch: Partial<TeamNoticeSettings>) {
    setTeam({ ...team, ...patch });
    setNotice(null);
  }

  async function run(action: "save" | "send", init: RequestInit, failure: string): Promise<Record<string, unknown> | undefined> {
    setBusy(action);
    setNotice(null);
    try {
      const response = await request("/api/whatsapp/team", init);
      if (!response.ok) { setNotice({ text: await responseError(response, failure), error: true }); return undefined; }
      return await response.json();
    } catch {
      setNotice({ text: networkError(failure), error: true });
      return undefined;
    } finally {
      setBusy("");
    }
  }

  async function save() {
    const result = await run("save", jsonBody("PUT", team), "salvar os avisos da equipe");
    if (!result) return;
    const next = result.team as TeamNoticeSettings;
    setTeam(next);
    setSaved(next);
    setNotice({ text: next.enabled ? "Salvo. Os avisos da equipe estão ligados" : "Salvo. Os avisos da equipe estão desligados" });
  }

  async function sendNow() {
    if (!(await confirm({ title: "Enviar os avisos agora?", message: `Os avisos de hoje entram na fila e saem no grupo “${saved.groupName || "da equipe"}”, um por vez, das ${sendHour}h às ${sendUntilHour}h, em dia útil.`, confirmLabel: "Enviar agora" }))) return;
    const result = await run("send", { method: "POST" }, "enviar os avisos da equipe");
    if (result) setNotice({ text: result.queued ? `${result.queued} ${result.queued === 1 ? "aviso entrou" : "avisos entraram"} na fila` : "Nada para avisar agora" });
  }

  const sendBlock = !configured ? "O WhatsApp ainda não está conectado" : paused ? "Os envios estão pausados" : !saved.groupId ? "Escolha e salve o grupo da equipe" : dirty ? "Salve as alterações antes" : "";
  return (
    <div className="pl-stack">
      <section className="mg-paper mg-whatsapp">
        <header className="mg-heading">
          <div className="mg-wh-title">
            <WhatsappIcon />
            <div>
              <h2>Avisos no grupo da equipe</h2>
              <p>Uma vez por dia útil, a partir das {sendHour}h.</p>
            </div>
          </div>
          <Switch label="Avisos no grupo da equipe" checked={team.enabled} change={(enabled) => change({ enabled })} />
        </header>
        <div className="mg-wa-layout">
          <div>
            <div className="mg-wa-fields tn-group">
              <div>
                <span>Grupo da equipe</span>
                <ProjectSelect label="Grupo da equipe" value={team.groupId ?? ""} options={[{ value: "", label: "Escolher grupo" }, ...options.map((group) => ({ value: group.id, label: group.name }))]} change={(id) => { const group = options.find((item) => item.id === id); change({ groupId: group?.id, groupName: group?.name }); }} />
              </div>
            </div>
            <div className="tn-kinds" data-off={!team.enabled}>
              {KINDS.map((kind) => (
                <div className="mg-line" key={kind.key}>
                  <div>
                    <strong>{kind.label}</strong>
                    <p>{kind.help}</p>
                  </div>
                  <Switch label={kind.label} checked={team[kind.key]} change={(value) => change({ [kind.key]: value })} />
                </div>
              ))}
            </div>
            <div className="mg-tools">
              <button type="button" className="pc-manage" onClick={sendNow} disabled={busy !== "" || sendBlock !== ""} title={sendBlock || undefined}><Send size={15} /> {busy === "send" ? "Enviando…" : "Enviar agora"}</button>
              {sendBlock ? <small>{sendBlock}.</small> : null}
            </div>
          </div>
          <PhonePreview title={team.groupName || "Grupo da equipe"}>
            <div className="mg-models">
              <span>O que sairia agora</span>
              <button type="button" onClick={loadPreview} disabled={!preview && !previewError}><RefreshCw size={13} /> Atualizar</button>
            </div>
            {previewError ? <p role="alert">{previewError}</p> : !shown ? <small>Montando a prévia…</small> : shown.length ? shown.map((item) => <ChatBubble key={item.type} text={item.body} />) : <p className="bc-hint">Nada para avisar agora.</p>}
          </PhonePreview>
        </div>
      </section>
      <SaveBar dirty={dirty} busy={busy === "save"} notice={notice} save={save} discard={() => { setTeam(saved); setNotice(null); }} />
      {ConfirmDialog}
    </div>
  );
}
