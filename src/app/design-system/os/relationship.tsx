"use client";
import { useState, useSyncExternalStore } from "react";
import { AdminShell } from "@/components/admin-shell";
import { BroadcastsView } from "@/components/broadcasts-view";
import { NotificationsView } from "@/components/notifications-view";
import { PublicSurvey, PublicSurveyMessage } from "@/components/public-survey";
import { SurveyManager } from "@/components/survey-manager";
import { VzLoading } from "@/components/vz/loading";
import { todayIso } from "@/lib/dates";
import { groupNotifications } from "@/lib/notification-groups";
import type { SendRequest } from "@/lib/send-request";
import { questionsForTemplate } from "@/lib/survey-templates";
import { TASK_STATUSES, type Notification, type Survey } from "@/lib/types";
import type { AutomationSettings } from "@/lib/whatsapp/messages";
import type { Broadcast } from "@/lib/whatsapp/service";
import { composeFastestNotice, composeMissingInfoDigest, composeOverdueDigest } from "@/lib/whatsapp/team-notices";
import { MEMBROS, USUARIO } from "../previa/mock";
import { dropOldDemo, readDemo, writeDemo } from "./demo-store";
import { GROUPS, sampleBroadcasts, sampleClients, sampleNotifications, sampleOverview, sampleSettings, sampleSurveys } from "./relationship-sample";
import { sampleReport } from "./sample";

type Whats = { settings: AutomationSettings; broadcasts: Broadcast[] };
const stamp = () => sampleReport().nowIso;
const KEYS = { notices: "demo-notices-", whats: "demo-whats-", surveys: "demo-surveys-formatos-" };
const notices = () => readDemo<Notification[]>(KEYS.notices + stamp(), sampleNotifications().items);
const whats = () => readDemo<Whats>(KEYS.whats + stamp(), { settings: sampleSettings(), broadcasts: sampleBroadcasts() });
const surveys = () => readDemo<Survey[]>(KEYS.surveys + stamp(), sampleSurveys());
const save = (key: keyof typeof KEYS, value: unknown) => writeDemo(KEYS[key] + stamp(), value);

/** O envio simulado anda com o relógio: o que já passou da hora conta como enviado. */
function delivered(broadcast: Broadcast): Broadcast {
  if (broadcast.status !== "sending") return broadcast;
  const deliveries = broadcast.deliveries.map((item) => (item.status === "pending" && Date.parse(item.scheduledAt) <= Date.now() ? { ...item, status: "sent", sentAt: item.scheduledAt } : item));
  return { ...broadcast, deliveries, status: deliveries.some((item) => item.status === "pending") ? "sending" : "done" };
}

function teamNotices() {
  const { tasks, projects } = sampleReport();
  const context = sampleNotifications().tasks;
  const nameOf = (id: string) => projects.find((project) => project.id === id)?.name || "";
  const today = todayIso();
  const late = tasks.filter((task) => context[task.id]?.overdue);
  const missing = tasks.filter((task) => task.status !== "finalizado" && (!task.dueDate || !task.channelTagIds?.length));
  return [
    { type: "overdue", title: "Demandas atrasadas", body: composeOverdueDigest(late.map((task) => ({ name: task.name, projectName: nameOf(task.projectId), lateDays: Math.round((Date.parse(today) - Date.parse(task.dueDate!)) / 86_400_000), statusLabel: TASK_STATUSES.find((status) => status.value === task.status)?.label || "", assigneeName: MEMBROS.find((member) => member.id === task.assigneeId)?.name }))) },
    { type: "info", title: "Demandas sem informação", body: composeMissingInfoDigest([{ person: "Cynthia Almeida", items: missing.map((task) => ({ name: task.name, projectName: nameOf(task.projectId), missing: task.dueDate ? ["sem canal"] : ["sem prazo"] })) }]) },
    { type: "fastest", title: "O mais rápido da equipe", body: composeFastestNotice([{ memberId: "m2", name: "Erika Iorrana", averageMs: 9 * 3_600_000, deliveries: 21 }, { memberId: "m1", name: "Cynthia Almeida", averageMs: 13 * 3_600_000, deliveries: 12 }]) },
  ].filter((item) => item.body);
}

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

/** Responde no lugar do servidor, com os mesmos formatos. Nada sai do navegador. */
const demoRequest: SendRequest = async (input, init) => {
  const url = String(input).split("?")[0];
  const method = init?.method || "GET";
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  await new Promise((resolve) => window.setTimeout(resolve, 180));
  const ok = (value: unknown, status = 200) => Response.json(value, { status });
  const fail = (error: string, status = 400) => Response.json({ error }, { status });

  if (url === "/api/notifications") {
    if (method === "GET") {
      const all = notices();
      return ok({ notifications: all.slice(0, 60), unread: groupNotifications(all).filter((group) => group.unread).length, people: MEMBROS });
    }
    const readAt = new Date().toISOString();
    save("notices", notices().map((item) => (body.all || body.ids?.includes(item.id) ? { ...item, readAt: item.readAt || readAt } : item)));
    return ok({ ok: true });
  }
  if (url === "/api/members") return ok({ members: MEMBROS });
  if (url === "/api/announcements") return ok({ announcement: {} }, 201);
  if (url === "/api/uploads") return ok({ url: await readFile((init?.body as FormData).get("file") as File) });

  if (url === "/api/whatsapp/settings") {
    const current = whats();
    const { paused, enabled, reminders, team } = current.settings;
    const settings = method === "PATCH" ? { ...current.settings, ...body } : { ...current.settings, ...body, paused, enabled, reminders, team };
    save("whats", { ...current, settings });
    return ok({ settings, pending: sampleOverview().totals.queued });
  }
  if (url === "/api/whatsapp/groups") return ok({ groups: GROUPS });
  if (url === "/api/whatsapp/team") {
    if (method === "GET") return ok({ notices: teamNotices() });
    const current = whats();
    if (method === "POST") return ok({ queued: teamNotices().filter((item) => current.settings.team[item.type === "info" ? "missingInfo" : (item.type as "overdue" | "fastest")]).length });
    if (body.enabled && !body.groupId) return fail("Escolha o grupo da equipe antes de ligar os avisos.");
    save("whats", { ...current, settings: { ...current.settings, team: body } });
    return ok({ team: body });
  }
  if (url.startsWith("/api/whatsapp/broadcasts")) {
    const current = whats();
    const list = current.broadcasts.map(delivered);
    if (method === "GET") return ok({ broadcasts: list });
    if (method === "DELETE") {
      const id = url.split("/").at(-1);
      save("whats", { ...current, broadcasts: list.map((item) => (item.id === id ? { ...item, status: "cancelled", deliveries: item.deliveries.map((delivery) => (delivery.status === "pending" ? { ...delivery, status: "skipped" } : delivery)) } : item)) });
      return ok({ ok: true });
    }
    const id = crypto.randomUUID();
    const start = Date.now();
    const broadcast: Broadcast = delivered({ id, title: body.title || "Comunicado", variations: body.variations, mediaUrl: body.mediaUrl || undefined, mediaType: body.mediaType, intervalSeconds: body.intervalSeconds, status: "sending", createdAt: new Date(start).toISOString(), deliveries: body.projectIds.map((projectId: string, i: number) => ({ projectId, status: "pending", scheduledAt: new Date(start + i * body.intervalSeconds * 1000).toISOString() })) });
    save("whats", { ...current, broadcasts: [broadcast, ...list] });
    return ok({ id, queued: body.projectIds.length, withoutGroup: [] }, 201);
  }

  const now = new Date().toISOString();
  if (url === "/api/surveys") {
    const survey: Survey = { id: crypto.randomUUID(), projectId: body.projectId, title: body.title, description: "", status: "draft", token: crypto.randomUUID(), questions: questionsForTemplate(body.template, () => crypto.randomUUID()), responses: [], createdAt: now, updatedAt: now };
    save("surveys", [survey, ...surveys()]);
    return ok({ survey }, 201);
  }
  if (url.startsWith("/api/surveys/")) {
    const id = url.split("/").at(-1);
    if (method === "DELETE") save("surveys", surveys().filter((item) => item.id !== id));
    else save("surveys", surveys().map((item) => (item.id === id ? { ...item, ...body, updatedAt: now } : item)));
    return ok({ ok: true, survey: surveys().find((item) => item.id === id) });
  }
  if (url.startsWith("/api/p/")) {
    const token = url.split("/").at(-1);
    if (!surveys().some((item) => item.token === token && item.status === "published")) return fail("Pesquisa indisponível.", 404);
    save("surveys", surveys().map((item) => (item.token === token ? { ...item, responses: [...item.responses, { id: crypto.randomUUID(), respondentName: body.respondentName?.trim() || undefined, answers: body.answers, createdAt: now }] } : item)));
    return ok({ ok: true });
  }
  return fail("Não existe na prévia.", 404);
};

const subscribe = () => () => {};
const useReady = () => useSyncExternalStore(subscribe, () => true, () => false);

function Screen({ area, start }: { area: "notificacoes" | "comunicados" | "pesquisas"; start?: string }) {
  const [data] = useState(() => {
    dropOldDemo(stamp());
    return { projects: sampleReport().projects, notices: notices(), tasks: sampleNotifications().tasks, whats: whats(), surveys: surveys(), overview: sampleOverview(), clients: sampleClients() };
  });
  if (area === "notificacoes") return <NotificationsView initialNotifications={data.notices} tasks={data.tasks} members={MEMBROS} projects={data.projects} today={todayIso()} preview request={demoRequest} />;
  if (area === "pesquisas") return <SurveyManager initialSurveys={data.surveys} projects={data.projects} initialSurveyId={start} linkBase="/design-system/os/pesquisas/formulario/" request={demoRequest} />;
  return <BroadcastsView clients={data.clients} configured initialBroadcasts={data.whats.broadcasts.map(delivered)} initialAutomation={data.whats.settings} initialPending={data.overview.totals.queued} overview={data.overview} initialTab={start} preview request={demoRequest} />;
}

export function DemoRelationship(props: { area: "notificacoes" | "comunicados" | "pesquisas"; start?: string }) {
  const ready = useReady();
  return (
    <AdminShell active={props.area} user={USUARIO} preview request={demoRequest}>
      {ready ? <Screen {...props} /> : <VzLoading label="Abrindo prévia…" />}
    </AdminShell>
  );
}

function Form({ token }: { token: string }) {
  const [survey] = useState(() => surveys().find((item) => item.token === token));
  const project = sampleReport().projects.find((item) => item.id === survey?.projectId);
  const avatar = { url: project?.avatarUrl, color: project?.avatarColor };
  if (survey?.status === "published" && project) return <PublicSurvey survey={{ ...survey, responses: [] }} projectName={project.name} projectAvatar={avatar} request={demoRequest} />;
  const closed = survey?.status === "closed";
  return (
    <main className="ps-root">
      <PublicSurveyMessage projectName={project?.name || "Vizantu"} projectAvatar={avatar} dog="pastor" title={closed ? "Esta pesquisa foi encerrada" : "Esta pesquisa não está aberta"} detail={closed ? "Ela não recebe mais respostas. Se você ainda queria responder, fale com a equipe da Vizantu no grupo." : "Publique a pesquisa na prévia para abrir este link."} />
    </main>
  );
}
export function DemoSurveyForm({ token }: { token: string }) {
  return useReady() ? <Form token={token} /> : <VzLoading label="Abrindo formulário…" />;
}
