"use client";
/* eslint-disable @next/next/no-img-element */

// Uma mensagem escrita uma vez e enviada ao grupo de vários clientes.
//
// O envio é espaçado e o texto pode ter variações em rodízio. Não é enfeite: a
// mesma mensagem, idêntica, disparada em sequência para vários grupos é o
// comportamento que faz o WhatsApp bloquear um número.

import { ImagePlus, Plus, Search, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import type { BroadcastClient } from "@/components/broadcasts-view";
import { useConfirm } from "@/components/confirm-dialog";
import { CompletionMark, InlineNotes } from "@/components/project-controls";
import { foldText } from "@/components/task-options";
import { ChatBubble, PhonePreview, Stepper } from "@/components/whatsapp-parts";
import { clearDraft, saveDraft, useDraft } from "@/lib/draft";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, type SendRequest } from "@/lib/send-request";

const MAX_VARIATIONS = 5;
const DRAFT = "comunicado";
type Content = { title: string; variations: string[]; mediaUrl: string; video: boolean; selected: string[]; minutes: number };

export function duration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 90) return minutes === 1 ? "1 minuto" : `${minutes} minutos`;
  return `${(minutes / 60).toFixed(1).replace(".", ",").replace(",0", "")} horas`;
}

export function BroadcastComposer({ clients, blocked, minGapMinutes, preview, request, close, sent }: { clients: BroadcastClient[]; blocked: string; minGapMinutes: number; preview?: boolean; request: SendRequest; close: () => void; sent: () => Promise<void> }) {
  // O rascunho fica no navegador: fechar ou recarregar não perde o texto.
  const stored = useDraft<Content>(DRAFT + (preview ? ":previa" : ""));
  const [edited, setEdited] = useState<Content | null>(null);
  const content = edited ?? stored?.value ?? { title: "", variations: [""], mediaUrl: "", video: false, selected: [], minutes: minGapMinutes };
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState("");
  const [linking, setLinking] = useState(false);
  const [busy, setBusy] = useState<"" | "send" | "upload">("");
  const [error, setError] = useState("");
  const [brokenMedia, setBrokenMedia] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const { confirm, ConfirmDialog } = useConfirm();

  function update(patch: Partial<Content>) {
    const next = { ...content, ...patch };
    setEdited(next);
    setError("");
    saveDraft(DRAFT + (preview ? ":previa" : ""), next, false);
  }
  const reachable = clients.filter((client) => client.groupName);
  const selected = content.selected.filter((id) => reachable.some((client) => client.id === id));
  const minutes = Math.max(minGapMinutes, content.minutes);
  const texts = content.variations.map((text) => text.trim()).filter(Boolean);
  const index = Math.min(active, content.variations.length - 1);
  const mediaUrl = content.mediaUrl.trim();
  const ready = selected.length > 0 && (texts.length > 0 || !!mediaUrl) && !busy && !blocked;
  const found = clients.filter((client) => foldText(client.name + " " + (client.groupName || "")).includes(foldText(query)));
  const target = clients.find((client) => client.id === selected[0]);
  const spread = duration(Math.max(minutes * 60 * 1.15, minGapMinutes * 60 * 1.3) * (selected.length - 1));
  const missing = !texts.length && !mediaUrl ? "Escreva a mensagem para enviar." : !selected.length ? "Escolha quem vai receber." : blocked;

  async function upload(file: File) {
    setBusy("upload");
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await request("/api/uploads", { method: "POST", body: form });
      if (!response.ok) return setError(await responseError(response, "enviar a imagem"));
      update({ mediaUrl: (await response.json()).url, video: false });
    } catch {
      setError(networkError("enviar a imagem"));
    } finally {
      setBusy("");
    }
  }

  async function send() {
    const groups = selected.length === 1 ? "1 grupo" : `${selected.length} grupos`;
    if (!(await confirm({ title: `Enviar para ${groups}?`, message: selected.length === 1 ? "A mensagem sai no grupo do cliente. Depois de enviada, não dá para desfazer." : `Sai um grupo por vez, com cerca de ${duration(minutes * 60)} entre eles. O último recebe em cerca de ${spread}. O que já saiu não pode ser desfeito.`, confirmLabel: "Enviar comunicado" }))) return;
    setBusy("send");
    setError("");
    try {
      const response = await request("/api/whatsapp/broadcasts", jsonBody("POST", { title: content.title, variations: texts, mediaUrl, mediaType: content.video ? "video" : "image", projectIds: selected, intervalSeconds: minutes * 60 }));
      if (!response.ok) return setError(await responseError(response, "enviar o comunicado"));
      clearDraft(DRAFT + (preview ? ":previa" : ""));
      await sent();
    } catch {
      setError(networkError("enviar o comunicado"));
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="mg-paper bc-composer">
      <header className="mg-heading">
        <div className="mg-field rl-headline">
          <InlineNotes aria-label="Nome do comunicado" placeholder="Nome do comunicado" value={content.title} maxLength={120} onChange={(e) => update({ title: e.target.value.replace(/\n/g, " ") })} />
          <p>Só a equipe vê este nome.</p>
        </div>
        <button type="button" className="rl-icon" aria-label="Fechar sem enviar" title="Fechar. O rascunho fica guardado." onClick={close}><X size={18} /></button>
      </header>
      <div className="mg-wa-layout">
        <div className="pl-stack">
          <div>
            <div className="pl-line">
              <h3>Mensagem</h3>
              <div className="pl-queues" role="group" aria-label="Variações do texto">
                {content.variations.length > 1 ? content.variations.map((_, i) => <button key={i} type="button" aria-pressed={i === index} onClick={() => setActive(i)}>Texto {i + 1}</button>) : null}
              </div>
            </div>
            <div className="mg-field bc-text">
              <InlineNotes aria-label={content.variations.length > 1 ? `Mensagem, texto ${index + 1}` : "Mensagem"} placeholder="O que os clientes vão ler no grupo" value={content.variations[index]} onChange={(e) => update({ variations: content.variations.map((text, i) => (i === index ? e.target.value : text)) })} />
            </div>
            <div className="pl-actions">
              {content.variations.length < MAX_VARIATIONS ? <button type="button" className="pl-text" title="Cada grupo recebe um dos textos, em rodízio. Reduz o risco de bloqueio do número." onClick={() => { update({ variations: [...content.variations, ""] }); setActive(content.variations.length); }}><Plus size={15} /> Outra forma de dizer</button> : null}
              {content.variations.length > 1 ? <button type="button" className="pl-text" data-danger="true" onClick={() => { update({ variations: content.variations.filter((_, i) => i !== index) }); setActive(Math.max(0, index - 1)); }}><Trash2 size={14} /> Remover este texto</button> : null}
              {!mediaUrl ? <button type="button" className="pl-text" onClick={() => fileRef.current?.click()} disabled={busy !== ""}><ImagePlus size={15} /> {busy === "upload" ? "Enviando imagem…" : "Imagem"}</button> : null}
              {!mediaUrl && !linking ? <button type="button" className="pl-text" onClick={() => setLinking(true)}>Link de vídeo ou imagem</button> : null}
              {mediaUrl ? <button type="button" className="pl-text" data-danger="true" onClick={() => { update({ mediaUrl: "", video: false }); setLinking(false); }}><Trash2 size={14} /> Remover {content.video ? "vídeo" : "imagem"}</button> : null}
            </div>
            {content.variations.length > 1 ? <p className="bc-hint">Cada grupo recebe um dos textos, em rodízio. Isso reduz o risco de o número ser bloqueado.</p> : null}
            {linking ? (
              <form className="bc-link" onSubmit={(event) => { event.preventDefault(); const url = String(new FormData(event.currentTarget).get("link") || "").trim(); if (!/^https:\/\//i.test(url)) return setError("Cole o link direto do arquivo, começando com https://."); update({ mediaUrl: url, video: /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url) }); setLinking(false); }}>
                <input name="link" type="url" inputMode="url" aria-label="Link do arquivo" placeholder="Link direto do arquivo (pasta do Drive não funciona)" autoFocus />
                <button className="pc-manage">Usar</button>
                <button type="button" className="rl-icon" aria-label="Cancelar link" onClick={() => setLinking(false)}><X size={16} /></button>
              </form>
            ) : null}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file); }} />
          </div>

          <div className="bc-people">
            <div className="pl-line">
              <h3>Quem recebe <small>{selected.length ? `${selected.length} de ${reachable.length}` : ""}</small></h3>
              <div className="pl-actions">
                {clients.length > 6 ? <label className="pl-search"><Search size={15} /><input type="search" placeholder="Buscar cliente" value={query} onChange={(e) => setQuery(e.target.value)} /></label> : null}
                <button type="button" className="pl-text" disabled={!reachable.length} onClick={() => update({ selected: selected.length === reachable.length ? [] : reachable.map((client) => client.id) })}>{selected.length === reachable.length && reachable.length ? "Desmarcar todos" : "Selecionar todos"}</button>
              </div>
            </div>
            <div className="bc-list" role="group" aria-label="Clientes">
              {found.map((client) =>
                client.groupName ? (
                  <button key={client.id} type="button" aria-pressed={selected.includes(client.id)} onClick={() => update({ selected: selected.includes(client.id) ? selected.filter((id) => id !== client.id) : [...selected, client.id] })}>
                    <Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={32} />
                    <span className="cm-cell"><strong>{client.name}</strong><small>{client.groupName}</small></span>
                    <CompletionMark done={selected.includes(client.id)} filled />
                  </button>
                ) : (
                  <Link key={client.id} prefetch={false} href={(preview ? "/design-system/os/projetos/" : "/projetos/") + client.id + "?aba=comunicacao"}>
                    <Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={32} />
                    <span className="cm-cell"><strong>{client.name}</strong><small>Sem grupo. Escolher no projeto</small></span>
                  </Link>
                ),
              )}
              {!found.length ? <p>Nenhum cliente com esse nome.</p> : null}
            </div>
          </div>

          {selected.length > 1 ? (
            <div className="pl-line bc-gap">
              <div>
                <h3>Intervalo entre os grupos</h3>
                <p>O último recebe em cerca de {spread}.</p>
              </div>
              <Stepper label="Intervalo em minutos" value={minutes} min={minGapMinutes} max={60} unit="min" change={(value) => update({ minutes: value })} />
            </div>
          ) : null}
          {error ? <p role="alert">{error}</p> : null}
          <div className="pl-line bc-send">
            <small>{ready ? "O rascunho fica guardado neste navegador." : busy ? "" : missing}</small>
            <button type="button" className="os-new" onClick={send} disabled={!ready}>{busy === "send" ? "Colocando na fila…" : selected.length ? `Enviar para ${selected.length} ${selected.length === 1 ? "grupo" : "grupos"}` : "Enviar"}</button>
          </div>
        </div>
        <PhonePreview title={target?.groupName || "Grupo do cliente"}>
          {content.variations[index]?.trim() || mediaUrl ? (
            <ChatBubble
              text={content.variations[index]?.trim() || ""}
              media={mediaUrl ? (content.video ? <video src={mediaUrl} controls muted /> : brokenMedia === mediaUrl ? <p role="alert">A imagem não abriu. Confira se o link é direto e público.</p> : <img src={mediaUrl} alt="" onError={() => setBrokenMedia(mediaUrl)} />) : undefined}
            />
          ) : (
            <p className="bc-hint">A mensagem aparece aqui como o cliente vai ver.</p>
          )}
        </PhonePreview>
      </div>
      {ConfirmDialog}
    </section>
  );
}
