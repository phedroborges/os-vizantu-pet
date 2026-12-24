"use client";

// Comunicação com os clientes e com a equipe pelo WhatsApp: em que pé está cada
// cliente, os comunicados, o que sai sozinho e os avisos do grupo do time.

import { CirclePause, Play, Plus } from "lucide-react";
import { useState } from "react";
import { BroadcastComposer } from "@/components/broadcast-composer";
import { BroadcastHistory } from "@/components/broadcast-history";
import { CommunicationOverviewPanel } from "@/components/communication-overview";
import { useConfirm } from "@/components/confirm-dialog";
import { TeamNoticesPanel } from "@/components/team-notices-panel";
import { WhatsappAutomationPanel } from "@/components/whatsapp-automation-panel";
import { useCurrentTab } from "@/lib/use-current-tab";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import type { AutomationSettings } from "@/lib/whatsapp/messages";
import type { CommunicationOverview } from "@/lib/whatsapp/overview";
import type { Broadcast } from "@/lib/whatsapp/service";

export type BroadcastClient = { id: string; name: string; avatarUrl?: string | null; avatarColor?: string | null; groupName?: string };

export const COMMUNICATION_TABS = [
  { id: "clientes", label: "Clientes" },
  { id: "comunicados", label: "Comunicados" },
  { id: "automaticas", label: "Mensagens automáticas" },
  { id: "equipe", label: "Grupo da equipe" },
] as const;
type Tab = (typeof COMMUNICATION_TABS)[number]["id"];
export type AutomationSwitch = "paused" | "enabled" | "reminders";

const waitingLabel = (count: number) => `${count} ${count === 1 ? "mensagem espera" : "mensagens esperam"} na fila.`;

export function BroadcastsView({
  clients,
  configured,
  initialBroadcasts,
  initialAutomation,
  initialPending,
  overview,
  initialTab,
  preview,
  request = sendRequest,
}: {
  clients: BroadcastClient[];
  configured: boolean;
  initialBroadcasts: Broadcast[];
  initialAutomation: AutomationSettings;
  initialPending: number;
  overview: CommunicationOverview;
  initialTab?: string;
  preview?: boolean;
  request?: SendRequest;
}) {
  const [tab, setTab] = useState<Tab>(() => COMMUNICATION_TABS.find((item) => item.id === initialTab)?.id ?? "clientes");
  const tabs = useCurrentTab(tab);
  const [switches, setSwitches] = useState({ paused: initialAutomation.paused, enabled: initialAutomation.enabled, reminders: initialAutomation.reminders });
  const [pending, setPending] = useState(initialPending);
  const [changing, setChanging] = useState<AutomationSwitch | "">("");
  const [error, setError] = useState("");
  const [broadcasts, setBroadcasts] = useState(initialBroadcasts);
  const [composing, setComposing] = useState(false);
  const { confirm, ConfirmDialog } = useConfirm();
  const { paused } = switches;

  // A aba fica no endereço: recarregar ou mandar o link volta ao mesmo lugar.
  function open(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "clientes") url.searchParams.delete("aba");
    else url.searchParams.set("aba", next);
    window.history.replaceState(null, "", url);
  }

  // As três chaves valem na hora, sem depender de salvar mais nada.
  async function toggle(key: AutomationSwitch) {
    const value = !switches[key];
    const ask =
      key === "paused"
        ? value
          ? { title: "Pausar todos os envios?", message: "Nada sai pelo WhatsApp até você retomar: nem aviso automático, nem comunicado, nem teste. O que está na fila espera.", confirmLabel: "Pausar envios" }
          : { title: "Retomar os envios?", message: pending ? `${waitingLabel(pending)} Elas voltam a sair uma por vez, respeitando o intervalo e o horário.` : "Os avisos automáticos ligados e os comunicados voltam a funcionar.", confirmLabel: "Retomar envios" }
        : key === "enabled" && value
          ? { title: "Ligar o aviso de material?", message: "Cada tarefa completa que for para aprovação gera um aviso no grupo do cliente, com o link do material, dentro do horário de envio.", confirmLabel: "Ligar aviso" }
          : key === "reminders" && value
            ? { title: "Ligar as cobranças?", message: "A partir do primeiro aviso de cada conteúdo correm o lembrete e o prazo. Sem resposta, o cliente recebe o aviso de último dia e, no dia seguinte, o conteúdo é dado como aprovado.", confirmLabel: "Ligar cobranças" }
            : null;
    if (ask && !(await confirm(ask))) return;
    setChanging(key);
    setError("");
    try {
      const response = await request("/api/whatsapp/settings", jsonBody("PATCH", { [key]: value }));
      if (!response.ok) return setError(await responseError(response, "alterar os envios"));
      const result = await response.json();
      setSwitches({ paused: result.settings.paused, enabled: result.settings.enabled, reminders: result.settings.reminders });
      setPending(result.pending);
    } catch {
      setError(networkError("alterar os envios"));
    } finally {
      setChanging("");
    }
  }

  async function reload() {
    try {
      const response = await request("/api/whatsapp/broadcasts");
      if (response.ok) setBroadcasts((await response.json()).broadcasts);
    } catch { /* A lista se atualiza na próxima carga da página. */ }
  }

  return (
    <>
      <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page">
        <header className="os-title">
          <h1>Comunicação</h1>
          <div className="pl-actions">
            {!paused ? (
              <button type="button" className="pc-manage" onClick={() => toggle("paused")} disabled={changing !== ""}>
                <CirclePause size={16} />
                Pausar envios
              </button>
            ) : null}
            <button type="button" className="os-new" onClick={() => { open("comunicados"); setComposing(true); }}>
              <Plus size={17} />
              Novo comunicado
            </button>
          </div>
        </header>
        <nav className="os-tabs" aria-label="Comunicação" ref={tabs}>
          {COMMUNICATION_TABS.map(({ id, label }) => (
            <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => open(id)}>
              {label}
            </button>
          ))}
        </nav>
        {error ? <p role="alert" className="rl-alert">{error}</p> : null}
        {paused ? (
          <div className="rl-alert" role="status">
            <CirclePause size={18} />
            <span>
              <strong>Envios pausados.</strong> Nada sai pelo WhatsApp. {pending ? waitingLabel(pending) : ""}
            </span>
            <button type="button" className="os-new" onClick={() => toggle("paused")} disabled={changing !== ""}>
              <Play size={15} />
              Retomar envios
            </button>
          </div>
        ) : null}
        {!configured ? <p className="rl-alert">O WhatsApp ainda não está conectado no servidor. Dá para deixar tudo pronto; nada é enviado até a conexão existir.</p> : null}

        {/* As abas continuam montadas: trocar de aba não perde o que foi escrito. */}
        <div hidden={tab !== "clientes"}>
          <CommunicationOverviewPanel overview={overview} clients={clients} switches={switches} pending={pending} settings={initialAutomation} preview={preview} openAutomation={() => open("automaticas")} />
        </div>
        <div hidden={tab !== "comunicados"}>
          {composing ? (
            <BroadcastComposer
              clients={clients}
              blocked={!configured ? "O WhatsApp ainda não está conectado." : paused ? "Retome os envios para mandar este comunicado." : ""}
              minGapMinutes={initialAutomation.minGapMinutes}
              preview={preview}
              request={request}
              close={() => setComposing(false)}
              sent={async () => { await reload(); setComposing(false); }}
            />
          ) : null}
          <BroadcastHistory broadcasts={broadcasts} clients={clients} request={request} reload={reload} compose={composing ? undefined : () => setComposing(true)} />
        </div>
        <div hidden={tab !== "automaticas"}>
          <WhatsappAutomationPanel initialSettings={initialAutomation} switches={switches} changing={changing} toggle={toggle} request={request} />
        </div>
        <div hidden={tab !== "equipe"}>
          <TeamNoticesPanel initialTeam={initialAutomation.team} configured={configured} paused={paused} sendHour={initialAutomation.sendHour} sendUntilHour={initialAutomation.sendUntilHour} visible={tab === "equipe"} request={request} />
        </div>
      </main>
      {ConfirmDialog}
    </>
  );
}
