"use client";

import { useMemo, useSyncExternalStore } from "react";
import { AdminShell } from "@/components/admin-shell";
import { McpHub } from "@/components/mcp-hub";
import { VzLoading } from "@/components/vz/loading";
import { handleMcp, type McpAccess } from "@/lib/knowledge/mcp";
import { buildBrief } from "@/lib/knowledge/model";
import { todayIso } from "@/lib/dates";
import type { SendRequest } from "@/lib/send-request";
import { demoMe, demoOffice, demoPeople, settingsRequest } from "../demo-settings";

const subscribe = () => () => {};

function previewMcpAccess(memberId: string, canWrite: boolean, canSuggest: boolean): McpAccess {
  const office = demoOffice(memberId);
  const me = office.me;
  return {
    member: { id: me.id, name: me.name, role: me.role as NonNullable<McpAccess["member"]>["role"] },
    canSuggest,
    canWrite,
    clients: async () => office.clients.map((item) => ({ id: item.project.id, name: item.project.name, city: item.project.clientCity, instagram: item.project.clientInstagram })),
    brief: async (clientId, format) => {
      const client = office.clients.find((item) => item.project.id === clientId);
      if (!client) throw new Error("Cliente não encontrado.");
      return buildBrief({ client, docs: office.docs, learnings: office.learnings, format, today: todayIso() });
    },
    clientDetails: async (clientId) => {
      const client = office.clients.find((item) => item.project.id === clientId);
      if (!client) return "Cliente não encontrado.";
      return buildBrief({ client, docs: office.docs, learnings: office.learnings, format: "", today: todayIso() }).text;
    },
    search: async (query) => office.docs.filter((doc) => doc.shared && `${doc.title} ${doc.content}`.toLowerCase().includes(query.toLowerCase())).map((doc) => ({ title: doc.title, text: doc.content })),
    team: async () => office.people.map((person) => ({ id: person.id, name: person.name, role: person.role as NonNullable<McpAccess["member"]>["role"], active: true })),
    plans: async () => [],
    tasks: async (filter) =>
      office.tasks
        .filter((task) => (!filter.projectId || task.projectId === filter.projectId) && (!filter.status || task.status === filter.status))
        .slice(0, filter.limit ?? 20)
        .map((task) => ({
          id: task.id,
          name: task.name,
          projectId: task.projectId,
          projectName: office.clients.find((client) => client.project.id === task.projectId)?.project.name ?? "Cliente",
          status: task.status,
          dueDate: task.dueDate,
          assigneeId: task.assigneeId,
          assigneeName: office.people.find((person) => person.id === task.assigneeId)?.name,
          formats: [],
        })),
    task: async (taskId) => {
      const task = office.tasks.find((item) => item.id === taskId);
      if (!task) return undefined;
      return {
        id: task.id,
        name: task.name,
        projectId: task.projectId,
        projectName: office.clients.find((client) => client.project.id === task.projectId)?.project.name ?? "Cliente",
        status: task.status,
        dueDate: task.dueDate,
        assigneeId: task.assigneeId,
        assigneeName: office.people.find((person) => person.id === task.assigneeId)?.name,
        formats: [],
        channels: [],
        categories: [],
        description: task.description ?? "",
        comments: (task.comments ?? []).map((item) => ({ author: item.author, text: item.text, createdAt: item.createdAt })),
        approvals: [],
      };
    },
    createTask: async (input) => ({
      task: {
        id: "demo-nova",
        name: `V99 · ${input.title}`,
        projectId: input.projectId,
        projectName: office.clients.find((client) => client.project.id === input.projectId)?.project.name ?? "Cliente",
        status: input.status ?? "rascunho",
        dueDate: input.dueDate,
        formats: input.format ? [input.format] : [],
      },
    }),
    updateTask: async (input) => ({ error: `Prévia local: edição de ${input.taskId} simulada sem gravar no banco.` }),
    commentTask: async () => ({ ok: true }),
    deleteTask: async (taskId) => ({ ok: true, removedName: taskId }),
    suggest: async () => "",
    contracts: async () => "## Contratos (prévia)\n- Casa Caramelo · Social Media + Tráfego | status: assinado | R$ 4.500/mês\n- Clínica Patas · Social Media | status: assinado | R$ 3.200/mês",
    finance: async (month) => `## Financeiro — ${month || todayIso().slice(0, 7)} (prévia)\nReceita recorrente prevista: R$ 7.700,00\nCusto de produção da equipe: R$ 2.150,00\nSaldo bruto: R$ 5.550,00`,
    myFinance: async (month) => `## Meu financeiro — ${me.name} (${month || todayIso().slice(0, 7)} · prévia)\nTotal do mês: R$ 1.240,00 (aberto)`,
    log: async () => {},
  };
}

export default function DemoMcpPage() {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const user = useMemo(() => (ready ? demoMe("m4") : undefined), [ready]);
  const people = useMemo(() => (ready ? demoPeople() : undefined), [ready]);
  const request: SendRequest = useMemo(() => {
    const base = settingsRequest("m4");
    return async (url, init) => {
      if (url === "/api/mcp/test") {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        const memberId = typeof body.memberId === "string" && body.memberId ? body.memberId : "m4";
        const member = demoPeople().members.find((item) => item.id === memberId) ?? demoPeople().members[0];
        const started = Date.now();
        const reply = await handleMcp(
          { jsonrpc: "2.0", id: 1, method: body.method, params: (body.params as Record<string, unknown>) ?? {} },
          new Headers(),
          previewMcpAccess(member.id, body.canWrite === true, body.canSuggest !== false),
        );
        return Response.json({
          status: reply.status,
          durationMs: Date.now() - started,
          member: { id: member.id, name: member.name, role: member.role },
          body: reply.body,
        });
      }
      return base(url, init);
    };
  }, []);

  if (!ready || !user || !people) return <VzLoading label="Abrindo prévia do MCP…" />;
  return (
    <AdminShell active="mcp" user={user} preview>
      <McpHub user={user} people={people} request={request} preview />
    </AdminShell>
  );
}
