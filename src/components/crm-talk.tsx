"use client";
// Uma conversa aberta: as mensagens, o campo de escrever e tudo o que sai dele.
import { ArrowDown, ArrowUp, CalendarClock, Camera, ChevronLeft, FileText, History, Images, MessageSquareText, Mic, Paperclip, Pencil, Plus, Search, SendHorizontal, Smile, StickyNote, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { useCrm } from "@/components/crm-context";
import { DayPick, HourPick, nextDays, Shell } from "@/components/crm-dialogs";
import { authorName, Bubble, Outgoing, Quote, seconds } from "@/components/crm-message";
import { dayWord, Field, moment, momentFull } from "@/components/crm-parts";
import { InlineNotes } from "@/components/project-controls";
import { foldText, MenuTitle } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { VzLoading } from "@/components/vz/loading";
import { contactTitle } from "@/lib/crm/figures";
import { KIND_LABEL } from "@/lib/crm/message";
import { webmToOgg } from "@/lib/crm/ogg";
import type { CrmDeal, CrmMessage, CrmReply, CrmScheduled } from "@/lib/crm/types";
import { isoDateInSaoPaulo } from "@/lib/dates";
import { holdVersion } from "@/lib/new-version";
import { addDays } from "@/lib/plan-schedule";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody } from "@/lib/send-request";

export const EVERY = 7000;
/** Repete enquanto a aba está na frente. */
export function usePolling(run: () => void, every = EVERY) {
  useEffect(() => {
    const timer = window.setInterval(() => document.visibilityState === "visible" && run(), every);
    return () => window.clearInterval(timer);
  }, [run, every]);
}

type Page = { messages: CrmMessage[]; more: boolean; scheduled: CrmScheduled[] };
type Out = { key: string; text: string; reply: CrmMessage | null; file?: File; seconds?: number; preview?: string; failed: string | null };
// O que ficou escrito em cada conversa não se perde ao trocar de uma para outra.
const drafts = new Map<string, string>();
// A mensagem que está saindo, ou que não saiu, também: ela espera a pessoa voltar.
const outbox = new Map<string, Out[]>();
const watching = new Set<() => void>();
const EMPTY: Out[] = [];
const watch = (run: () => void) => { watching.add(run); return () => void watching.delete(run); };
function changeOut(chatId: string, change: (current: Out[]) => Out[]) {
  const next = change(outbox.get(chatId) ?? EMPTY);
  if (next.length) outbox.set(chatId, next);
  else outbox.delete(chatId);
  // Só existe nesta aba: o sistema não se atualiza sozinho por cima.
  holdVersion(`saida:${chatId}`, next.length > 0);
  watching.forEach((run) => run());
}
const MAX = 25 * 1024 * 1024;

export function ChatPane({ chatId, name, group, deal, unread = 0, replies, changed, head, tail, small = false }: {
  chatId: string; name: string; /** Conversa de grupo: cada balão diz quem escreveu. */ group?: boolean; deal?: CrmDeal; unread?: number; replies: CrmReply[]; changed?: () => void;
  /** O topo da conversa. Sem ele, a conversa está dentro da ficha do lead. */
  head?: ReactNode; tail?: ReactNode;
  /** Na janelinha do canto: sem busca nem arquivos, e pronta para escrever. */
  small?: boolean;
}) {
  const { request, link, members, files, act, say, schedule, today } = useCrm();
  const canSend = Boolean(link?.configured);
  const [messages, setMessages] = useState<CrmMessage[] | null>(null);
  const [scheduled, setScheduled] = useState<CrmScheduled[]>([]);
  const [more, setMore] = useState(false);
  /** Parado em um trecho antigo: a atualização espera a pessoa voltar. */
  const [past, setPast] = useState(false);
  const [draft, setDraftState] = useState(() => drafts.get(chatId) ?? "");
  const [note, setNote] = useState(false);
  const [reply, setReply] = useState<CrmMessage | null>(null);
  const [editing, setEditing] = useState<CrmMessage | null>(null);
  const out = useSyncExternalStore(watch, () => outbox.get(chatId) ?? EMPTY, () => EMPTY);
  const setOut = (change: (current: Out[]) => Out[]) => changeOut(chatId, change);
  const [busy, setBusy] = useState<"" | "historico" | "antes" | "nota">("");
  const [problem, setProblem] = useState("");
  const [picked, setPicked] = useState<File[]>([]);
  const [viewing, setViewing] = useState<CrmMessage | null>(null);
  const [planning, setPlanning] = useState<CrmScheduled | "nova" | null>(null);
  const [managing, setManaging] = useState(false);
  const [side, setSide] = useState<"" | "busca" | "arquivos">("");
  const [away, setAway] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [flash, setFlash] = useState("");
  const [divider, setDivider] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastSeen = useRef<string | null>(null);
  const [waiting] = useState(unread);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const { confirm, ConfirmDialog } = useConfirm();
  const url = `/api/crm/conversas/${chatId}`;
  const setDraft = (text: string) => { setDraftState(text); if (!editing && !note) { drafts.set(chatId, text); holdVersion(`rascunho:${chatId}`, Boolean(text.trim())); } };
  const focus = () => requestAnimationFrame(() => field.current?.querySelector("textarea")?.focus());
  const seen = useRef(changed);
  useEffect(() => { seen.current = changed; });
  // No celular o teclado só sobe quando a pessoa toca no campo.
  useEffect(() => { if (small && canSend && window.matchMedia("(hover: hover)").matches) field.current?.querySelector("textarea")?.focus({ preventScroll: true }); }, [small, canSend]);

  const load = useCallback(async () => {
    try {
      const response = await request(url);
      if (!response.ok) return setProblem(await responseError(response, "abrir a conversa"));
      const next: Page = await response.json();
      setProblem("");
      setScheduled(next.scheduled);
      // As mais antigas que a pessoa já abriu continuam na tela.
      setMessages((current) => {
        const start = next.messages[0]?.sentAt ?? "";
        const older = (current ?? []).filter((item) => item.sentAt < start);
        if (!older.length) setMore(next.more);
        return [...older, ...next.messages];
      });
      const theirs = next.messages.filter((item) => !item.mine);
      const last = theirs.at(-1)?.id ?? "";
      if (lastSeen.current === null && waiting) setDivider(theirs.at(-Math.min(waiting, theirs.length))?.id ?? "");
      if (last !== lastSeen.current && document.visibilityState === "visible") {
        lastSeen.current = last;
        // Os outros lugares que contam as não lidas (cartão do funil, aba) baixam junto.
        void request(url, jsonBody("POST", { action: "lida" })).then(() => seen.current?.()).catch(() => undefined);
      }
    } catch { setProblem(networkError("abrir a conversa")); }
  }, [request, url, waiting]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca a conversa ao abrir
  useEffect(() => { void load(); }, [load]);
  // Saiu enquanto a pessoa estava em outra conversa: a mensagem guardada entra no lugar.
  const leaving = useRef(out.length);
  useEffect(() => { if (out.length < leaving.current) void load(); leaving.current = out.length; }, [out.length, load]);
  // Arquivo escolhido só existe nesta tela.
  const pending = picked.length > 0;
  useEffect(() => { holdVersion(`conversa:${chatId}`, pending); return () => holdVersion(`conversa:${chatId}`, false); }, [chatId, pending]);
  const tick = useCallback(() => { if (!past) void load(); }, [load, past]);
  usePolling(tick);
  // Foto e vídeo só ganham altura depois de carregar: a conversa continua no fim.
  const settle = useCallback(() => { if (stick.current && !past && box.current) box.current.scrollTop = box.current.scrollHeight; }, [past]);
  useLayoutEffect(settle, [settle, messages, out, scheduled.length]);
  // A letra chega, a lista de agendadas abre, o campo cresce: tudo isso empurra o fim para baixo.
  useEffect(() => {
    const area = box.current;
    if (!area || typeof ResizeObserver === "undefined") return;
    const sizes = new ResizeObserver(settle);
    for (const item of [area, ...area.children]) sizes.observe(item);
    return () => sizes.disconnect();
  }, [settle, messages, out]);
  const height = useRef(0);

  const post = useCallback(async (body: Record<string, unknown>, action: string): Promise<{ error?: string; [key: string]: unknown }> => {
    try {
      const response = await request(url, jsonBody("POST", body));
      return response.ok ? await response.json() : { error: await responseError(response, action) };
    } catch { return { error: networkError(action) }; }
  }, [request, url]);
  const change = async (body: Record<string, unknown>, action: string) => { const { error } = await post(body, action); setProblem(error ?? ""); await load(); if (!error) changed?.(); return !error; };

  // ---------- Enviar ----------
  /** Aparece na hora e sai em ordem, uma de cada vez. */
  function dispatch(item: Out) {
    stick.current = true;
    setOut((current) => [...current.filter((other) => other.key !== item.key), { ...item, failed: null }]);
    holdVersion(item.key, true);
    queue.current = queue.current.then(async () => {
      let error: string | undefined;
      if (item.file) {
        const form = new FormData();
        form.set("file", item.file);
        if (item.text) form.set("caption", item.text);
        if (item.reply) form.set("replyTo", item.reply.id);
        if (item.seconds) { form.set("seconds", String(item.seconds)); form.set("voice", "1"); }
        try {
          const response = await request(`${url}/arquivo`, { method: "POST", body: form });
          if (!response.ok) error = await responseError(response, "enviar o arquivo");
        } catch { error = networkError("enviar o arquivo"); }
      } else error = (await post({ action: "enviar", text: item.text, ...(item.reply ? { replyTo: item.reply.id } : {}) }, "enviar a mensagem")).error;
      holdVersion(item.key, false);
      if (error) return setOut((current) => current.map((other) => (other.key === item.key ? { ...other, failed: error! } : other)));
      await load();
      if (item.preview) URL.revokeObjectURL(item.preview);
      setOut((current) => current.filter((other) => other.key !== item.key));
      changed?.();
    });
  }
  async function submit() {
    const text = draft.trim();
    if (!text) return;
    if (editing) {
      const target = editing;
      if (text === target.text || (await change({ action: "editar", messageId: target.id, text }, "editar a mensagem"))) { setEditing(null); setDraftState(drafts.get(chatId) ?? ""); }
      return;
    }
    if (note) {
      if (busy) return;
      setBusy("nota");
      stick.current = true;
      if (await change({ action: "nota", text }, "guardar a nota")) { setDraftState(drafts.get(chatId) ?? ""); setNote(false); }
      return setBusy("");
    }
    if (!canSend) return;
    if (past) await latest();
    dispatch({ key: crypto.randomUUID(), text, reply, failed: null });
    setDraft("");
    setReply(null);
    setDivider("");
  }
  function pick(list: Iterable<File>) {
    const all = [...list];
    const fit = all.filter((file) => file.size && file.size <= MAX);
    if (fit.length < all.length) say("Arquivo vazio ou maior que 25 MB ficou de fora");
    if (fit.length) setPicked(fit.slice(0, 10));
  }

  // ---------- Andar pela conversa ----------
  async function before() {
    if (!messages?.length) return;
    setBusy("antes");
    stick.current = false;
    const height = box.current?.scrollHeight ?? 0;
    try {
      const response = await request(`${url}?antes=${encodeURIComponent(messages[0].sentAt)}`);
      if (response.ok) {
        const next: Page = await response.json();
        setMessages([...next.messages, ...messages]);
        setMore(next.more);
        requestAnimationFrame(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight - height; });
      } else setProblem(await responseError(response, "abrir as mensagens antigas"));
    } catch { setProblem(networkError("abrir as mensagens antigas")); }
    setBusy("");
  }
  async function latest() { stick.current = true; setPast(false); setMessages(null); await load(); }
  const show = (id: string) => requestAnimationFrame(() => { box.current?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center" }); setFlash(id); window.setTimeout(() => setFlash(""), 1600); });
  async function jump(found: { id: string; sentAt: string }) {
    stick.current = false;
    if (messages?.some((item) => item.id === found.id)) return show(found.id);
    try {
      const response = await request(`${url}?antes=${encodeURIComponent(new Date(Date.parse(found.sentAt) + 1000).toISOString())}`);
      if (!response.ok) return setProblem(await responseError(response, "abrir a mensagem"));
      const next: Page = await response.json();
      setPast(true);
      setMessages(next.messages);
      setMore(next.more);
      show(found.id);
    } catch { setProblem(networkError("abrir a mensagem")); }
  }
  async function history() {
    setBusy("historico");
    const result = await post({ action: "historico" }, "trazer as mensagens antigas");
    if (result.error) setProblem(result.error);
    else { say(result.added ? `${result.added} mensagens trazidas do celular` : "Nada novo para trazer. Se o celular estiver sem internet, tente depois"); await load(); changed?.(); }
    setBusy("");
  }

  // No grupo a outra parte é quem escreveu cada mensagem; fora dele, sempre a mesma pessoa.
  const writer = (message: CrmMessage) => (message.mine ? "Você" : group ? authorName(message) : name);
  /** Os nomes que já apareceram: servem para a citação e para as menções, que chegam como @número. */
  const people = useMemo(() => new Map(group ? (messages ?? []).flatMap((item) => (item.authorName ? [item.authorJid?.split("@")[0], item.authorPhone].flatMap((key) => (key ? [[key, item.authorName!] as const] : [])) : [])) : []), [group, messages]);
  const named = (message: CrmMessage): CrmMessage => (people.size && message.text.includes("@") ? { ...message, text: message.text.replace(/@(\d{6,})/g, (all, id: string) => (people.has(id) ? `@${people.get(id)}` : all)) } : message);
  const byWa = useMemo(() => new Map((messages ?? []).map((item) => [item.waId, item])), [messages]);
  const nameOf = (id: string | null) => members.find((member) => member.id === id)?.name.split(" ")[0];
  const fill = (text: string) => text.replaceAll("{nome}", group ? "pessoal" : (deal?.contact.name ?? name).split(" ")[0]).replaceAll("{negocio}", deal ? contactTitle(deal.contact) : name);
  const slash = !editing && /^\/\S*$/.test(draft) ? foldText(draft.slice(1)) : null;
  const quick = slash === null ? [] : replies.filter((item) => foldText(item.title).includes(slash)).slice(0, 6);
  const use = (item: CrmReply) => { setDraft(fill(item.text)); setNote(false); focus(); };
  // eslint-disable-next-line react-hooks/purity -- o WhatsApp só deixa editar por 15 minutos
  const now = Date.now();

  return (
    <div className="crm-chat" data-dropping={dropping} onDragOver={(event) => { if (canSend && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDropping(true); } }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false); }}
      onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); setDropping(false); if (canSend) pick(event.dataTransfer.files); }}>
      <header className="crm-chathead" data-inner={!head}>
        {head}
        <span>
          {small ? null : <>
            <button type="button" className="crm-icon" aria-label="Buscar na conversa" title="Buscar na conversa" aria-pressed={side === "busca"} onClick={() => setSide(side === "busca" ? "" : "busca")}><Search size={18} /></button>
            <button type="button" className="crm-icon" aria-label="Fotos e arquivos" title="Fotos e arquivos" aria-pressed={side === "arquivos"} onClick={() => setSide(side === "arquivos" ? "" : "arquivos")}><Images size={18} /></button>
          </>}
          {tail}
        </span>
      </header>
      {side ? <Finder key={side} kind={side} url={url} close={() => setSide("")} jump={(message) => { setSide(""); void jump(message); }} view={setViewing} writer={writer} /> : null}

      <div className="crm-stage">
      <div className="crm-messages" ref={box} tabIndex={0} aria-label="Mensagens" onLoadCapture={settle} onLoadedMetadataCapture={settle} onScroll={(event) => { const el = event.currentTarget; const gap = el.scrollHeight - el.scrollTop - el.clientHeight; /* Só quem sobe a tela solta o fim; a conversa crescer não conta. */ if (gap < 60) stick.current = true; else if (el.scrollTop < height.current) stick.current = false; height.current = el.scrollTop; setAway(gap > 260); }}>
        {messages === null && !problem ? <VzLoading label="Abrindo conversa…" /> : null}
        {messages ? <div className="crm-older">{more ? <button type="button" disabled={Boolean(busy)} onClick={() => void before()}><ArrowUp size={14} /> {busy === "antes" ? "Abrindo…" : "Mensagens anteriores"}</button> : <button type="button" disabled={Boolean(busy) || !canSend} onClick={() => void history()}><History size={14} /> {busy === "historico" ? "Buscando no celular…" : "Trazer mensagens antigas do celular"}</button>}</div> : null}
        {messages?.length === 0 && !out.length ? <p className="crm-daymark"><span>Nenhuma mensagem guardada ainda</span></p> : null}
        {messages?.map((message, index) => {
          const day = isoDateInSaoPaulo(Date.parse(message.sentAt));
          const last = messages[index - 1];
          const newDay = !last || isoDateInSaoPaulo(Date.parse(last.sentAt)) !== day;
          const quoted = message.quoted ? byWa.get(message.quoted.wa_id) : undefined;
          const canEdit = canSend && message.mine && message.kind === "texto" && now - Date.parse(message.sentAt) < 14 * 60_000;
          return (
            <div key={message.id} className="crm-row" data-id={message.id} data-flash={flash === message.id}>
              {newDay ? <p className="crm-daymark"><span>{dayWord(day, today)}</span></p> : null}
              {divider === message.id ? <p className="crm-daymark" data-unread><span>{waiting === 1 ? "1 mensagem não lida" : `${waiting} mensagens não lidas`}</span></p> : null}
              <Bubble message={canEdit ? message : named(message)} group={group} name={quoted ? writer(quoted) : group ? people.get(message.quoted?.author?.split("@")[0] ?? "") ?? "Participante" : name} quotedMine={quoted?.mine} who={message.mine || message.kind === "nota" ? nameOf(message.memberId) : undefined}
                first={newDay || last.mine !== message.mine || (group && last.authorJid !== message.authorJid) || (last.kind === "nota") !== (message.kind === "nota")} canEdit={canEdit}
                on={{
                  view: setViewing, reply: (item) => { setReply(item); setNote(false); setEditing(null); focus(); }, react: (item, emoji) => { setMessages((current) => current?.map((other) => (other.id === item.id ? { ...other, reactions: { ...other.reactions, me: emoji || undefined } } : other)) ?? null); void change({ action: "reagir", messageId: item.id, emoji }, "reagir"); },
                  edit: (item) => { setEditing(item); setReply(null); setNote(false); setDraftState(item.text); focus(); }, jump: (waId) => { const target = byWa.get(waId); if (target) void jump(target); else say("Essa mensagem é mais antiga. Abra as anteriores"); },
                  remove: async (item) => { const isNote = item.kind === "nota"; if (await confirm({ title: isNote ? "Apagar nota?" : "Apagar para todos?", message: isNote ? "Ela some para toda a equipe." : group ? "O grupo inteiro deixa de ver esta mensagem." : `${name} deixa de ver esta mensagem.`, confirmLabel: "Apagar", danger: true })) await change({ action: isNote ? "apagarNota" : "apagar", messageId: item.id }, "apagar"); },
                  ...(deal ? { note: async (text: string) => { const { error } = await act({ action: "nota", dealId: deal.id, text }); say(error ?? "Guardado nas anotações do lead"); }, task: (text: string) => schedule(deal, undefined, text.replace(/\s+/g, " ").slice(0, 160)) } : {}),
                }} />
            </div>
          );
        })}
        {out.map((item) => (
          <div className="crm-row" key={item.key}>
            <Outgoing failed={item.failed} retry={() => dispatch(item)} drop={() => setOut((current) => current.filter((other) => other.key !== item.key))}>
              {item.reply ? <Quote mine={item.reply.mine} who={writer(item.reply)} kind={item.reply.kind} text={item.reply.text} /> : null}
              {/* eslint-disable-next-line @next/next/no-img-element -- prévia local do que está saindo */}
              {item.preview ? <img src={item.preview} alt="" /> : item.file ? <span className="crm-media">{item.seconds ? <><Mic size={16} /> Áudio de {seconds(item.seconds)}</> : <><FileText size={16} /> {item.file.name}</>}</span> : null}
              {item.text ? <p>{item.text}</p> : null}
            </Outgoing>
          </div>
        ))}
      </div>
      {away || past ? <button type="button" className="crm-down" aria-label="Ir para a última mensagem" title="Ir para a última mensagem" onClick={() => { if (past) void latest(); else box.current?.scrollTo({ top: box.current.scrollHeight }); }}><ArrowDown size={18} /></button> : null}
      {dropping ? <div className="crm-dropzone"><Paperclip size={26} /> Solte para enviar</div> : null}
      </div>
      {problem ? <p className="crm-problem" role="alert">{problem}<button type="button" aria-label="Fechar aviso" onClick={() => setProblem("")}><X size={14} /></button></p> : null}

      {scheduled.length ? (
        <ul className="crm-planned" aria-label="Mensagens agendadas">
          {scheduled.map((item) => (
            <li key={item.id} data-failed={item.state === "falhou"}><CalendarClock size={16} /><span><b>{item.state === "falhou" ? `Não saiu. ${item.problem ?? ""}` : item.state === "enviando" ? "Saindo agora" : `Sai ${momentFull(item.sendAt, today)}`}{item.state === "agendada" && item.unlessReply ? <em>{group ? " · se ninguém escrever antes" : " · se não responder antes"}</em> : null}</b><small>{item.text}</small></span>
              {item.state === "enviando" ? null : <><button type="button" className="crm-icon" aria-label="Mudar mensagem agendada" title="Mudar" onClick={() => setPlanning(item)}><Pencil size={15} /></button><button type="button" className="crm-icon" aria-label="Cancelar mensagem agendada" title="Cancelar" onClick={() => void change({ action: "cancelarAgendada", scheduledId: item.id }, "cancelar")}><Trash2 size={15} /></button></>}</li>
          ))}
        </ul>
      ) : null}
      {quick.length || (slash !== null && !replies.length) ? <div className="crm-slash" role="group" aria-label="Respostas prontas">{quick.map((item) => <button type="button" key={item.id} onClick={() => use(item)}><b>{item.title}</b><small>{fill(item.text)}</small></button>)}{quick.length ? null : <button type="button" onClick={() => { setDraft(""); setManaging(true); }}><b>Criar a primeira resposta pronta</b><small>Depois é só digitar / e escolher</small></button>}</div> : null}
      {reply || editing ? <div className="crm-replying">{editing ? <span className="crm-quote" data-mine><b>Editando</b><span>{editing.text}</span></span> : <Quote mine={reply!.mine} who={writer(reply!)} kind={reply!.kind} text={reply!.text} />}<button type="button" className="crm-icon" aria-label="Cancelar" onClick={() => { if (editing) setDraftState(drafts.get(chatId) ?? ""); setEditing(null); setReply(null); }}><X size={17} /></button></div> : null}

      <Composer field={field} draft={draft} setDraft={setDraft} note={note} setNote={(on) => { setNote(on); setReply(null); setEditing(null); setDraftState(on ? "" : drafts.get(chatId) ?? ""); focus(); }} canSend={canSend} editing={Boolean(editing)} busy={busy === "nota"} submit={() => void submit()} pick={pick}
        voice={(file, length) => { dispatch({ key: crypto.randomUUID(), text: "", reply, file, seconds: length, failed: null }); setReply(null); }} plan={() => setPlanning("nova")} replies={replies} use={use} manage={() => setManaging(true)} fail={setProblem} />

      {picked.length ? <FilesDialog files={picked} name={name} close={() => setPicked([])} send={(caption) => { picked.forEach((file, index) => dispatch({ key: crypto.randomUUID(), text: index ? "" : caption, reply: index ? null : reply, file, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined, failed: null })); setPicked([]); setReply(null); }} /> : null}
      {planning ? <PlanDialog name={name} group={group} item={planning === "nova" ? undefined : planning} text={note ? "" : draft} close={() => setPlanning(null)} save={async (body) => { const { error } = await post({ action: "agendar", ...body }, "agendar"); if (error) return error; if (planning === "nova" && !note) setDraft(""); setPlanning(null); await load(); changed?.(); }} /> : null}
      {managing ? <RepliesDialog replies={replies} text={note || editing ? "" : draft} close={() => setManaging(false)} changed={() => changed?.()} /> : null}
      <Dialog open={Boolean(viewing)} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="os-create crm-viewer">{viewing ? <><DialogTitle>{writer(viewing)} · {moment(viewing.sentAt, today)}</DialogTitle>
          {/* eslint-disable-next-line @next/next/no-img-element -- vem do WhatsApp, sem tamanho conhecido */}
          <img src={files.media(viewing.id)} alt={viewing.text || "Foto"} /><footer><span>{viewing.text}</span><a className="pc-manage" href={files.media(viewing.id, true)} target="_blank" rel="noopener">Baixar</a></footer></> : null}</DialogContent>
      </Dialog>
      {ConfirmDialog}
    </div>
  );
}

// ---------- Escrever ----------

const EMOJI = "😀 😁 😂 🤣 😊 😍 🥰 😘 😉 😎 🤗 🤔 😅 😬 🙄 😴 😢 😭 😡 😱 👍 👎 👏 🙌 🙏 🤝 💪 👋 👌 ✌️ 🤞 👉 ❤️ 💜 💛 💚 💙 🔥 ⭐ ✨ 🎉 🎁 🏆 ✅ ❌ ⚠️ ⏰ 📅 📍 📞 💬 📎 💰 📈 🚀 🐶 🐱 🐾 🦴 🐰 🐦 🐠 🛁 ✂️ 🩺 💉 🏥 🏠".split(" ");
function Composer({ field, draft, setDraft, note, setNote, canSend, editing, busy, submit, pick, voice, plan, replies, use, manage, fail }: {
  field: React.RefObject<HTMLDivElement | null>; draft: string; setDraft: (text: string) => void; note: boolean; setNote: (on: boolean) => void; canSend: boolean; editing: boolean; busy: boolean; submit: () => void; pick: (files: Iterable<File>) => void;
  voice: (file: File, seconds: number) => void; plan: () => void; replies: CrmReply[]; use: (reply: CrmReply) => void; manage: () => void; fail: (text: string) => void;
}) {
  const [menu, setMenu] = useState<"" | "mais" | "prontas" | "emoji">("");
  const photos = useRef<HTMLInputElement>(null);
  const papers = useRef<HTMLInputElement>(null);
  const recorder = useRecorder(voice, fail);
  const text = () => field.current?.querySelector("textarea");
  function insert(emoji: string) {
    const area = text();
    const [from, to] = [area?.selectionStart ?? draft.length, area?.selectionEnd ?? draft.length];
    setDraft(draft.slice(0, from) + emoji + draft.slice(to));
    requestAnimationFrame(() => area?.setSelectionRange(from + emoji.length, from + emoji.length));
  }
  const choose = (input: React.RefObject<HTMLInputElement | null>) => { setMenu(""); input.current?.click(); };
  const taken = (event: React.ChangeEvent<HTMLInputElement>) => { pick(event.target.files ?? []); event.target.value = ""; };
  if (recorder.seconds !== null) return (
    <div className="crm-composer" data-recording><button type="button" className="crm-round" aria-label="Descartar áudio" title="Descartar" onClick={recorder.cancel}><Trash2 size={19} /></button><p role="status"><i /> Gravando {seconds(recorder.seconds)}</p><button type="button" className="crm-send" aria-label="Enviar áudio" title="Enviar áudio" onClick={recorder.finish}><SendHorizontal size={19} /></button></div>
  );
  return (
    <form className="crm-composer" data-note={note} onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <input ref={photos} type="file" accept="image/*,video/mp4" multiple hidden onChange={taken} /><input ref={papers} type="file" multiple hidden onChange={taken} />
      {note ? <button type="button" className="crm-round" aria-label="Voltar para mensagem" title="Voltar para mensagem" onClick={() => setNote(false)}><ChevronLeft size={20} /></button> : (
        <Popover open={menu === "mais" || menu === "prontas"} onOpenChange={(open) => setMenu(open ? "mais" : "")}>
          <PopoverTrigger className="crm-round" aria-label="Anexar, agendar e mais" title="Anexar, agendar e mais" disabled={editing} data-open={menu === "mais"}><Plus size={21} /></PopoverTrigger>
          <PopoverContent align="start" side="top" sideOffset={10} className="choice-popup crm-attach !p-0 !gap-0">
            {menu === "prontas" ? (
              <><MenuTitle title="Respostas prontas" close={() => setMenu("")} /><div className="crm-readylist">{replies.map((item) => <button type="button" key={item.id} onClick={() => { setMenu(""); use(item); }}><b>{item.title}</b><small>{item.text}</small></button>)}{replies.length ? null : <p>Guarde aqui o que você escreve toda hora: preço, endereço, primeiro contato.</p>}<button type="button" className="pl-text" onClick={() => { setMenu(""); manage(); }}><Pencil size={14} /> Criar ou mudar</button></div></>
            ) : (
              <>
                <button type="button" disabled={!canSend} onClick={() => choose(photos)}><span className="crm-mark" data-look="blue"><Camera size={17} /></span>Fotos e vídeos</button>
                <button type="button" disabled={!canSend} onClick={() => choose(papers)}><span className="crm-mark" data-look="violet"><FileText size={17} /></span>Documento</button>
                <button type="button" onClick={() => setMenu("prontas")}><span className="crm-mark" data-look="orange"><MessageSquareText size={17} /></span>Resposta pronta</button>
                <button type="button" disabled={!canSend} onClick={() => { setMenu(""); plan(); }}><span className="crm-mark" data-look="teal"><CalendarClock size={17} /></span>Agendar mensagem</button>
                <button type="button" onClick={() => { setMenu(""); setNote(true); }}><span className="crm-mark" data-look="amber"><StickyNote size={17} /></span>Nota interna</button>
              </>
            )}
          </PopoverContent>
        </Popover>
      )}
      <div className="crm-field" ref={field}>
        <Popover open={menu === "emoji"} onOpenChange={(open) => setMenu(open ? "emoji" : "")}>
          <PopoverTrigger className="crm-round" aria-label="Emojis" title="Emojis"><Smile size={21} /></PopoverTrigger>
          <PopoverContent align="start" side="top" sideOffset={12} className="choice-popup crm-emojis !p-0 !gap-0"><div>{EMOJI.map((emoji) => <button type="button" key={emoji} aria-label={emoji} onClick={() => insert(emoji)}>{emoji}</button>)}</div></PopoverContent>
        </Popover>
        <InlineNotes aria-label={note ? "Nota interna" : "Mensagem"} placeholder={note ? "Nota interna. Só a equipe vê" : canSend ? "Digite uma mensagem" : "O WhatsApp não está ligado"} disabled={!note && !canSend} maxLength={4000} value={draft} onChange={(event) => setDraft(event.target.value)}
          onPaste={(event) => { const images = [...event.clipboardData.files]; if (images.length && canSend && !note) { event.preventDefault(); pick(images); } }}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia("(hover: hover)").matches) { event.preventDefault(); submit(); } }} />
      </div>
      {draft.trim() || note || editing ? <button type="submit" className="crm-send" aria-label={note ? "Guardar nota" : editing ? "Salvar edição" : "Enviar"} title={note ? "Guardar nota" : "Enviar"} disabled={!draft.trim() || busy || (!note && !canSend)}><SendHorizontal size={19} /></button>
        : <button type="button" className="crm-send" aria-label="Gravar áudio" title="Gravar áudio" disabled={!canSend} onClick={() => void recorder.start()}><Mic size={20} /></button>}
    </form>
  );
}
function useRecorder(done: (file: File, seconds: number) => void, fail: (text: string) => void) {
  const [length, setLength] = useState<number | null>(null);
  const live = useRef<{ recorder: MediaRecorder; keep: boolean; timer: number } | null>(null);
  const finish = useRef(done);
  useEffect(() => { finish.current = done; });
  const stop = (keep: boolean) => { const now = live.current; if (!now) return; now.keep = keep; if (now.recorder.state !== "inactive") now.recorder.stop(); };
  // Trocar de conversa no meio da gravação não pode deixar o microfone aberto.
  useEffect(() => () => stop(false), []);
  async function start() {
    if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") return fail("Este navegador não grava áudio.");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); }
    catch { return fail("Não consegui usar o microfone. Confira a permissão do navegador."); }
    const type = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4"].find((item) => MediaRecorder.isTypeSupported(item));
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const parts: Blob[] = [];
    const from = Date.now();
    recorder.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      const now = live.current;
      live.current = null;
      if (now) window.clearInterval(now.timer);
      setLength(null);
      if (!now?.keep) return;
      const total = Math.max(1, Math.round((Date.now() - from) / 1000));
      const mime = recorder.mimeType.split(";")[0] || "audio/webm";
      const blob = new Blob(parts, { type: mime });
      if (!blob.size) return fail("A gravação ficou vazia. Grave de novo.");
      if (mime !== "audio/webm") return finish.current(new File([blob], mime === "audio/ogg" ? "audio.ogg" : "audio.m4a", { type: mime }), total);
      // O Chrome grava em WebM e o WhatsApp só toca Ogg: troca a embalagem aqui, sem perder qualidade.
      const ogg = webmToOgg(new Uint8Array(await blob.arrayBuffer()));
      if (ogg) finish.current(new File([ogg], "audio.ogg", { type: "audio/ogg" }), total); else fail("Não foi possível preparar o áudio. Grave de novo.");
    };
    live.current = { recorder, keep: false, timer: window.setInterval(() => setLength(Math.floor((Date.now() - from) / 1000)), 500) };
    recorder.start();
    setLength(0);
  }
  return { seconds: length, start, finish: () => stop(true), cancel: () => stop(false) };
}

// ---------- Janelas ----------

function FilesDialog({ files, name, close, send }: { files: File[]; name: string; close: () => void; send: (caption: string) => void }) {
  const [caption, setCaption] = useState("");
  const [shown, setShown] = useState<{ file: File; url: string | null }[]>([]);
  useEffect(() => {
    const list = files.map((file) => ({ file, url: /^(image|video)\//.test(file.type) ? URL.createObjectURL(file) : null }));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- endereço temporário criado e liberado junto
    setShown(list);
    return () => list.forEach(({ url }) => url && URL.revokeObjectURL(url));
  }, [files]);
  return (
    <Shell title={files.length === 1 ? "Enviar arquivo" : `Enviar ${files.length} arquivos`} intro={`Para ${name}`} action="Enviar" close={close} submit={async () => { send(caption.trim()); return undefined; }}>
      <div className="crm-sending" data-one={files.length === 1}>
        {/* eslint-disable-next-line @next/next/no-img-element -- prévia local do arquivo escolhido */}
        {shown.map(({ file, url }) => <figure key={file.name + file.size}>{url && file.type.startsWith("image/") ? <img src={url} alt="" /> : url ? <video src={url} controls /> : <FileText size={34} />}<figcaption>{file.name}</figcaption></figure>)}
      </div>
      <Field label="Legenda (opcional)">{(id) => <textarea id={id} className="mg-writing" rows={2} maxLength={1000} value={caption} onChange={(event) => setCaption(event.target.value)} />}</Field>
    </Shell>
  );
}
function PlanDialog({ name, group, item, text: start, close, save }: { name: string; group?: boolean; item?: CrmScheduled; text: string; close: () => void; save: (body: Record<string, unknown>) => Promise<string | undefined> }) {
  const { today } = useCrm();
  const old = item && item.state !== "falhou" ? item.sendAt : null;
  const [text, setText] = useState(item?.text ?? start);
  const [day, setDay] = useState(old ? isoDateInSaoPaulo(Date.parse(old)) : addDays(today, 1));
  const [time, setTime] = useState(old ? new Date(old).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "09:00");
  const [unlessReply, setUnlessReply] = useState(item?.unlessReply ?? !group);
  return (
    <Shell title={item ? "Mudar mensagem agendada" : "Agendar mensagem"} intro={`Para ${name}`} action={time ? `Agendar para ${dayWord(day, today)}, ${time}` : "Agendar"} close={close} submit={async () => (!text.trim() ? "Escreva a mensagem." : !time ? "Escolha o horário." : save({ scheduledId: item?.id, text, sendAt: new Date(`${day}T${time}:00-03:00`).toISOString(), unlessReply }))}>
      <Field label="Mensagem">{(id) => <textarea id={id} className="mg-writing" rows={4} autoFocus maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} />}</Field>
      <Field label="Dia">{() => <DayPick title="Dia" value={day} choose={setDay} days={nextDays(today)} />}</Field>
      <Field label="Horário">{() => <HourPick value={time} choose={setTime} />}</Field>
      <label className="crm-switch"><input type="checkbox" checked={unlessReply} onChange={(event) => setUnlessReply(event.target.checked)} /><i /><span><b>{group ? "Não enviar se alguém do grupo escrever antes" : "Não enviar se a pessoa responder antes"}</b><small>Evita a mensagem automática no meio da conversa.</small></span></label>
    </Shell>
  );
}
function RepliesDialog({ replies, text, close, changed }: { replies: CrmReply[]; text: string; close: () => void; changed: () => void }) {
  const { act, full } = useCrm();
  const [item, setItem] = useState<Partial<CrmReply>>(text.trim() || !replies.length ? { text: text.startsWith("/") ? "" : text } : {});
  const [open, setOpen] = useState(Boolean(text.trim()) || !replies.length);
  async function submit() {
    if (!open) return void close();
    if (!item.title?.trim()) return "Dê um nome para a resposta.";
    if (!item.text?.trim()) return "Escreva a resposta.";
    const { error } = await act({ action: "resposta", replyId: item.id, title: item.title, text: item.text });
    if (error) return error;
    changed();
    setOpen(false);
  }
  return (
    <Shell title="Respostas prontas" intro="Na conversa, digite / e escolha. {nome} e {negocio} são trocados pelos do lead." action={open ? "Salvar resposta" : "Pronto"} close={close} submit={submit} size={720}>
      {open ? (
        <div className="ct-cells">
          <Field label="Nome" wide>{(id) => <input id={id} className="vz-input" maxLength={40} autoFocus placeholder="Ex.: primeiro contato" value={item.title ?? ""} onChange={(event) => setItem({ ...item, title: event.target.value })} />}</Field>
          <Field label="Resposta" wide>{(id) => <textarea id={id} className="mg-writing" rows={5} maxLength={4000} placeholder="Oi, {nome}! Aqui é da Vizantu Pet…" value={item.text ?? ""} onChange={(event) => setItem({ ...item, text: event.target.value })} />}</Field>
          <div className="crm-quick" data-wide>{["{nome}", "{negocio}"].map((word) => <button type="button" className="crm-pill" data-look="violet" key={word} onClick={() => setItem({ ...item, text: `${item.text ?? ""}${word}` })}><Plus size={12} /><span>{word}</span></button>)}</div>
        </div>
      ) : (
        <ul className="crm-replylist">
          {replies.map((reply) => <li key={reply.id}><span><b>{reply.title}</b><small>{reply.text}</small></span>{full ? <><button type="button" className="crm-icon" aria-label={`Mudar ${reply.title}`} title="Mudar" onClick={() => { setItem(reply); setOpen(true); }}><Pencil size={15} /></button><button type="button" className="crm-icon" aria-label={`Apagar ${reply.title}`} title="Apagar" onClick={async () => { await act({ action: "apagarResposta", replyId: reply.id }); changed(); }}><Trash2 size={15} /></button></> : null}</li>)}
          <li><button type="button" className="pl-text" onClick={() => { setItem({}); setOpen(true); }}><Plus size={15} /> Nova resposta</button></li>
        </ul>
      )}
    </Shell>
  );
}

/** Busca no texto da conversa, ou todas as fotos e arquivos dela. */
function Finder({ kind, url, close, jump, view, writer }: { kind: "busca" | "arquivos"; url: string; close: () => void; jump: (message: CrmMessage) => void; view: (message: CrmMessage) => void; writer: (message: CrmMessage) => string }) {
  const { request, files, today } = useCrm();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ key: string; messages: CrmMessage[] } | null>(null);
  const key = kind === "arquivos" ? "arquivos=1" : query.trim().length > 1 ? `busca=${encodeURIComponent(query.trim())}` : "";
  useEffect(() => {
    if (!key) return;
    let live = true;
    const timer = window.setTimeout(() => request(`${url}?${key}`).then(async (response) => { if (live && response.ok) setFound({ key, messages: (await response.json()).messages.reverse() }); }).catch(() => undefined), kind === "busca" ? 250 : 0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [key, kind, request, url]);
  const list = found?.key === key ? found.messages.filter((item) => item.kind !== "apagada") : null;
  const seen = list?.filter((item) => item.kind === "imagem" || item.kind === "video") ?? [];
  const papers = list?.filter((item) => item.kind === "documento") ?? [];
  return (
    <div className="crm-finder">
      <header>{kind === "busca" ? <label className="pl-search"><Search size={16} /><input type="search" autoFocus aria-label="Buscar na conversa" placeholder="Buscar nesta conversa" value={query} onChange={(event) => setQuery(event.target.value)} /></label> : <strong>Fotos e arquivos</strong>}<button type="button" className="crm-icon" aria-label="Fechar" onClick={close}><X size={17} /></button></header>
      {!key ? null : !list ? <p>Procurando…</p> : !list.length ? <p>{kind === "busca" ? "Nada encontrado." : "Nenhuma foto ou arquivo nesta conversa."}</p> : kind === "busca" ? (
        <ul>{list.map((item) => <li key={item.id}><button type="button" onClick={() => jump(item)}><b>{item.kind === "nota" ? "Nota interna" : writer(item)}<time>{moment(item.sentAt, today)}</time></b><span>{item.text || KIND_LABEL[item.kind]}</span></button></li>)}</ul>
      ) : (
        <div className="crm-gallery">
          {/* eslint-disable-next-line @next/next/no-img-element -- vem do WhatsApp, sem tamanho conhecido */}
          {seen.length ? <div>{seen.map((item) => <button type="button" key={item.id} aria-label={`${KIND_LABEL[item.kind]} de ${moment(item.sentAt, today)}`} onClick={() => (item.kind === "imagem" ? view(item) : jump(item))}>{item.kind === "imagem" ? <img src={files.media(item.id)} alt="" loading="lazy" /> : <video src={files.media(item.id)} preload="metadata" muted />}</button>)}</div> : null}
          {papers.map((item) => <a key={item.id} className="crm-file" href={files.media(item.id, true)} target="_blank" rel="noopener"><i><FileText size={17} /></i><span><b>{item.media?.name || "Documento"}</b><small>{moment(item.sentAt, today)}</small></span></a>)}
        </div>
      )}
    </div>
  );
}

/** A mesma conversa, na janelinha do lead. */
export function LeadChat({ deal, chatId, ...rest }: { deal: CrmDeal; chatId: string; head?: ReactNode; tail?: ReactNode; small?: boolean }) {
  const { request, reload } = useCrm();
  const [replies, setReplies] = useState<CrmReply[]>([]);
  const load = useCallback(() => { request("/api/crm/conversas").then(async (response) => { if (response.ok) setReplies((await response.json()).replies); }).catch(() => undefined); }, [request]);
  useEffect(() => load(), [load]);
  return <ChatPane key={chatId} chatId={chatId} name={contactTitle(deal.contact)} deal={deal} unread={deal.chat?.unread} replies={replies} changed={() => { load(); void reload().catch(() => undefined); }} {...rest} />;
}
