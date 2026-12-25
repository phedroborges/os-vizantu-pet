"use client";
// O balão da conversa e o que cabe dentro dele: texto, foto, vídeo, áudio e arquivo.
import { Ban, CalendarPlus, Check, CheckCheck, ChevronDown, Clock, Copy, Download, FileText, MapPin, Pause, Pencil, Play, Reply, RotateCcw, StickyNote, Trash2, UserRound } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { clock } from "@/components/crm-parts";
import { useCrm } from "@/components/crm-context";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { KIND_LABEL } from "@/lib/crm/message";
import { showPhone } from "@/lib/crm/phone";
import type { CrmMessage, MessageKind } from "@/lib/crm/types";

const marked = (text: string) => text.split(/(\*\S(?:[^*\n]*\S)?\*|\b_\S(?:[^_\n]*\S)?_\b|~\S(?:[^~\n]*\S)?~)/g).map((bit, at) => (at % 2 ? (bit[0] === "*" ? <strong key={at}>{bit.slice(1, -1)}</strong> : bit[0] === "_" ? <em key={at}>{bit.slice(1, -1)}</em> : <s key={at}>{bit.slice(1, -1)}</s>) : bit));
/** *negrito*, _itálico_ e ~riscado~ do WhatsApp, e endereço que vira link. */
export function Words({ text }: { text: string }) {
  return text.split(/(https?:\/\/[^\s<>"]+)/g).map((part, index) => (index % 2 ? <a key={index} href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a> : <Fragment key={index}>{marked(part)}</Fragment>));
}
/** A mesma formatação numa linha só, sem link. O texto guardado é cortado em 160 letras e pode perder o asterisco do fim. */
export function Glance({ text }: { text: string }) {
  return marked(text.length < 160 ? text : text.replace(/(^|\s)[*_~](?=\S)([^*_~]*)$/, "$1$2"));
}
export const authorName = (message: Pick<CrmMessage, "authorName" | "authorPhone">) => message.authorName || showPhone(message.authorPhone ?? null) || "Participante";
const LOOKS = ["violet", "blue", "teal", "green", "amber", "orange", "red", "pink"];
/** A mesma pessoa sempre com a mesma cor dentro do grupo. */
const lookOf = (id: string) => LOOKS[[...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % LOOKS.length];
const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}(?:\u200d\p{Extended_Pictographic}|[\ufe0f\u{1f3fb}-\u{1f3ff}])*\s*){1,3}$/u;
export const seconds = (total = 0) => `${Math.floor(total / 60)}:${String(Math.floor(total) % 60).padStart(2, "0")}`;
const size = (bytes = 0) => (bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1).replace(".", ",")} MB` : bytes ? `${Math.max(1, Math.round(bytes / 1024))} KB` : "");

let playing: HTMLAudioElement | null = null;
const RATES = [1, 1.5, 2];
function Voice({ message, src, fail }: { message: CrmMessage; src: string; fail: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<"parado" | "abrindo" | "tocando">("parado");
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(message.media?.seconds ?? 0);
  const [rate, setRate] = useState(1);
  useEffect(() => { const current = audio.current; return () => { if (playing === current) playing = null; }; }, []);
  function toggle() {
    const element = audio.current!;
    if (!element.paused) return element.pause();
    // Um áudio por vez, como no celular.
    if (playing && playing !== element) playing.pause();
    playing = element;
    element.playbackRate = rate;
    setState("abrindo");
    element.play().catch(() => { setState("parado"); });
  }
  return (
    <div className="crm-voice" data-voice={message.media?.voice}>
      <button type="button" className="crm-voiceplay" aria-label={state === "tocando" ? "Pausar áudio" : "Ouvir áudio"} data-busy={state === "abrindo"} onClick={toggle}>{state === "tocando" ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
      <div><input type="range" aria-label="Posição do áudio" min={0} max={Math.max(length, 0.1)} step={0.1} value={Math.min(at, length)} style={{ "--part": `${length ? Math.min(100, (at / length) * 100) : 0}%` } as React.CSSProperties} onChange={(event) => { const next = Number(event.target.value); setAt(next); if (audio.current) audio.current.currentTime = next; }} /><small>{seconds(state === "parado" && !at ? length : at)}</small></div>
      <button type="button" className="crm-rate" aria-label={`Velocidade ${rate} vezes`} onClick={() => { const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; setRate(next); if (audio.current) audio.current.playbackRate = next; }}>{String(rate).replace(".", ",")}×</button>
      <audio ref={audio} src={src} preload="none" onPlaying={() => setState("tocando")} onPause={() => setState("parado")} onWaiting={() => setState("abrindo")} onEnded={() => { setState("parado"); setAt(0); }} onError={(event) => { if (event.currentTarget.error) fail(); }}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)} onLoadedMetadata={(event) => { const real = event.currentTarget.duration; if (Number.isFinite(real) && real > 0) setLength(real); }} />
    </div>
  );
}
function Media({ message, view }: { message: CrmMessage; view: (message: CrmMessage) => void }) {
  const { files } = useCrm();
  const [failed, setFailed] = useState(false);
  const { kind, media } = message;
  const src = files.media(message.id);
  if (failed) return <span className="crm-media" data-failed><Ban size={16} /> {KIND_LABEL[kind]} que não está mais disponível aqui. Abra no celular.</span>;
  if (kind === "audio") return <Voice message={message} src={src} fail={() => setFailed(true)} />;
  if (kind === "video") return <video controls preload="metadata" src={src} onError={() => setFailed(true)} />;
  // eslint-disable-next-line @next/next/no-img-element -- vem do WhatsApp, sem tamanho conhecido
  if (kind === "imagem" || kind === "figurinha") return <button type="button" className="crm-photo" data-kind={kind} aria-label={`Ampliar ${KIND_LABEL[kind].toLowerCase()}`} onClick={() => view(message)}><img src={src} alt={message.text || KIND_LABEL[kind]} loading="lazy" onError={() => setFailed(true)} /></button>;
  if (kind === "documento") return <a className="crm-file" href={files.media(message.id, true)} target="_blank" rel="noopener"><i>{/\.(\w{2,4})$/.exec(media?.name ?? "")?.[1] ?? <FileText size={18} />}</i><span><b>{media?.name || "Documento"}</b><small>{size(media?.size) || "Baixar"}</small></span><Download size={17} /></a>;
  return <span className="crm-media">{kind === "local" ? <MapPin size={17} /> : kind === "contato" ? <UserRound size={17} /> : <FileText size={17} />} {KIND_LABEL[kind]}</span>;
}
export const Quote = ({ mine, who, kind, text }: { mine?: boolean; who: string; kind: MessageKind; text: string }) => <span className="crm-quote" data-mine={mine}><b>{who}</b><span>{text ? <Glance text={text} /> : KIND_LABEL[kind]}</span></span>;

const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
export type Sending = "saindo" | "falhou";
export function Bubble({ message, first, who, quotedMine, name, group, canEdit, on }: {
  message: CrmMessage; first: boolean; who?: string; quotedMine?: boolean; /** De quem é a mensagem citada. */ name: string; group?: boolean; canEdit: boolean; sending?: Sending;
  on: { view: (message: CrmMessage) => void; reply: (message: CrmMessage) => void; react: (message: CrmMessage, emoji: string) => void; edit: (message: CrmMessage) => void; remove: (message: CrmMessage) => void; jump: (waId: string) => void; note?: (text: string) => void; task?: (text: string) => void };
}) {
  const [open, setOpen] = useState(false);
  const { files, say } = useCrm();
  const { kind, text, mine, reactions } = message;
  const gone = kind === "apagada";
  const note = kind === "nota";
  const all = Object.values(reactions).filter(Boolean);
  const picked = [...new Set(all)];
  const item = (Icon: typeof Reply, label: string, run: () => void, danger = false) => <button type="button" data-danger={danger} onClick={() => { setOpen(false); run(); }}><Icon size={16} />{label}</button>;
  return (
    <div className="crm-bubble" data-mine={mine} data-first={first} data-kind={kind} data-gone={gone} data-reacted={picked.length > 0}>
      {note ? <b className="crm-notehead"><StickyNote size={12} /> Nota interna, só a equipe vê</b> : null}
      {group && !mine && first ? <b className="crm-author" data-look={lookOf(message.authorJid ?? "")}>{authorName(message)}</b> : null}
      {message.quoted ? <button type="button" className="crm-quoted" title="Ir para a mensagem" onClick={() => on.jump(message.quoted!.wa_id)}><Quote mine={quotedMine} who={quotedMine ? "Você" : name} kind={message.quoted.kind} text={message.quoted.text} /></button> : null}
      {gone ? <p><Ban size={14} /> Mensagem apagada</p> : <>{kind !== "texto" && !note ? <Media message={message} view={on.view} /> : null}{text ? <p data-big={kind === "texto" && ONLY_EMOJI.test(text)}><Words text={text} /></p> : null}</>}
      <small>{who ? <span>{who}</span> : null}{message.edited ? <span>editada</span> : null}<time>{clock(message.sentAt)}</time>{mine && !note && !gone ? <Ticks receipt={message.receipt} /> : null}</small>
      {picked.length ? <button type="button" className="crm-reacted" aria-label={reactions.me ? "Tirar a sua reação" : `Reação ${picked.join(" ")}`} title={reactions.me ? "Tirar a sua reação" : undefined} onClick={() => reactions.me && on.react(message, "")}>{picked.join("")}{all.length > picked.length ? ` ${all.length}` : ""}</button> : null}
      {gone ? null : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger className="crm-more" aria-label="Opções da mensagem"><ChevronDown size={17} /></PopoverTrigger>
          <PopoverContent align={mine ? "end" : "start"} sideOffset={4} className="choice-popup crm-menu !p-0 !gap-0">
            {note ? null : <div className="crm-reacts">{EMOJIS.map((emoji) => <button type="button" key={emoji} aria-label={`Reagir com ${emoji}`} aria-pressed={reactions.me === emoji} onClick={() => { setOpen(false); on.react(message, reactions.me === emoji ? "" : emoji); }}>{emoji}</button>)}</div>}
            {note ? null : item(Reply, "Responder", () => on.reply(message))}
            {text ? item(Copy, "Copiar texto", () => void navigator.clipboard.writeText(text).then(() => say("Texto copiado"), () => say("O navegador não deixou copiar"))) : null}
            {["imagem", "video", "audio", "documento"].includes(kind) ? <a href={files.media(message.id, true)} target="_blank" rel="noopener" onClick={() => setOpen(false)}><Download size={16} />Baixar</a> : null}
            {on.task && text ? item(CalendarPlus, "Virar próximo passo", () => on.task!(text)) : null}
            {on.note && text && !note ? item(StickyNote, "Guardar nas anotações", () => on.note!(text)) : null}
            {canEdit ? item(Pencil, "Editar", () => on.edit(message)) : null}
            {note ? item(Trash2, "Apagar nota", () => on.remove(message), true) : mine ? item(Trash2, "Apagar para todos", () => on.remove(message), true) : null}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
const Ticks = ({ receipt }: { receipt: CrmMessage["receipt"] }) => <span className="crm-ticks" data-read={receipt === "lida"} title={receipt === "lida" ? "Lida" : receipt === "entregue" ? "Entregue" : "Enviada"}>{receipt ? <CheckCheck size={15} /> : <Check size={15} />}<span className="sr-only">{receipt === "lida" ? "Lida" : receipt === "entregue" ? "Entregue" : "Enviada"}</span></span>;

/** O que ainda está saindo daqui, antes de o WhatsApp confirmar. */
export function Outgoing({ children, failed, retry, drop }: { children: ReactNode; failed: string | null; retry: () => void; drop: () => void }) {
  return (
    <div className="crm-bubble" data-mine data-first data-out={failed ? "falhou" : "saindo"}>
      {children}
      {failed ? <div className="crm-unsent" role="alert"><span>{failed}</span><button type="button" onClick={retry}><RotateCcw size={13} /> Tentar de novo</button><button type="button" onClick={drop}>Descartar</button></div> : <small><span>Enviando</span><Clock size={12} /></small>}
    </div>
  );
}
