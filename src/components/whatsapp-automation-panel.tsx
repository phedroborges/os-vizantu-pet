"use client";

// Mensagens automáticas do WhatsApp: se estão ligadas, a que horas saem e o
// que cada uma diz.
//
// O texto de cada tipo é um modelo com variáveis. A prévia ao lado usa o mesmo
// código que monta a mensagem de verdade, então o que aparece aqui é o que o
// cliente recebe. Salvar é um passo à parte, de propósito: gravando sozinho,
// uma frase pela metade poderia sair no grupo de um cliente.

import { BellRing, Braces, FileText, Files, Flag, MessageSquareText, Plus, RotateCcw, Trash2, CircleCheck } from "lucide-react";
import { useRef, useState } from "react";
import type { AutomationSwitch } from "@/components/broadcasts-view";
import { InlineNotes } from "@/components/project-controls";
import { ProjectSelect } from "@/components/project-choice";
import { SaveBar, type Notice } from "@/components/save-bar";
import { MenuTitle } from "@/components/task-options";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChatBubble, PhonePreview, Stepper, Switch } from "@/components/whatsapp-parts";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, type SendRequest } from "@/lib/send-request";
import { DEFAULT_TEMPLATES, MESSAGE_KINDS, MESSAGE_VARIABLES, messageVariables, renderTemplate, type AutomationSettings, type MessageKind, type WaitingItem } from "@/lib/whatsapp/messages";

const MAX_VARIATIONS = 5;
const ICONS: Record<MessageKind, typeof FileText> = { content: FileText, standalone: MessageSquareText, approval: Files, reminder: BellRing, last_day: Flag, auto_approved: CircleCheck };
/** Mensagens que falam de vários conteúdos e mudam conforme a quantidade. */
const LISTS: MessageKind[] = ["approval", "reminder", "last_day"];

const clock = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
const LINK = "https://os.vizantu.pet/portal/exemplo";
const PLAN = { planId: "mes", planName: "Plano do mês", planLink: LINK + "?plan=mes" };
const CAMPAIGN = { planId: "campanha", planName: "Campanha de vacinação", planLink: LINK + "?plan=campanha" };
const FEW: WaitingItem[] = [
  { name: "A primeira consulta do seu filhote", stage: "creative", format: "Carrossel", dueDate: "2026-12-16", caption: "Vai levar seu filhote à primeira consulta? Separe a carteirinha de vacinação e anote suas dúvidas. 🐾", reference: "Fotos da equipe na recepção", materialLink: "https://drive.google.com/exemplo", ...PLAN },
  { name: "Conheça a nossa equipe", stage: "text", format: "Reels", ...PLAN },
  { name: "Vacina em dia, verão tranquilo", stage: "text", format: "Estático", ...CAMPAIGN },
];
const MANY: WaitingItem[] = [
  ...Array.from({ length: 10 }, (_, index): WaitingItem => ({ name: `Conteúdo ${index + 1}`, stage: "text", format: "Carrossel", ...PLAN })),
  ...Array.from({ length: 3 }, (_, index): WaitingItem => ({ name: `Peça ${index + 1}`, stage: "creative", format: "Reels", ...CAMPAIGN })),
];

export function WhatsappAutomationPanel({ initialSettings, switches, changing, toggle, request }: { initialSettings: AutomationSettings; switches: { paused: boolean; enabled: boolean; reminders: boolean }; changing: AutomationSwitch | ""; toggle: (key: AutomationSwitch) => void; request: SendRequest }) {
  const [settings, setSettings] = useState(initialSettings);
  const [saved, setSaved] = useState(initialSettings);
  const [kind, setKind] = useState<MessageKind>("content");
  const [active, setActive] = useState(0);
  const [many, setMany] = useState(false);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [now] = useState(() => Date.now());
  const caret = useRef<{ start: number; end: number }>(undefined);
  const field = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);

  const { label, when } = MESSAGE_KINDS.find((item) => item.kind === kind)!;
  const variations = settings.templates[kind];
  const index = Math.min(active, variations.length - 1);
  const text = variations[index] ?? "";
  const isDefault = JSON.stringify(variations) === JSON.stringify(DEFAULT_TEMPLATES[kind]);
  const items = LISTS.includes(kind) ? (many ? MANY : FEW) : [kind === "standalone" ? { ...FEW[0], planId: undefined, planName: undefined, planLink: undefined } : FEW[0]];
  const variables = messageVariables({ items, link: kind === "standalone" ? "https://drive.google.com/exemplo" : LINK, clientName: "Clínica Exemplo", deadlineIso: new Date(now + 3 * 86_400_000).toISOString(), daysLeft: 3, deadlineDays: 7, approvedCount: 3 });
  const unknown = [...text.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map((match) => match[1].toLowerCase()).filter((name) => !(name in variables));

  function change(patch: Partial<AutomationSettings>) {
    setSettings({ ...settings, ...patch });
    setNotice(null);
  }
  const setVariations = (next: string[]) => change({ templates: { ...settings.templates, [kind]: next } });
  const setText = (value: string) => setVariations(variations.map((item, position) => (position === index ? value : item)));

  function insert(name: string) {
    const { start, end } = caret.current ?? { start: text.length, end: text.length };
    const token = `{{${name}}}`;
    setText(text.slice(0, start) + token + text.slice(end));
    caret.current = { start: start + token.length, end: start + token.length };
    setMenu(false);
    window.setTimeout(() => {
      const area = field.current?.querySelector("textarea");
      area?.focus({ preventScroll: true });
      area?.setSelectionRange(start + token.length, start + token.length);
    }, 60);
  }

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      const response = await request("/api/whatsapp/settings", jsonBody("PUT", settings));
      if (!response.ok) return setNotice({ text: await responseError(response, "salvar as mensagens"), error: true });
      const result = (await response.json()).settings as AutomationSettings;
      setSettings(result);
      setSaved(result);
      setNotice({ text: "Mensagens salvas" });
    } catch {
      setNotice({ text: networkError("salvar as mensagens"), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pl-stack">
      <section className="pl-surface au-rules">
        <div className="au-switches">
          <div className="mg-line">
            <div>
              <strong>Aviso de material para aprovar</strong>
              <p>{switches.enabled ? "O grupo do cliente recebe o link assim que o conteúdo vai para aprovação." : "Desligado. A equipe avisa cada cliente por conta própria."}</p>
            </div>
            <Switch label="Aviso de material para aprovar" checked={switches.enabled} disabled={changing !== ""} change={() => toggle("enabled")} />
          </div>
          <div className="mg-line">
            <div>
              <strong>Cobranças e aprovação por prazo</strong>
              <p>{switches.reminders ? "Lembrete, aviso de último dia e aprovação quando o prazo termina." : "Desligadas. Nenhum prazo corre e nada é aprovado sozinho."}</p>
            </div>
            <Switch label="Cobranças e aprovação por prazo" checked={switches.reminders} disabled={changing !== ""} change={() => toggle("reminders")} />
          </div>
        </div>
        <div className="au-fields">
          <div>
            <span>Horário de envio</span>
            <div className="au-hours">
              <ProjectSelect label="Enviar a partir de" value={String(settings.sendHour)} options={Array.from({ length: 15 }, (_, i) => ({ value: String(i + 6), label: clock(i + 6) }))} change={(value) => change({ sendHour: Number(value), sendUntilHour: Math.max(settings.sendUntilHour, Number(value) + 1) })} />
              <small>até</small>
              <ProjectSelect label="Enviar até" value={String(settings.sendUntilHour)} options={Array.from({ length: 22 - settings.sendHour }, (_, i) => ({ value: String(settings.sendHour + 1 + i), label: clock(settings.sendHour + 1 + i) }))} change={(value) => change({ sendUntilHour: Number(value) })} />
            </div>
          </div>
          <div>
            <span title="Vale para tudo que sai. O sistema soma uma folga aleatória de até 60%.">Entre uma mensagem e outra</span>
            <Stepper label="Intervalo mínimo entre mensagens" value={settings.minGapMinutes} min={1} max={30} unit="min" change={(minGapMinutes) => change({ minGapMinutes })} />
          </div>
          <div>
            <span title="Enquanto houver material sem resposta e o prazo não tiver chegado.">Repetir o lembrete a cada</span>
            <Stepper label="Repetir o lembrete" value={settings.reminderEveryDays} min={1} max={7} unit={settings.reminderEveryDays === 1 ? "dia" : "dias"} change={(reminderEveryDays) => change({ reminderEveryDays })} />
          </div>
          <div>
            <span title="O que cairia no fim de semana sai na segunda.">Só de segunda a sexta</span>
            <Switch label="Só de segunda a sexta" checked={settings.weekdaysOnly} change={(weekdaysOnly) => change({ weekdaysOnly })} />
          </div>
        </div>
      </section>

      <section className="mg-paper mg-library au-library">
        <nav aria-label="Mensagens">
          {MESSAGE_KINDS.map((item) => {
            const Icon = ICONS[item.kind];
            const edited = JSON.stringify(settings.templates[item.kind]) !== JSON.stringify(saved.templates[item.kind]);
            return (
              <button key={item.kind} aria-current={item.kind === kind ? "true" : undefined} onClick={() => { setKind(item.kind); setActive(0); caret.current = undefined; }}>
                <Icon size={18} />
                <strong>{item.label}</strong>
                <small>{edited ? "Alterada, falta salvar" : settings.templates[item.kind].length > 1 ? `${settings.templates[item.kind].length} textos em rodízio` : "1 texto"}</small>
              </button>
            );
          })}
        </nav>
        <div className="au-editor">
          <div>
            <h3>{label}</h3>
            <p className="bc-hint">{when}</p>
            <div className="pl-line">
              <div className="pl-queues" role="group" aria-label="Textos em rodízio">
                {variations.length > 1 ? variations.map((_, i) => <button key={i} type="button" aria-pressed={i === index} onClick={() => { setActive(i); caret.current = undefined; }}>Texto {i + 1}</button>) : null}
              </div>
              <Popover open={menu} onOpenChange={setMenu}>
                <PopoverTrigger className="pl-text"><Braces size={15} /> Inserir informação</PopoverTrigger>
                <PopoverContent align="end" className="choice-popup au-variables !p-0 !gap-0">
                  <MenuTitle title="O sistema preenche no envio" close={() => setMenu(false)} />
                  <div>
                    {MESSAGE_VARIABLES.map((variable) => (
                      <button type="button" key={variable.name} onClick={() => insert(variable.name)}>
                        <code>{`{{${variable.name}}}`}</code>
                        <small>{variable.meaning}</small>
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <div className="mg-field bc-text" ref={field}>
              <InlineNotes aria-label={`Texto de ${label}`} placeholder="Escreva a mensagem" value={text} onChange={(e) => setText(e.target.value)} onSelect={(e) => { caret.current = { start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd }; }} />
            </div>
            {unknown.length ? <p role="alert">{unknown.map((name) => `{{${name}}}`).join(", ")} não existe. Do jeito que está, o cliente recebe esse código no texto.</p> : null}
            <div className="pl-actions">
              {variations.length < MAX_VARIATIONS ? <button type="button" className="pl-text" onClick={() => { setVariations([...variations, ""]); setActive(variations.length); }}><Plus size={15} /> Outra forma de dizer</button> : null}
              {variations.length > 1 ? <button type="button" className="pl-text" data-danger="true" onClick={() => { setVariations(variations.filter((_, i) => i !== index)); setActive(Math.max(0, index - 1)); }}><Trash2 size={14} /> Remover este texto</button> : null}
              {!isDefault ? <button type="button" className="pl-text" onClick={() => { setVariations(DEFAULT_TEMPLATES[kind]); setActive(0); }}><RotateCcw size={14} /> Voltar ao texto padrão</button> : null}
            </div>
          </div>
          <PhonePreview title="Vizantu × Clínica Exemplo">
            {LISTS.includes(kind) ? (
              <div className="mg-models">
                <button type="button" aria-pressed={!many} onClick={() => setMany(false)}>3 conteúdos</button>
                <button type="button" aria-pressed={many} onClick={() => setMany(true)}>13 conteúdos</button>
              </div>
            ) : null}
            <small>Exemplo com dados fictícios</small>
            {text.trim() ? <ChatBubble text={renderTemplate(text, variables)} /> : <p className="bc-hint">Texto vazio não é usado no rodízio.</p>}
          </PhonePreview>
        </div>
      </section>
      <SaveBar dirty={dirty} busy={busy} notice={notice} save={save} discard={() => { setSettings(saved); setNotice(null); }} hint="Mensagens alteradas. Só valem depois de salvar." />
    </div>
  );
}
