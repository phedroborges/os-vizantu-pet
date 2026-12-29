"use client";

import Image from "next/image";
import { History } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { StatusTag } from "@/components/status-tag";
import { dayHeading, formatDateTime, formatDueDate, formatTime } from "@/lib/dates";
import { commentAuthor } from "@/lib/task-activity";
import { buildTimeline, type TimelineItem } from "@/lib/task-timeline";
import type { Comment, Member, TaskActivityEvent, TaskStatus } from "@/lib/types";

const EDITED: Record<string, string> = {
  name: "o título", projectId: "o projeto", seasonal: "a data fixa", isAd: "a marcação de anúncio", kind: "o tipo", description: "a descrição",
  driveLink: "o link do Drive", formatTagIds: "o tipo de peça", channelTagIds: "o canal", categoryTagIds: "a categoria",
  planId: "o plano", captacaoId: "o pacote", images: "as imagens",
  direcionamento: "o direcionamento", roteiro: "o roteiro", legenda: "a legenda", referencia: "a referência", livre: "as anotações",
};

const list = new Intl.ListFormat("pt-BR", { type: "conjunction" });
const unique = (values: string[]) => [...new Set(values)];

function renderCommentText(text: string, members: Member[]) {
  const names = members.map((member) => member.name).toSorted((a, b) => b.length - a.length);
  if (!names.length) return text;
  const pattern = new RegExp(`(@(?:${names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "g");
  return text.split(pattern).map((part, index) =>
    part.startsWith("@") && names.includes(part.slice(1)) ? <mark key={index}>{part}</mark> : part,
  );
}

function Attachments({ items }: { items: NonNullable<Comment["attachments"]> }) {
  return (
    <div className="comment-attachments">
      {items.map((item) => item.type === "image" ? (
        <a key={item.url} className="comment-attachment is-image" href={item.url} target="_blank" rel="noreferrer" title="Abrir imagem">
          <Image unoptimized width={92} height={92} src={item.url} alt="Imagem do comentário" />
        </a>
      ) : <audio key={item.url} className="comment-attachment is-audio" controls preload="metadata" src={item.url} />)}
    </div>
  );
}

// A lateral da tarefa: a conversa em destaque e, entre uma mensagem e outra, uma
// linha por acontecimento. O antes e o depois de cada edição ficam no histórico.
export function TaskActivityPanel({ activity, comments, members, colors, label, onHistory, children }: {
  activity: TaskActivityEvent[];
  comments: Comment[];
  members: Member[];
  colors: Map<TaskStatus, string>;
  /** Valor legível de um campo (nome do responsável, rótulo do status…). */
  label: (field: string, value: unknown) => string;
  onHistory: () => void;
  /** O campo de escrever, para quem pode comentar. */
  children?: ReactNode;
}) {
  const days = useMemo(() => {
    const groups: { day: string; items: TimelineItem[] }[] = [];
    for (const item of buildTimeline(activity, comments)) {
      const day = dayHeading(item.createdAt);
      if (groups.at(-1)?.day === day) groups.at(-1)!.items.push(item);
      else groups.push({ day, items: [item] });
    }
    return groups;
  }, [activity, comments]);

  function sentence(event: TaskActivityEvent) {
    if (event.fieldKey === "created") return "criou a tarefa";
    if (event.fieldKey === "status") return <>mudou para <StatusTag status={event.newValue as TaskStatus} colorByStatus={colors} /></>;
    if (event.fieldKey === "dueDate") return event.newValue ? <>{event.oldValue ? "mudou a entrega para" : "marcou a entrega para"} <b>{formatDueDate(String(event.newValue))}</b></> : "tirou a data de entrega";
    return event.newValue ? <>passou para <b>{label("assigneeId", event.newValue)}</b></> : "tirou o responsável";
  }

  function line(item: TimelineItem) {
    if (item.kind === "comment") return (
      <li key={item.id} className="tk-comment">
        <Avatar name={commentAuthor(item.comment)} imageUrl={members.find((member) => member.id === item.comment.authorMemberId)?.avatarUrl} size={30} />
        <div>
          <header><strong>{commentAuthor(item.comment)}</strong><time dateTime={item.createdAt} title={formatDateTime(item.createdAt)}>{formatTime(item.createdAt)}</time></header>
          {item.comment.text ? <p>{renderCommentText(item.comment.text, members)}</p> : null}
          {item.comment.attachments?.length ? <Attachments items={item.comment.attachments} /> : null}
        </div>
      </li>
    );
    const events = item.kind === "event" ? [item.event] : item.events;
    const people = unique(events.map((event) => event.actorName));
    const before = item.kind === "event" && item.event.fieldKey !== "created" ? ` · antes: ${label(item.event.fieldKey, item.event.oldValue)}` : "";
    return (
      <li key={item.id} className="tk-line" data-minor={item.kind === "minor"}>
        <p>
          <strong>{list.format(people)}</strong>{" "}
          {item.kind === "event" ? sentence(item.event) : (
            <>{people.length > 1 ? "editaram" : "editou"} {list.format(unique(events.flatMap((event) => event.sections?.length ? event.sections : [event.fieldKey]).map((key) => EDITED[key] ?? key)))}</>
          )}
        </p>
        <time dateTime={item.createdAt} title={formatDateTime(item.createdAt) + before}>{formatTime(item.createdAt)}</time>
      </li>
    );
  }

  return (
    <>
      <header className="tk-head">
        <h3>Atividade</h3>
        {activity.length ? <button type="button" className="pl-text" onClick={onHistory}><History size={15} /> Ver edições</button> : null}
      </header>
      <div className="tk-feed" aria-live="polite">
        {days.length ? days.map(({ day, items }) => (
          <section key={day}>
            <h4>{day}</h4>
            <ul>{items.map(line)}</ul>
          </section>
        )) : <p className="tk-empty">Ainda não aconteceu nada por aqui. Os comentários e as mudanças de etapa aparecem neste espaço.</p>}
      </div>
      {children}
    </>
  );
}
