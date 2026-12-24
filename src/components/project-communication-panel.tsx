"use client";

// Comunicação com o cliente: o grupo de WhatsApp dele e o prazo de aprovação.
//
// É daqui que saem os avisos automáticos — material novo para aprovar,
// lembretes e o aviso de último dia. Enquanto o serviço de WhatsApp não estiver
// conectado no servidor, a tela continua salvando a configuração: quando a
// conexão existir, os avisos passam a sair sem ninguém precisar voltar aqui.

import { composeMessage, DEFAULT_TEMPLATES } from "@/lib/whatsapp/messages";
import { RefreshCw, Send, Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { ProjectSelect } from "./project-choice";
import { ChatBubble, PhonePreview, Stepper, Switch, WhatsappIcon } from "./whatsapp-parts";
import { Card } from "@/components/vz";
import { VzLoading } from "@/components/vz/loading";
import { responseError } from "@/lib/request-error";

type Communication = {
  whatsappGroupId?: string;
  whatsappGroupName?: string;
  notifyEnabled: boolean;
  approvalDeadlineDays: number;
};
type Group = { id: string; name: string };

export function ProjectCommunicationPanel({
  projectId,
  projectName,
  canEdit,
  preview,
}: {
  preview?: boolean;
  projectId: string;
  projectName: string;
  canEdit: boolean;
}) {
  const [models, setModels] = useState({ content: DEFAULT_TEMPLATES.content, approval: DEFAULT_TEMPLATES.approval });
  const [reminder, setReminder] = useState(2);
  const [kind, showKind] = useState<"content" | "approval">("content");
  const [variation, showVariation] = useState(0);
  const [now] = useState(() => Date.now());
  const [settings, setSettings] = useState<Communication | null>(null);
  const [configured, setConfigured] = useState(false);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"" | "groups" | "save" | "test">("");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    if (preview) {
      void Promise.resolve().then(() =>
        setGroups([
          { id: projectId, name: "Vizantu × " + projectName },
          { id: projectId + "-creation", name: projectName + " · Criação" },
        ]),
      );
      const saved = sessionStorage.getItem("demo-communication-" + projectId);
      void Promise.resolve().then(() =>
        setSettings(
          saved
            ? JSON.parse(saved)
            : {
                whatsappGroupId: projectId,
                whatsappGroupName: "Vizantu × " + projectName,
                notifyEnabled: true,
                approvalDeadlineDays: 3,
              },
        ),
      );
      return;
    }
    let alive = true;
    (async () => {
      const response = await fetch(`/api/projects/${projectId}/communication`);
      if (!alive) return;
      if (!response.ok)
        return setMessage({ text: await responseError(response, "carregar a comunicação do cliente"), error: true });
      const result = await response.json();
      if (result.models) setModels(result.models);
      setReminder(result.reminders ? result.reminderEveryDays : 0);
      setSettings(result.communication);
      setConfigured(Boolean(result.configured));
    })().catch(() => {
      if (alive) setMessage({ text: "Não foi possível abrir a comunicação.", error: true });
    });
    return () => {
      alive = false;
    };
  }, [projectId, preview, projectName]);

  async function attempt(action: () => Promise<void>) {
    try {
      await action();
    } catch {
      setMessage({ text: "Falha de conexão. Tente novamente.", error: true });
    } finally {
      setBusy("");
    }
  }
  async function loadGroups() {
    setBusy("groups");
    setMessage(null);
    const response = await fetch("/api/whatsapp/groups");
    if (!response.ok)
      return setMessage({ text: await responseError(response, "buscar os grupos do WhatsApp"), error: true });
    const result = await response.json();
    setGroups(result.groups);
    if (!result.groups.length)
      setMessage({
        text: "O número conectado não participa de nenhum grupo. Adicione o número ao grupo do cliente e busque de novo.",
        error: true,
      });
  }

  async function save() {
    if (
      !settings ||
      !Number.isInteger(settings.approvalDeadlineDays) ||
      settings.approvalDeadlineDays < 1 ||
      settings.approvalDeadlineDays > 60
    )
      return setMessage({ text: "Escolha um prazo entre 1 e 60 dias.", error: true });

    if (preview) {
      setDirty(false);
      sessionStorage.setItem("demo-communication-" + projectId, JSON.stringify(settings));
      return setMessage({ text: "Salvo nesta prévia." });
    }
    setBusy("save");
    setMessage(null);
    const response = await fetch(`/api/projects/${projectId}/communication`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (!response.ok)
      return setMessage({ text: await responseError(response, "salvar a comunicação do cliente"), error: true });
    setDirty(false);
    setSettings((await response.json()).communication);
    setMessage({ text: "Comunicação salva." });
  }

  async function sendTest() {
    setBusy("test");
    setMessage(null);
    const response = await fetch(`/api/projects/${projectId}/communication`, { method: "POST" });
    setMessage(
      response.ok
        ? { text: "Mensagem de teste enviada. Confira no grupo." }
        : { text: await responseError(response, "enviar a mensagem de teste"), error: true },
    );
  }

  if (!settings)
    return (
      <Card>
        {message ? <p className="form-message">{message.text}</p> : <VzLoading label="Carregando a comunicação…" />}
      </Card>
    );

  const options = groups?.slice() || [];
  if (settings.whatsappGroupId && !options.some((g) => g.id === settings.whatsappGroupId))
    options.unshift({ id: settings.whatsappGroupId, name: settings.whatsappGroupName || settings.whatsappGroupId });
  const days = settings.approvalDeadlineDays;
  const disabled = !canEdit || !!busy;
  function update(change: Partial<Communication>) {
    setSettings((prev) => prev && { ...prev, ...change });
    setDirty(true);
    setMessage(null);
  }
  const enabled = settings.notifyEnabled && !!settings.whatsappGroupId;
  const dateAfter = (n: number) => new Date(now + 86400000 * n);
  const link = "https://os.vizantu.pet/portal/exemplo";
  const planName =
    "Plano de " +
    dateAfter(days + 3).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
  const items = [
    {
      name: "C01 · A primeira consulta do seu filhote",
      stage: "creative" as const,
      format: "Carrossel",
      planName,
      planId: "exemplo",
      dueDate: dateAfter(days + 3).toLocaleDateString("sv", { timeZone: "America/Sao_Paulo" }),
      caption: "Vai levar seu filhote à primeira consulta? Separe a carteirinha de vacinação e anote suas dúvidas. 🐾",
      materialLink: "https://drive.google.com/exemplo",
      reference: "Fotos da equipe na recepção",
    },
  ];
  const variants = models[kind].length || DEFAULT_TEMPLATES[kind].length;
  const example = composeMessage(
    kind,
    { templates: { ...DEFAULT_TEMPLATES, ...models } },
    {
      items:
        kind === "content"
          ? items
          : [...items, { name: "V01 · Conheça nossa equipe", stage: "text", planName, planId: "exemplo" }],
      link: link + (kind === "content" ? "?item=exemplo" : "?plan=exemplo"),
      clientName: projectName,
      deadlineDays: days || 1,
      daysLeft: days || 1,
      deadlineIso: dateAfter(days || 1).toISOString(),
    },
    () => (variation + 0.5) / variants,
  );
  return (
    <section className="mg-paper mg-whatsapp">
      <header className="mg-heading">
        <div className="mg-wh-title">
          <WhatsappIcon />
          <div>
            <h2>WhatsApp</h2>
            <p>Envios e aprovações de {projectName}</p>
          </div>
        </div>
        <span className="mg-badge" data-good={configured}>
          {preview ? "Prévia · envios desativados" : configured ? "Conectado" : "Desconectado"}
        </span>
      </header>
      <div className="mg-wa-layout">
        <div>
          <div className="mg-wa-fields">
            <div>
              <span>Grupo do cliente</span>
              <div className="mg-line">
                <ProjectSelect
                  label="Grupo do cliente"
                  value={settings.whatsappGroupId || ""}
                  disabled={disabled}
                  options={[
                    { value: "", label: "Nenhum grupo" },
                    ...options.map((g) => ({ label: g.name, value: g.id })),
                  ]}
                  change={(id) => {
                    const g = options.find((g) => g.id === id);
                    update({ whatsappGroupId: g?.id, whatsappGroupName: g?.name });
                  }}
                />
                {configured && (
                  <button
                    className="pc-manage"
                    title="Atualizar grupos do WhatsApp"
                    disabled={disabled}
                    onClick={() => attempt(loadGroups)}
                  >
                    <RefreshCw size={15} />
                  </button>
                )}
              </div>
            </div>
            <div>
              <span>Prazo de aprovação</span>
              <Stepper
                label="Prazo de aprovação"
                value={days}
                min={1}
                max={60}
                unit={days === 1 ? "dia" : "dias"}
                disabled={disabled}
                change={(approvalDeadlineDays) => update({ approvalDeadlineDays })}
              />
            </div>
          </div>
          <div className="mg-line mg-auto">
            <Bell size={19} />
            <div>
              <strong>Avisos automáticos</strong>
              <p>
                {!settings.whatsappGroupId
                  ? "Selecione um grupo para receber os avisos."
                  : !settings.notifyEnabled
                    ? "Os avisos para este grupo estão pausados."
                    : reminder
                      ? "O grupo recebe o pedido de aprovação, lembretes " +
                        (reminder === 1 ? "diários" : "a cada " + reminder + " dias") +
                        " e um aviso no último dia."
                      : "O grupo recebe o pedido de aprovação. Os lembretes estão desligados."}
              </p>
            </div>
            <Switch
              label="Avisos automáticos"
              checked={settings.notifyEnabled}
              disabled={disabled}
              change={(notifyEnabled) => update({ notifyEnabled })}
            />
          </div>
          <p className="mg-rule">Sem resposta até o fim do prazo, o material é aprovado automaticamente.</p>
          {message && (
            <p role="status" className={message.error ? "pc-danger" : "mg-success"}>
              {message.text}
            </p>
          )}
          {canEdit && (
            <div className="mg-tools">
              <button className="os-new" disabled={disabled} onClick={() => attempt(save)}>
                {busy === "save" ? "Salvando…" : "Salvar"}
              </button>
              {!preview && (
                <button
                  className="pc-manage"
                  onClick={() => attempt(sendTest)}
                  disabled={!configured || !settings.whatsappGroupId || disabled || dirty}
                  title={dirty ? "Salve as alterações antes de enviar" : undefined}
                >
                  <Send size={15} />
                  Enviar teste
                </button>
              )}
            </div>
          )}
        </div>
        <PhonePreview title={settings.whatsappGroupName || projectName}>
          <div className="mg-models">
            {(["content", "approval"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={kind === k}
                onClick={() => {
                  showKind(k);
                  showVariation(0);
                }}
              >
                {k === "content" ? "Um conteúdo" : "Vários"}
              </button>
            ))}
            {variants > 1 && (
              <button onClick={() => showVariation((variation + 1) % variants)} aria-label="Próxima variação">
                Modelo {variation + 1}/{variants} ↻
              </button>
            )}
          </div>
          <small>{enabled ? "Exemplo com dados fictícios" : "Avisos pausados · exemplo"}</small>
          <ChatBubble text={example} />
        </PhonePreview>
      </div>
    </section>
  );
}
