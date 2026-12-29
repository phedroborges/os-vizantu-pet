"use client";
import Link from "next/link";
import { useState, useEffect, useSyncExternalStore } from "react";
import { ClientDashboard, type DashboardItem } from "@/components/client-dashboard";
import type { DriveMedia } from "@/lib/drive-media";
import { PlanoDetailView, type PlanSnapshot } from "@/components/plano-detail-view";
import type { Plan, Task, Project, PlanItemApproval, PlanApprovalResponse, PlanCaptacao } from "@/lib/types";
import { formatRequiresCapture, taskStatusAfterClientDecision, canReviewItem } from "@/lib/approval-workflow";
import { organizeClientPackages } from "@/lib/client-packages";
import { serializeDescription, emptySections, parseDescription } from "@/lib/description-sections";
import { moveMonth, todayIso } from "@/lib/dates";
import { addDays } from "@/lib/plan-schedule";
import { monthlyPlanTitle, isPlanClosed } from "@/lib/plan-month";
import { CANAIS, CATEGORIAS, FORMATOS, MEMBROS, USUARIO, CORES_STATUS } from "../../previa/mock";
import { PlanosView } from "@/components/planos-view";
import { readDemo, writeDemo } from "../demo-store";

export function demoPlans(projects: Project[], now: string) {
  const month = todayIso().slice(0, 7);
  return projects.flatMap((p) =>
    ["now", "old", ...(p.id === "pet-0" ? ["next", "campaign"] : [])].map((key): Plan => {
      const periodMonth =
        key === "campaign" ? undefined : moveMonth(month, key === "old" ? -1 : key === "next" ? 1 : 0);
      return {
        id: p.id + "-" + key,
        projectId: p.id,
        periodMonth,
        title: periodMonth ? monthlyPlanTitle(p.name, periodMonth) : "Campanha de prevenção",
        kind: "content",
        status: key === "old" ? "completed" : key === "next" ? "draft" : "active",
        source: "native",
        createdAt: now,
        updatedAt: now,
      };
    }),
  );
}
export function demoContents(tasks: Task[]) {
  const seed = tasks.find((t) => t.projectId === "pet-0")!;
  const result = tasks.map((t) => {
    const advanced = ["para_aprovacao", "revisao", "finalizado"].includes(t.status);
    const brief = t.name.split(" · ").pop();
    return {
      ...t,
      planKind: "content" as const,
      captacaoId: t.planId + "-" + t.formatTagIds[0],
      assigneeSource: t.assigneeId === "m2" || t.assigneeId === "m5" ? ("captacao" as const) : ("manual" as const),
      description:
        t.description ||
        serializeDescription({
          ...emptySections(),
          direcionamento: "Mostrar às famílias como a equipe prepara a consulta. Tema da publicação: " + brief + ".",
          roteiro:
            "Abrir com um pet chegando à clínica. Mostrar a recepção e acompanhar a equipe até a sala de atendimento. Encerrar com um convite para conhecer o espaço.",
          legenda: "Cada visita começa com acolhimento. Fale com a nossa equipe e agende o próximo cuidado do seu pet.",
          referencia: "https://www.instagram.com/p/exemplo/\nhttps://www.youtube.com/watch?v=exemplo",
        }),
      driveLink: advanced
        ? location.origin + "/design-system/os/planos/" + t.planId + "/material?nome=" + encodeURIComponent(t.name)
        : undefined,
    };
  });
  return [
    ...result,
    ...["Vacinação em dia", "Como proteger seu filhote", "Convite para a feira de adoção"].map((name, i): Task => ({
      ...seed,
      id: "pl-extra-" + i,
      name,
      planId: i === 2 ? undefined : "pet-0-campaign",
      status: "rascunho",
      driveLink: undefined,
      dueDate: undefined,
      description: i === 0 ? "Apresentar a campanha de vacinação e explicar como agendar." : "",
      comments: [],
      statusHistory: [],
      formatTagIds: ["f" + (i + 1)],
    })),
  ];
}

function clientKey(id: string) {
  return "os-plan-portal-" + id;
}
// Na prévia não sai WhatsApp: o prazo de 7 dias conta de quando o plano foi aberto.
const demoDeadline = () => new Date(Date.now() + 7 * 86_400_000).toISOString();
type ClientData = { name: string; items: DashboardItem[]; responses: PlanApprovalResponse[]; reviewers?: string[] };
// Artes de mentira, para ver o material dentro do portal sem usar o Drive.
const sampleArt = (label: string, from: string, to: string) =>
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#g)"/><text x="80" y="1160" font-family="sans-serif" font-size="92" font-weight="700" fill="#fff">${label}</text><text x="80" y="1240" font-family="sans-serif" font-size="42" fill="#fff">Arte de exemplo da prévia</text></svg>`,
  );
const SAMPLE_ART: DriveMedia[] = [
  { id: "arte-1", name: "Tela 1", kind: "image", src: sampleArt("Tela 1", "#7033df", "#e07bd0") },
  { id: "arte-2", name: "Tela 2", kind: "image", src: sampleArt("Tela 2", "#1b7f79", "#8fd694") },
  { id: "arte-3", name: "Tela 3", kind: "image", src: sampleArt("Tela 3", "#c2502b", "#f3b562") },
];
function seedState(tasks: Task[], plan: Plan): PlanSnapshot {
  const packages: PlanCaptacao[] = FORMATOS.filter((tag) =>
    tasks.some((t) => t.captacaoId === plan.id + "-" + tag.id),
  ).map((tag, i) => ({
    label: tag.label,
    id: plan.id + "-" + tag.id,
    planId: plan.id,
    packageKind: tag.id === "f1" ? "capture" : "creation",
    sequenceOrder: i,
    recordingAssigneeId: tag.id === "f1" ? "m4" : undefined,
    editingAssigneeId: "m2",
    createdAt: plan.createdAt,
  }));
  const responses: PlanApprovalResponse[] = [],
    approvals: PlanItemApproval[] = [];
  for (const t of tasks) {
    const status = t.status;
    if (status === "rascunho") continue;
    const material = ["para_aprovacao", "finalizado", "aprovado"].includes(status);
    const approved = status === "aprovado" || status === "finalizado";
    const pending = status === "aprovacao_copy" || status === "para_aprovacao";
    const decision = status === "ajuste" ? ("changes_requested" as const) : ("approved" as const);
    approvals.push({
      taskId: t.id,
      status: pending ? "pending" : decision,
      reviewVersion: material ? 100 : 1,
      updatedAt: t.updatedAt,
    });
    if (status !== "aprovacao_copy")
      responses.push({
        id: t.id + "-copy",
        taskId: t.id,
        status: decision,
        reviewerName: "Marina Prado",
        reviewVersion: 1,
        createdAt: t.createdAt,
        comment: decision === "changes_requested" ? "Dá para mostrar a equipe antes da consulta?" : undefined,
      });
    if (approved)
      responses.push({
        id: t.id + "-art",
        taskId: t.id,
        status: "approved",
        reviewerName: "Marina Prado",
        reviewVersion: 100,
        createdAt: t.updatedAt,
      });
  }
  // Cada pacote fica pronto alguns dias antes da primeira publicação.
  const dates = Object.fromEntries(
    packages.flatMap((p) => {
      const first = tasks.flatMap((t) => (t.captacaoId === p.id && t.dueDate ? [t.dueDate] : [])).sort()[0];
      return first ? [[p.id, addDays(first, p.packageKind === "capture" ? -5 : -3)]] : [];
    }),
  );
  return { tasks, packages, dates, responses, approvals };
}
function readPortal<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function applyClientResponses(state: PlanSnapshot, responses: PlanApprovalResponse[]) {
  for (const r of responses) {
    if (state.responses.some((s) => s.id === r.id)) continue;
    const a = state.approvals.find((a) => a.taskId === r.taskId);
    const t = state.tasks.find((t) => t.id === r.taskId);
    if (!a || !t || a.status !== "pending" || a.reviewVersion !== r.reviewVersion) continue;
    a.status = r.status;
    state.responses.push(r);
    t.status = taskStatusAfterClientDecision(
      r.reviewVersion >= 100 ? "creative" : "copy",
      r.status,
      t.formatTagIds.includes("f1"),
    );
  }
}

type Props = {
  id?: string;
  aba?: string;
  pacote?: string;
  client?: string;
  create?: boolean;
  month?: string;
  creative?: boolean;
  projects: Project[];
  tasks: Task[];
  plans: Plan[];
  storageKey: string;
};
export function DemoPlans({ id, aba, pacote, client, create, month, creative, projects, tasks, plans, storageKey }: Props) {
  const plan = plans.find((p) => p.id === id),
    project = projects.find((p) => p.id === plan?.projectId);
  const key = "os-packages-" + storageKey + id;
  const [initial, setInitial] = useState(() => {
    if (!plan) return;
    const items = tasks.filter((t) => t.planId === plan.id).map((t) => ({ ...t }));
    const seed = seedState(items, plan);
    const stored = readDemo(key, seed);
    const saved = { ...stored, dates: { ...seed.dates, ...stored.dates }, tasks: items };
    // O cliente pode ter respondido com a tela da equipe fechada.
    applyClientResponses(saved, readPortal<ClientData | null>(clientKey(plan.id), null)?.responses || []);
    return saved;
  });
  useEffect(() => {
    function transfer(e: Event) {
      const task = (e as CustomEvent<Task>).detail;
      writeDemo(storageKey, [...readDemo<Task[]>(storageKey, tasks).filter((t) => t.id !== task.id), task]);
    }
    function changePlan(e: Event) {
      const { id, plan: next } = (e as CustomEvent<{ id: string; plan?: Plan }>).detail;
      const plansKey = "demo-plans-" + storageKey;
      writeDemo(
        plansKey,
        readDemo<Plan[]>(plansKey, plans).flatMap((p) => (p.id !== id ? [p] : next ? [next] : [])),
      );
    }
    function receive(e: StorageEvent) {
      if (!plan || e.key !== clientKey(plan.id) || !e.newValue) return;
      const client = JSON.parse(e.newValue) as ClientData;
      if (!client.responses.length) return;
      const state = readDemo<PlanSnapshot | undefined>(key, initial);
      if (!state) return;
      applyClientResponses(state, client.responses);
      setInitial(state);
      writeDemo(key, state);
      writeDemo(storageKey, [
        ...readDemo<Task[]>(storageKey, tasks).filter((t) => t.planId !== plan.id),
        ...state.tasks,
      ]);
    }
    window.addEventListener("os-demo-plan-transfer", transfer);
    window.addEventListener("os-demo-plan-change", changePlan);
    window.addEventListener("storage", receive);
    return () => {
      window.removeEventListener("os-demo-plan-transfer", transfer);
      window.removeEventListener("os-demo-plan-change", changePlan);
      window.removeEventListener("storage", receive);
    };
  }, [storageKey, key, plan, plans, tasks, initial]);
  if (!id)
    return (
      <PlanosView
        projects={projects}
        initialPlans={plans}
        initialTasks={tasks}
        formatTags={FORMATOS}
        selectedProjectId={client}
        create={create}
        month={month}
        today={todayIso()}
        currentUserId={USUARIO.id}
        currentUserRole={USUARIO.role}
        canPlan
        preview
        onCreate={(p) => writeDemo("demo-plans-" + storageKey, [p, ...plans])}
      />
    );
  if (!project || !plan || !initial)
    return (
      <p className="pl-empty">
        Plano indisponível nesta sessão. <Link href="/design-system/os/planos">Ver planos</Link>
      </p>
    );
  return (
    <PlanoDetailView
      preview
      plan={plan}
      project={project}
      projectPlans={plans.filter((p) => p.projectId === project.id)}
      initialTab={aba}
      initialPackage={pacote}
      creativeOnly={creative}
      canEdit={!creative}
      canEditTasks
      currentUserId={creative ? "m2" : USUARIO.id}
      initialTasks={initial.tasks}
      initialCaptacoes={initial.packages}
      initialApprovals={initial.approvals}
      approvalResponses={initial.responses}
      captureSuggestions={Object.entries(initial.dates).map(([id, eventDate]) => ({
        id,
        eventDate,
        eventType: "captacao:" + id,
        projectId: project.id,
        title: "Produção",
        createdAt: plan.createdAt,
      }))}
      looseTasks={tasks.filter((t) => t.projectId === project.id && !t.planId)}
      members={MEMBROS}
      formatTags={FORMATOS}
      channelTags={CANAIS}
      categoryTags={CATEGORIAS}
      statusColors={CORES_STATUS}
      onPreview={(state) => {
        const ids = new Set(state.tasks.map((t) => t.id));
        writeDemo(storageKey, [
          ...readDemo<Task[]>(storageKey, tasks).filter(
            (t) => !ids.has(t.id) && (t.planId !== plan.id || (creative && t.assigneeId !== "m2")),
          ),
          ...state.tasks,
        ]);
        if (creative) return;
        writeDemo(key, state);
        if (isPlanClosed(plan)) return;
        // O prazo não recomeça a cada mudança da equipe: vale até a rodada mudar.
        const known = readPortal<ClientData | null>(clientKey(id), null)?.items || [];
        const items = state.tasks.map((t): DashboardItem => {
          const a = state.approvals.find((a) => a.taskId === t.id);
          return {
            id: t.id,
            name: t.name,
            status: t.status,
            planId: id,
            planPeriod: plan.periodMonth,
            planTitle: plan.title,
            planKind: plan.kind,
            description: t.description || null,
            reference: parseDescription(t.description).referencia,
            formatLabel: FORMATOS.find((f) => t.formatTagIds.includes(f.id))?.label || null,
            channelLabel: CANAIS.find((f) => t.channelTagIds.includes(f.id))?.label || null,
            categoryLabel: null,
            captacaoId: t.captacaoId,
            captacaoLabel: state.packages.find((p) => p.id === t.captacaoId)?.label || null,
            dueDate: t.dueDate || null,
            materialLink: t.driveLink || null,
            approvalStatus: a?.status || "pending",
            reviewVersion: a?.reviewVersion || 1,
            updatedAt: t.updatedAt,
            approvalDeadline:
              known.find((k) => k.id === t.id && k.reviewVersion === (a?.reviewVersion || 1))?.approvalDeadline ||
              demoDeadline(),
          };
        });
        localStorage.setItem(
          clientKey(id),
          JSON.stringify({
            name: project.name,
            items: organizeClientPackages(
              items,
              state.packages.map((p) => ({ ...p, date: state.dates[p.id] })),
            ),
            responses: [],
            reviewers: readPortal<ClientData | null>(clientKey(id), null)?.reviewers,
          }),
        );
      }}
    />
  );
}
export type PreviewMaterial = { link: string; files: DriveMedia[] };
type PreviewFolders = { carousel?: PreviewMaterial; video?: PreviewMaterial; art?: PreviewMaterial };

export function DemoPortal({ id, material = {} }: { id: string; material?: PreviewFolders }) {
  const materialFor = (item: DashboardItem) => {
    const format = item.formatLabel || "";
    if (/carrossel/i.test(format)) return material.carousel;
    return /reels|v[ií]deo/i.test(format) ? material.video : material.art;
  };
  const value = useSyncExternalStore(
    () => () => {},
    () => localStorage.getItem(clientKey(id)),
    () => null,
  );
  const data: ClientData | null = value ? JSON.parse(value) : null;
  if (!data?.name) return (
      <p className="pl-empty">
        Abra o plano uma vez para preparar o portal. <Link href={"/design-system/os/planos/" + id}>Abrir o plano</Link>
      </p>
    );
  // O plano de exemplo não tem vídeo na fase da arte: um estático faz esse papel.
  const inCreative = data.items.filter((item) => item.reviewVersion >= 100);
  const videoId =
    material.video && !inCreative.some((item) => /reels/i.test(item.formatLabel || ""))
      ? inCreative.findLast((item) => /est[aá]tico/i.test(item.formatLabel || ""))?.id
      : undefined;
  const items = data.items.map((item) => (item.id === videoId ? { ...item, formatLabel: "Reels" } : item));
  const events = [
    ...new Map(
      data.items.flatMap(({ clientPackageId, clientPackageLabel, clientPackageDate, clientPackageKind }) =>
        clientPackageId && clientPackageDate
          ? [
              [
                clientPackageId,
                {
                  id: "marco-" + clientPackageId,
                  title: clientPackageLabel || "Pacote",
                  date: clientPackageDate,
                  eventType: (clientPackageKind === "capture" ? "captacao:" : "producao:") + clientPackageId,
                },
              ] as const,
            ]
          : [],
      ),
    ).values(),
  ];
  return (
    <>
      <p className="pl-preview">Prévia local · Dados simulados · Nenhuma mensagem será enviada</p>
      <ClientDashboard
        clientName={data.name}
        initialItems={items.map((item) => ({
          ...item,
          materialLink: item.materialLink && (materialFor(item)?.link || item.materialLink),
          approvalDeadline: item.approvalDeadline || demoDeadline(),
        }))}
        initialPlanId={id}
        approvalAutoRelease
        events={events}
        initialScore={null}
        initialReviewers={data.reviewers || ["Marina Prado"]}
        onIdentify={(name) => {
          const snapshot = readPortal(clientKey(id), data);
          snapshot.reviewers = [...(snapshot.reviewers || ["Marina Prado"]), name];
          localStorage.setItem(clientKey(id), JSON.stringify(snapshot));
        }}
        sampleMaterial={(item) =>
          materialFor(item)?.files || (/carrossel/i.test(item.formatLabel || "") ? SAMPLE_ART : SAMPLE_ART.slice(0, 1))
        }
        simulate={(item, status, reviewerName, comment) => {
          const snapshot = readPortal(clientKey(id), data);
          const current = snapshot.items.find((t) => t.id === item.id);
          if (!current || current.reviewVersion !== item.reviewVersion || !canReviewItem(current))
            throw Error("Essa rodada já terminou. Atualize o plano.");
          current.approvalStatus = status;
          current.status = taskStatusAfterClientDecision(
            item.reviewVersion >= 100 ? "creative" : "copy",
            status,
            formatRequiresCapture([item.formatLabel || ""]),
          );
          snapshot.responses.push({
            id: crypto.randomUUID(),
            taskId: item.id,
            status,
            reviewVersion: item.reviewVersion,
            reviewerName,
            comment,
            createdAt: new Date().toISOString(),
          });
          localStorage.setItem(clientKey(id), JSON.stringify(snapshot));
          return { status, taskStatus: current.status, reviewVersion: item.reviewVersion };
        }}
      />
    </>
  );
}
