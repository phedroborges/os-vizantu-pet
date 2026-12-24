"use client";
import { useMemo, useSyncExternalStore } from "react";
import { AdminShell } from "@/components/admin-shell";
import { AiChat } from "@/components/ai-chat";
import { VzLoading } from "@/components/vz/loading";
import { parseChoice, type AiRequest, type AiStatus, type ChatMessage } from "@/lib/ai/chat";
import { jsonBody } from "@/lib/send-request";
import { demoMe, demoOffice } from "../demo-settings";

// O sistema é o de exemplo. A resposta é de verdade: vem do Claude deste
// computador, com o login do dono. Por isso a visão da equipe só mostra a tela.
const ANSWER = "/design-system/os/ia/responder";
const KEEP = 1_000;
const subscribe = () => () => {};
const read = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sem espaço: a conversa segue só na tela */ } };
const send = (input: AiRequest, signal: AbortSignal) => fetch(ANSWER, { ...jsonBody("POST", input), signal });
const ownerStatus = async (): Promise<AiStatus> => (await fetch(ANSWER, { cache: "no-store" })).json();
const teamStatus = async (): Promise<AiStatus> => ({ ready: false, problem: "equipe" });

/** `team`: como a Cynthia, da social media, vê. */
export function DemoAi({ team }: { team: boolean }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  return ready ? <Ready key={String(team)} id={team ? "m1" : "m4"} /> : <VzLoading label="Abrindo prévia…" />;
}

function Ready({ id }: { id: string }) {
  const user = useMemo(() => demoMe(id), [id]);
  const [chat, choice] = [`vizantu-ia-chat-${id}`, `vizantu-ia-modelo-${id}`];
  return (
    <AdminShell active="ia" user={user} preview>
      <AiChat office={() => demoOffice(id)} base="/design-system/os" messages={read<ChatMessage[]>(chat, [])} save={(messages) => write(chat, messages.slice(-KEEP))} choice={parseChoice(read(choice, null))} saveChoice={(next) => write(choice, next)} send={send} status={id === "m4" ? ownerStatus : teamStatus} />
    </AdminShell>
  );
}
