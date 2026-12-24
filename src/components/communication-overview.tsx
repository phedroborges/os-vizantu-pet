"use client";

// Em que pé está a comunicação com cada cliente: o que saiu, quem já foi
// avisado e quem falta.
//
// Recebe tudo pronto do servidor e não guarda cópia em estado, de propósito: a
// página se revalida sozinha a cada poucos segundos, e os números daqui
// acompanham sem ninguém apertar atualizar.

import { ArrowUpRight, ChevronDown, Search, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/avatar";
import type { BroadcastClient } from "@/components/broadcasts-view";
import { foldText } from "@/components/task-options";
import { ChatText, WhatsappIcon } from "@/components/whatsapp-parts";
import { formatDateTime } from "@/lib/dates";
import type { AutomationSettings } from "@/lib/whatsapp/messages";
import type { ClientState, CommunicationOverview } from "@/lib/whatsapp/overview";

const STATE: Record<ClientState, { label: string; tone: string; help: string }> = {
  falta_avisar: { label: "Falta avisar", tone: "amber", help: "Tem conteúdo esperando que o grupo ainda não recebeu." },
  avisado: { label: "Avisado", tone: "green", help: "O grupo já recebeu o aviso de tudo que está pendente." },
  sem_link: { label: "Sem link do portal", tone: "red", help: "O cliente não tem link de aprovação ativo, então nada pode ser enviado." },
  avisos_desligados: { label: "Avisos desligados", tone: "", help: "Os avisos deste cliente estão desligados no projeto dele." },
  sem_grupo: { label: "Sem grupo", tone: "", help: "Nenhum grupo de WhatsApp escolhido para este cliente." },
  em_dia: { label: "Nada pendente", tone: "", help: "Não há conteúdo esperando resposta deste cliente." },
};
const ATTENTION: ClientState[] = ["falta_avisar", "sem_link"];
const OUTSIDE: ClientState[] = ["sem_grupo", "avisos_desligados"];

const KIND: Record<string, string> = { team: "Aviso da equipe", content: "Conteúdo para aprovar", standalone: "Material para aprovar", approval: "Conteúdos para aprovar", reminder: "Lembrete", last_day: "Último dia", auto_approved: "Aprovado por prazo", broadcast: "Comunicado", test: "Teste" };
const STATUS: Record<string, { label: string; tone: string }> = {
  sent: { label: "Enviada", tone: "green" },
  pending: { label: "Na fila", tone: "violet" },
  failed: { label: "Falhou", tone: "red" },
  skipped: { label: "Descartada", tone: "" },
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
const waitingFor = (text: number, creative: number) => [text ? plural(text, "texto", "textos") : "", creative ? plural(creative, "peça", "peças") : ""].filter(Boolean).join(" e ");

export function CommunicationOverviewPanel({
  overview,
  clients,
  switches,
  pending,
  settings,
  preview,
  openAutomation,
}: {
  overview: CommunicationOverview;
  clients: BroadcastClient[];
  switches: { paused: boolean; enabled: boolean; reminders: boolean };
  pending: number;
  settings: AutomationSettings;
  preview?: boolean;
  openAutomation: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "attention" | "notified" | "outside">("all");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const { totals, daily, recent } = overview;
  const byId = new Map(clients.map((client) => [client.id, client]));
  const inFilter = (state: ClientState) =>
    filter === "attention" ? ATTENTION.includes(state) : filter === "notified" ? state === "avisado" : filter === "outside" ? OUTSIDE.includes(state) : true;
  const count = (states: ClientState[]) => overview.clients.filter((client) => states.includes(client.state)).length;
  const shown = overview.clients.filter((client) => inFilter(client.state) && foldText(client.name + " " + (client.groupName || "")).includes(foldText(query)));
  const notified = totals.clientsWaiting - totals.clientsNotNotified;
  const peak = Math.max(1, ...daily.map((day) => day.sent + day.failed));
  const messages = status ? recent.filter((message) => message.status === status) : recent;
  const hours = `${settings.sendHour}h às ${settings.sendUntilHour}h`;

  return (
    <div className="pl-stack">
      <section className="pl-surface">
        <div className="pl-line pl-overview">
          <div>
            <h2>Esperando os clientes</h2>
            <p>
              {totals.contentsWaiting
                ? `${plural(totals.contentsWaiting, "conteúdo espera", "conteúdos esperam")} resposta de ${plural(totals.clientsWaiting, "cliente", "clientes")}`
                : "Nenhum conteúdo esperando resposta agora"}
            </p>
          </div>
          {totals.clientsWaiting ? (
            <div className="pl-progress">
              <span>
                <strong>{notified}</strong> de {totals.clientsWaiting} avisados
              </span>
              <i>
                <b style={{ width: (notified / totals.clientsWaiting) * 100 + "%" }} />
              </i>
            </div>
          ) : null}
        </div>
        <div className="pl-line rl-tools">
          <div className="pl-queues" role="group" aria-label="Situação">
            {(
              [
                ["all", "Todos", overview.clients.length],
                ["attention", "Precisam de atenção", count(ATTENTION)],
                ["notified", "Avisados", count(["avisado"])],
                ["outside", "Fora dos avisos", count(OUTSIDE)],
              ] as const
            ).map(([id, label, total]) => (
              <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                {label} <span>{total}</span>
              </button>
            ))}
          </div>
          <label className="pl-search">
            <Search size={16} />
            <input type="search" placeholder="Buscar cliente ou grupo" value={query} onChange={(e) => setQuery(e.target.value)} />
            {query ? <button aria-label="Limpar busca" onClick={() => setQuery("")}><X size={14} /></button> : null}
          </label>
        </div>
        <div className="pl-grid pl-head cm-grid">
          <span>Cliente e grupo</span>
          <span>Situação</span>
          <span>Esperando resposta</span>
          <span>Último aviso</span>
          <span>Prazo</span>
        </div>
        {shown.map((client) => {
          const state = STATE[client.state];
          const info = byId.get(client.id);
          const waiting = client.text + client.creative;
          return (
            <Link className="pl-grid pl-entry cm-grid" key={client.id} prefetch={false} href={(preview ? "/design-system/os/projetos/" : "/projetos/") + client.id + "?aba=comunicacao"}>
              <div className="pl-person">
                <Avatar name={client.name} imageUrl={info?.avatarUrl} color={info?.avatarColor} size={40} />
                <div>
                  <strong>{client.name}</strong>
                  <small>{client.groupName || "Escolher grupo"}</small>
                </div>
              </div>
              <span className="rl-tag" data-tone={state.tone} title={state.help}>{state.label}</span>
              <span className="cm-cell">
                {waiting ? waitingFor(client.text, client.creative) : <small>Nada</small>}
                {client.notNotified > 0 && client.notNotified < waiting ? <small>{client.notNotified} sem aviso</small> : null}
              </span>
              <span className="cm-cell">
                {client.lastNotice ? <>{KIND[client.lastNotice.kind] || "Mensagem"}<small>{formatDateTime(client.lastNotice.at)}</small></> : <small>Nenhum ainda</small>}
              </span>
              <span className="cm-cell" data-late={client.daysLeft !== undefined && client.daysLeft <= 1}>
                {client.deadlineIso ? <>{shortDate(client.deadlineIso)}<small>{client.daysLeft === undefined ? "" : client.daysLeft <= 0 ? "Vence hoje" : client.daysLeft === 1 ? "Falta 1 dia" : `Faltam ${client.daysLeft} dias`}</small></> : <small>Sem prazo correndo</small>}
              </span>
              <ArrowUpRight size={17} />
            </Link>
          );
        })}
        {!shown.length ? (
          <div className="pl-empty">
            {overview.clients.length ? "Nenhum cliente com esse filtro." : "Os projetos ativos aparecem aqui."}
            {overview.clients.length ? <button className="pl-text" onClick={() => { setQuery(""); setFilter("all"); }}>Ver todos os clientes</button> : null}
          </div>
        ) : null}
      </section>

      <div className="cm-duo">
        <section className="pl-surface cm-week">
          <header>
            <WhatsappIcon />
            <div>
              <h2>Envios da semana</h2>
              <p>{switches.paused ? "Pausados" : `${settings.weekdaysOnly ? "Dias úteis" : "Todos os dias"}, das ${hours}`}{pending ? ` · ${pending} na fila` : ""}</p>
            </div>
          </header>
          <div className="cm-bars" role="img" aria-label={"Mensagens enviadas por dia: " + daily.map((day) => `${weekday(day.date)} ${day.sent}`).join(", ")}>
            {daily.map((day) => (
              <div key={day.date} title={`${weekday(day.date)}: ${plural(day.sent, "enviada", "enviadas")}${day.failed ? `, ${plural(day.failed, "falha", "falhas")}` : ""}`}>
                <b>{day.sent + day.failed || ""}</b>
                <i>
                  {day.failed ? <em data-failed="true" style={{ height: (day.failed / peak) * 100 + "%" }} /> : null}
                  {day.sent ? <em style={{ height: (day.sent / peak) * 100 + "%" }} /> : null}
                </i>
                <span>{weekday(day.date)}</span>
              </div>
            ))}
          </div>
          <p className="cm-legend">
            <span><i /> {plural(totals.sent7d, "enviada", "enviadas")}</span>
            {totals.failed7d ? <span><i data-failed="true" /> {plural(totals.failed7d, "falha", "falhas")}</span> : <span>Nenhuma falha</span>}
          </p>
          <ul className="cm-states">
            <li><span>Aviso de material</span><b data-on={switches.enabled}>{switches.enabled ? "Ligado" : "Desligado"}</b></li>
            <li><span>Cobranças e prazo</span><b data-on={switches.reminders}>{switches.reminders ? "Ligadas" : "Desligadas"}</b></li>
          </ul>
          <button type="button" className="pl-text" onClick={openAutomation}>Ajustar mensagens automáticas</button>
        </section>

        <section className="pl-surface cm-recent">
          <header className="pl-line">
            <h2>Mensagens recentes</h2>
            <div className="pl-queues" role="group" aria-label="Status da mensagem">
              {["", "sent", "pending", "failed"].map((key) =>
                key && !recent.some((message) => message.status === key) ? null : (
                  <button key={key} aria-pressed={status === key} onClick={() => setStatus(key)}>
                    {key ? STATUS[key].label : "Todas"}
                  </button>
                ),
              )}
            </div>
          </header>
          {messages.length ? (
            <ul>
              {messages.map((message) => {
                const state = STATUS[message.status] || { label: message.status, tone: "" };
                return (
                  <li key={message.id}>
                    <details>
                      <summary>
                        <span className="cm-cell">
                          <strong>{message.projectName}</strong>
                          <small>{KIND[message.kind] || "Mensagem"} · {formatDateTime(message.at)}</small>
                        </span>
                        <span className="rl-tag" data-tone={state.tone}>{state.label}</span>
                        <ChevronDown size={16} />
                      </summary>
                      {message.error ? <p role="alert">{message.error}</p> : null}
                      {message.body ? <div className="mg-bubble"><ChatText>{message.body}</ChatText></div> : !message.error ? <p>O texto é montado na hora do envio.</p> : null}
                    </details>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="pl-empty">Nenhuma mensagem por aqui ainda.</div>
          )}
        </section>
      </div>
    </div>
  );
}
