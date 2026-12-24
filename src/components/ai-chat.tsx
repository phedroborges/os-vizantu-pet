"use client";

// O chat com a IA: um só por pessoa, sem escolher cliente nem abrir conversa. O
// que ela precisa saber está no sistema, não em qual conversa foi dito.

import { ArrowUp, ArrowUpRight, ChevronDown, Search, Square, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { renderMarkdownLite } from "@/components/markdown-lite";
import { InlineNotes } from "@/components/project-controls";
import { ChoiceList, foldText, MenuTitle } from "@/components/task-options";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AI_EFFORTS, AI_MODELS, choiceLabel, type AiChoice, type AiEffort, type AiModel, type AiRequest, type AiStatus, type ChatMessage } from "@/lib/ai/chat";
import { openings, type Office, type Piece } from "@/lib/ai/office";
import { runTurn, type Failure } from "@/lib/ai/turn";
import { isoDateInSaoPaulo } from "@/lib/dates";

const PAGE = 30;
const LOGIN_COMMAND = "claude auth login";
const TIPS = "O que você precisa?";

export type AiChatProps = {
  /** Lido na hora de cada pergunta: a resposta vale para o sistema de agora. */
  office: () => Office;
  /** Início dos endereços: vazio no sistema, o da prévia na prévia. */
  base?: string;
  messages: ChatMessage[];
  save: (messages: ChatMessage[]) => void;
  choice: AiChoice;
  saveChoice: (choice: AiChoice) => void;
  send: (input: AiRequest, signal: AbortSignal) => Promise<Response>;
  status: () => Promise<AiStatus>;
};

const dayLabel = (at: string, today: string) => {
  const day = isoDateInSaoPaulo(Date.parse(at));
  if (day === today) return "Hoje";
  if (day === isoDateInSaoPaulo(Date.parse(`${today}T12:00:00-03:00`) - 86_400_000)) return "Ontem";
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }), timeZone: "America/Sao_Paulo" }).format(new Date(at));
};
const pretty = (text: string) => renderMarkdownLite(text.replace(/^#{1,6} /gm, "### ").replace(/^(\s*)[-*] /gm, "$1•  "));
const plain = (text: string) => text.replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/^#{1,6} /gm, "");
const short = (value: number) => (value < 1000 ? String(value) : `${(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`);
const names = (pieces: Pick<Piece, "label">[]) => [...new Set(pieces.map((piece) => piece.label))];

export function AiChat({ office, base = "", messages: initial, save, choice: initialChoice, saveChoice, send, status }: AiChatProps) {
  const [messages, setMessages] = useState(initial);
  const [choice, setChoice] = useState(initialChoice);
  const [text, setText] = useState("");
  const [writing, setWriting] = useState<string>();
  const [opening, setOpening] = useState<string[]>([]);
  const [failure, setFailure] = useState<Failure>();
  const [connection, setConnection] = useState<AiStatus>();
  const [checking, setChecking] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [query, setQuery] = useState<string>();
  const [target, setTarget] = useState("");
  const [now] = useState(office);
  const latest = useRef(initial);
  const stop = useRef<AbortController>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const above = useRef(0);
  const { confirm, ConfirmDialog } = useConfirm();
  const busy = writing !== undefined;
  const visible = messages.slice(-shown);
  const start = useMemo(() => openings(now), [now]);

  const check = useCallback(async () => {
    setChecking(true);
    setConnection(await status().catch(() => undefined));
    setChecking(false);
  }, [status]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void check();
    return () => stop.current?.abort();
  }, [check]);

  // Fica no fim enquanto a pessoa estiver no fim. Subiu para ler, ninguém a puxa de volta.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || query !== undefined) return;
    if (above.current) {
      box.scrollTop += box.scrollHeight - above.current;
      above.current = 0;
    } else if (target) document.getElementById(target)?.scrollIntoView({ block: "center" });
    else if (follow.current) box.scrollTop = messages.length ? box.scrollHeight : 0;
  }, [messages, writing, failure, shown, query, target]);
  // A letra chega depois do texto e muda a altura; o fim continua sendo o fim.
  const hasThread = messages.length > 0 && query === undefined;
  useEffect(() => {
    const box = scroller.current;
    if (!hasThread || !box?.firstElementChild || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => { if (follow.current) box.scrollTop = box.scrollHeight; });
    watch.observe(box.firstElementChild);
    watch.observe(box);
    return () => watch.disconnect();
  }, [hasThread]);

  function store(change: (current: ChatMessage[]) => ChatMessage[]) {
    latest.current = change(latest.current);
    setMessages(latest.current);
    save(latest.current);
  }

  /** `history` já termina na pergunta. */
  async function ask(history: ChatMessage[]) {
    const control = new AbortController();
    const question = history.at(-1)!;
    stop.current = control;
    follow.current = true;
    store(() => history);
    setText("");
    setTarget("");
    setQuery(undefined);
    setFailure(undefined);
    setOpening([]);
    setWriting("");
    const turn = await runTurn({ office: office(), messages: history, choice, send, signal: control.signal, onOpen: (pieces) => setOpening(names(pieces)), onText: setWriting });
    if (latest.current.some((message) => message.id === question.id)) store((current) => {
      const known = current.map((message) => (message.id === question.id ? { ...message, clientIds: turn.clientIds } : message));
      if (!turn.text) return known;
      const opened = turn.pieces.map(({ label, href }) => ({ label, href })).filter((item, index, all) => all.findIndex((other) => other.label === item.label) === index);
      return [...known, { id: crypto.randomUUID(), role: "assistant", text: turn.text, at: new Date().toISOString(), clientIds: turn.clientIds, opened, choice, tokens: turn.tokens, ...(turn.done ? {} : { stopped: true }) }];
    });
    stop.current = null;
    setWriting(undefined);
    setFailure(turn.failure);
    if (turn.failure?.code === "login" || turn.failure?.code === "instalar") setConnection({ ready: false, problem: turn.failure.code });
  }
  const off = connection?.problem === "equipe";
  function submit(words: string) {
    const clean = words.trim();
    if (clean && !busy && !off) void ask([...messages, { id: crypto.randomUUID(), role: "user", text: clean, at: new Date().toISOString(), clientIds: [] }]);
  }
  function retry() {
    const last = messages.findLastIndex((message) => message.role === "user");
    if (last >= 0 && !busy) void ask(messages.slice(0, last + 1));
  }
  function choose(next: AiChoice) {
    setChoice(next);
    saveChoice(next);
  }
  async function clear() {
    if (!(await confirm({ title: "Limpar a conversa?", message: "Todas as mensagens somem e não voltam. O sistema e a base não mudam.", confirmLabel: "Limpar", danger: true }))) return;
    stop.current?.abort();
    setFailure(undefined);
    store(() => []);
  }
  function goTo(id: string) {
    follow.current = false;
    setShown(Math.max(PAGE, messages.length - messages.findIndex((message) => message.id === id) + 4));
    setTarget(`m-${id}`);
    setQuery(undefined);
  }
  const found = query?.trim() ? messages.filter((message) => foldText(message.text).includes(foldText(query))).reverse() : [];
  const firstName = now.me.name.split(" ")[0];

  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page st-page ai-page">
      <header className="ai-top">
        <h1>IA</h1>
        {query !== undefined ? (
          <label className="ai-find"><Search size={16} /><input type="search" autoFocus aria-label="Buscar na conversa" placeholder="Buscar na conversa" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === "Escape" && setQuery(undefined)} /><button type="button" aria-label="Fechar busca" onClick={() => setQuery(undefined)}><X size={16} /></button></label>
        ) : messages.length ? (
          <div><button type="button" aria-label="Buscar na conversa" title="Buscar na conversa" onClick={() => setQuery("")}><Search size={18} /></button><button type="button" aria-label="Limpar conversa" title="Limpar conversa" onClick={() => void clear()}><Trash2 size={17} /></button></div>
        ) : null}
      </header>

      <div className="ai-scroll" ref={scroller} onScroll={(event) => { const box = event.currentTarget; follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80; }}>
        {query !== undefined ? (
          <div className="ai-column ai-found">
            {found.map((message) => <button type="button" key={message.id} onClick={() => goTo(message.id)}><small>{message.role === "user" ? "Você" : "IA"} · {dayLabel(message.at, now.today)}</small><span>{excerpt(message.text, query)}</span></button>)}
            {query.trim() && !found.length ? <p>Nada com “{query.trim()}” nesta conversa.</p> : null}
          </div>
        ) : messages.length ? (
          <div className="ai-column ai-thread" role="log" aria-label="Conversa com a IA">
            {messages.length > shown ? <button type="button" className="ai-more" onClick={() => { above.current = scroller.current!.scrollHeight; setShown(shown + PAGE); }}>Ver mensagens anteriores</button> : null}
            {visible.map((message, index) => {
              const day = dayLabel(message.at, now.today);
              return (
                <div key={message.id} id={`m-${message.id}`} className="ai-item" data-found={target === `m-${message.id}` || undefined}>
                  {index === 0 || dayLabel(visible[index - 1].at, now.today) !== day ? <p className="ai-day">{day}</p> : null}
                  {message.role === "user" ? <p className="ai-me">{message.text}</p> : <Answer message={message} base={base} />}
                </div>
              );
            })}
            {busy ? (
              <article className="ai-answer" aria-busy="true">
                <Mark busy />
                <div>{writing ? <div className="ai-text">{pretty(writing)}</div> : <p className="ai-wait">{opening.length ? `Abrindo ${new Intl.ListFormat("pt-BR").format(opening)}` : "Pensando"}…</p>}</div>
              </article>
            ) : null}
            {failure ? <div className="rl-alert" role="alert"><span>{failure.message}</span><button type="button" onClick={retry}>Tentar de novo</button></div> : null}
          </div>
        ) : (
          <div className="ai-column ai-hello">
            <h2>Oi, {firstName}.<br />O que vamos fazer?</h2>
            <ul>{start.map((idea) => <li key={idea}><button type="button" disabled={off} onClick={() => submit(idea)}><span>{idea.slice(0, idea.lastIndexOf(" ") + 1)}<b>{idea.slice(idea.lastIndexOf(" ") + 1)} <ArrowUpRight size={17} /></b></span></button></li>)}</ul>
          </div>
        )}
      </div>

      <div className="ai-foot">
        {!messages.length && query === undefined ? <i className="ai-dog" aria-hidden="true" /> : null}
        <div className="ai-column">
          {connection && !connection.ready ? <Connect problem={connection.problem} checking={checking} check={check} /> : null}
          <form className="ai-write" onSubmit={(event) => { event.preventDefault(); submit(text); }}>
            <div className="mg-field"><InlineNotes aria-label="Mensagem para a IA" placeholder={TIPS} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(text); } }} /></div>
            <footer>
              <Models choice={choice} choose={choose} />
              {busy
                ? <button key="stop" type="button" className="os-new" aria-label="Parar resposta" onClick={() => stop.current?.abort()}><Square size={13} fill="currentColor" /></button>
                : <button key="send" type="submit" className="os-new" aria-label="Enviar" disabled={!text.trim() || off}><ArrowUp size={18} /></button>}
            </footer>
          </form>
        </div>
      </div>
      {ConfirmDialog}
    </main>
  );
}

function excerpt(text: string, query: string) {
  const flat = plain(text).replace(/^\s*[-*] /gm, "").replace(/\s+/g, " ");
  const at = Math.max(0, foldText(flat).indexOf(foldText(query)) - 50);
  return `${at ? "…" : ""}${flat.slice(at, at + 170)}${flat.length > at + 170 ? "…" : ""}`;
}

const Mark = ({ busy }: { busy?: boolean }) => <span className="ai-mark" data-busy={busy || undefined} aria-hidden="true" />;

function Answer({ message, base }: { message: ChatMessage; base: string }) {
  const { tokens } = message;
  return (
    <article className="ai-answer">
      <Mark />
      <div>
        <div className="ai-text">{pretty(message.text)}</div>
        {message.stopped ? <p className="ai-cut">Resposta incompleta</p> : null}
        <footer>
          <CopyButton label="Copiar" text={() => plain(message.text)} />
          {message.opened?.map((item) => <Link key={item.label} href={base + item.href}>{item.label} <ArrowUpRight size={13} /></Link>)}
          {message.choice ? <small title={tokens ? `${short(tokens.input)} tokens lidos e ${short(tokens.output)} escritos` : undefined}>{choiceLabel(message.choice)}{tokens ? ` · ${short(tokens.input + tokens.output)} tokens` : ""}</small> : null}
        </footer>
      </div>
    </article>
  );
}

function Models({ choice, choose }: { choice: AiChoice; choose: (choice: AiChoice) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="ai-model" title="Trocar modelo">{choiceLabel(choice)} <ChevronDown size={14} /></PopoverTrigger>
      <PopoverContent align="start" side="top" sideOffset={8} className="choice-popup ai-models !p-0 !gap-0">
        <MenuTitle title="Modelo" close={() => setOpen(false)} />
        <ChoiceList title="Modelo" search={false} selected={[choice.model]} options={AI_MODELS.map(({ value, ...item }) => ({ id: value, ...item }))} choose={(model) => choose({ ...choice, model: model as AiModel })} />
        <ChoiceList title="Esforço" search={false} selected={[choice.effort]} options={AI_EFFORTS.map(({ value, ...item }) => ({ id: value, group: "Esforço", ...item }))} choose={(effort) => choose({ ...choice, effort: effort as AiEffort })} />
      </PopoverContent>
    </Popover>
  );
}

function Connect({ problem, checking, check }: { problem?: AiStatus["problem"]; checking: boolean; check: () => Promise<void> }) {
  if (problem === "equipe") return <p className="ai-connect">A IA da equipe ainda não foi conectada.</p>;
  return (
    <div className="ai-connect">
      <span>{problem === "instalar" ? "O Claude Code não está instalado neste computador." : <>O Claude está desconectado. No Terminal: <code>{LOGIN_COMMAND}</code></>}</span>
      {problem === "instalar" ? null : <CopyButton label="Copiar" text={() => LOGIN_COMMAND} />}
      <button type="button" className="pl-text" disabled={checking} onClick={() => void check()}>{checking ? "Conferindo…" : "Já conectei"}</button>
    </div>
  );
}
