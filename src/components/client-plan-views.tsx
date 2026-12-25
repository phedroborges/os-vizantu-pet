"use client";

import { useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import { ApprovalSteps } from "@/components/approval-steps";
import type { DashboardEvent, DashboardItem } from "@/components/client-dashboard";
import { formatMeta } from "@/components/tag-icon";
import { PlanCalendar, type CalendarMark, type CalendarTask } from "@/components/plan-calendar";
import { clientQueue, clientSteps, currentStep, isProblem, isResolvedForClient, type ClientQueue } from "@/lib/client-steps";
import type { Tag, TaskStatus } from "@/lib/types";

export type ClientPackage = {
  id: string;
  label: string;
  kind: string;
  date: string | null;
  items: DashboardItem[];
};

const QUEUES: { key: ClientQueue | "all"; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "pending", label: "Esperando você" },
  { key: "resolved", label: "Resolvidos" },
  { key: "working", label: "Em preparo" },
];
const CAPTURE_WITHOUT_DATE = "Data da captação a definir.";

const shortDay = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "short" });

function PackageSection({ group, open }: { group: ClientPackage; open: (id: string) => void }) {
  const { items } = group;
  const resolved = items.filter(isResolvedForClient).length;
  const warnings = [...new Set(items.map((item) => item.clientPackageWarning).filter((text) => text && text !== CAPTURE_WITHOUT_DATE))];
  const when = group.date
    ? `${group.kind === "capture" ? "Captação em" : "Entrega até"} ${shortDay(group.date)}`
    : group.kind === "capture"
      ? "Data da captação a definir"
      : "";
  return (
    <section className="pl-surface cd-group" aria-label={group.label}>
      <header className="pl-line cd-group-head">
        <div>
          <h2>{group.label}</h2>
          {when ? <p>{when}</p> : null}
        </div>
        <div className="pl-progress" data-complete={resolved === items.length}>
          <span>
            <strong>{resolved}</strong> de {items.length} <small>{items.length === 1 ? "resolvido" : "resolvidos"}</small>
          </span>
          <i style={items.length < 36 ? { backgroundSize: 100 / items.length + "% 100%" } : undefined}>
            <b style={{ width: (100 * resolved) / items.length + "%" }} />
          </i>
        </div>
      </header>
      {warnings.map((warning) => (
        <p className="cd-group-note" key={warning}>
          <AlertCircle size={15} />
          {warning}
        </p>
      ))}
      {items.map((item) => {
        const { Icon, tone, label } = formatMeta(item.formatLabel || "");
        const pending = clientQueue(item) === "pending";
        return (
          <button type="button" className="pl-review cd-sequence-item" key={item.id} onClick={() => open(item.id)}>
            <span className="pl-kind">
              <span data-tone={tone}>
                <Icon size={16} />
              </span>
            </span>
            <span className="cd-item-main">
              <span className="pl-title cd-group-item-name">{item.name}</span>
              <small>
                {[label, item.channelLabel, item.categoryLabel, item.dueDate ? shortDay(item.dueDate) : "Sem data"].filter(Boolean).join(" · ")}
              </small>
            </span>
            <ApprovalSteps steps={clientSteps(item)} />
            <span className={pending ? "pc-manage cd-item-go" : "pl-text cd-item-go"}>{pending ? "Revisar" : "Ver"}</span>
          </button>
        );
      })}
    </section>
  );
}

/** Os conteúdos por pacote: a mesma linha e a mesma trilha da aba Aprovações do plano. */
export function ClientContentList({ groups, open }: { groups: ClientPackage[]; open: (id: string) => void }) {
  const [queue, setQueue] = useState<ClientQueue | "all">("all");
  const all = groups.flatMap((group) => group.items).filter((item) => !isProblem(item));
  const count = (key: ClientQueue | "all") => (key === "all" ? all.length : all.filter((item) => clientQueue(item) === key).length);
  // Quem respondeu o último da fila não fica olhando para uma lista vazia.
  const current = count(queue) ? queue : "all";
  const shown = groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !isProblem(item) && (current === "all" || clientQueue(item) === current)),
    }))
    .filter((group) => group.items.length);
  return (
    <section className="pl-page pc-page cd-package-list" aria-label="Conteúdos por pacote">
      {all.length > 1 ? (
        <div className="pl-queues">
          {QUEUES.filter(({ key }) => key === "all" || count(key)).map(({ key, label }) => (
            <button type="button" key={key} aria-pressed={current === key} onClick={() => setQueue(key)}>
              {label} <strong>{count(key)}</strong>
            </button>
          ))}
        </div>
      ) : null}
      {shown.map((group) => (
        <PackageSection key={group.id} group={group} open={open} />
      ))}
      {!all.length ? (
        <div className="pl-surface pl-empty">
          <strong>Tudo certo por aqui</strong>
          <p>Nenhum conteúdo aguardando revisão.</p>
        </div>
      ) : null}
    </section>
  );
}

const MARK_KINDS: Record<string, CalendarMark["kind"]> = { captacao: "Captação", producao: "Entrega" };
/** O nome do pacote sem o "Sugestão de captação:" que o sistema põe na frente. */
export function calendarMark(event: DashboardEvent): CalendarMark {
  const kind =
    MARK_KINDS[event.eventType.split(":")[0]] ||
    (/captação/i.test(event.title) ? "Captação" : /prazo de criação|entrega do pacote/i.test(event.title) ? "Entrega" : "Marco do plano");
  return { date: event.date, kind, label: event.title.replace(/^(Sugestão de captação|Prazo de criação):\s*/i, "") };
}

type CalendarItem = CalendarTask & { item: DashboardItem };
const CLIENT_FIELDS = ["formato", "etapa"] as const;

/** O calendário de Tarefas, com os conteúdos do cliente e o que falta em cada um. */
export function ClientCalendar({
  items,
  events,
  month,
  open,
}: {
  items: DashboardItem[];
  events: DashboardEvent[];
  month?: string;
  open: (id: string) => void;
}) {
  const visible = useMemo(() => items.filter((item) => !isProblem(item)), [items]);
  const tasks = useMemo(
    () =>
      visible.map(
        (item): CalendarItem => ({
          id: item.id,
          name: item.name,
          projectId: "",
          status: item.status as TaskStatus,
          dueDate: item.dueDate || undefined,
          formatTagIds: item.formatLabel ? [item.formatLabel] : [],
          channelTagIds: [],
          comments: [],
          images: [],
          item,
        }),
      ),
    [visible],
  );
  const formats = useMemo(
    () => [...new Set(tasks.flatMap((task) => task.formatTagIds))].map((label) => ({ id: label, label }) as Tag),
    [tasks],
  );
  const marks = useMemo(() => events.map(calendarMark), [events]);
  return (
    <div className="os-tasks">
      <div className="task-workspace">
        <PlanCalendar
          preferredMonth={month}
          tasks={tasks}
          formatTags={formats}
          canEdit={false}
          cardFields={[...CLIENT_FIELDS]}
          noun={["publicação", "publicações"]}
          marks={marks}
          stage={(task) => currentStep(task.item)}
          onMove={() => {}}
          onOpen={(task) => open(task.id)}
        />
      </div>
    </div>
  );
}
