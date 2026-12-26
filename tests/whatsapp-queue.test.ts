import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/lib/supabase-client", () => ({ getSupabase: getDb }));
vi.mock("@/lib/whatsapp/provider", () => ({ whatsappConfigured: () => true, sendWhatsappText: vi.fn(), sendWhatsappMedia: vi.fn() }));
import { sendWhatsappText } from "@/lib/whatsapp/provider";
import { queueApprovalNotice, queueTaskNotice } from "@/lib/whatsapp/queue";
import { pendingApprovalsByProject, processOutbox } from "@/lib/whatsapp/service";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
// Cada teste anda uma hora no relógio: o intervalo mínimo entre envios da fila
// fica na memória do módulo, e um teste não pode segurar o próximo.
let hour = 12;
const message = (row: Row) => ({ id: crypto.randomUUID(), kind: "approval", group_id: "grupo", status: "pending", scheduled_at: "2026-11-04T12:00:00Z", ...row });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`2026-11-04T${hour++}:00:00-03:00`)); // quarta-feira, dentro da janela
  tables = {
    whatsapp_messages: [],
    whatsapp_settings: [{ id: 1, settings: { enabled: true } }],
    project_communication: [{ project_id: "cliente", whatsapp_group_id: "grupo", notify_enabled: true, approval_deadline_days: 7 }],
  };
  getDb.mockReturnValue(createClient("https://database.example", "test", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (input, init) => {
    const url = new URL(String(input)); const table = url.pathname.split("/").at(-1)!;
    // Tabela que o teste não montou responde como banco fora do ar.
    if (!tables[table]) return Response.json({ message: "banco fora do ar" }, { status: 503 });
    const rows = tables[table];
    const matches = (row: Row) => [...url.searchParams].every(([key, value]) => {
      if (value.startsWith("eq.")) return String(row[key]) === value.slice(3);
      if (value.startsWith("lte.")) return String(row[key]) <= value.slice(4);
      if (value.startsWith("lt.")) return new Date(String(row[key])) < new Date(value.slice(3));
      if (value.startsWith("gte.")) return row[key] != null && new Date(String(row[key])) >= new Date(value.slice(4));
      if (value.startsWith("in.(")) return value.slice(4, -1).split(",").map((item) => item.replace(/"/g, "")).includes(String(row[key]));
      if (value === "not.is.null") return row[key] != null;
      if (value === "is.null") return row[key] == null;
      return true;
    });
    let result = rows.filter(matches);
    if (init?.method === "PATCH") result.forEach((row) => Object.assign(row, JSON.parse(String(init.body))));
    if (init?.method === "POST") {
      const row = JSON.parse(String(init.body)) as Row;
      result = rows.some((existing) => existing.dedupe_key === row.dedupe_key) ? [] : [row];
      rows.push(...result);
    }
    const single = new Headers(init?.headers).get("accept")?.includes("vnd.pgrst.object");
    return Response.json(single ? result[0] ?? null : result);
  } } }));
});
afterEach(() => { vi.useRealTimers(); vi.mocked(sendWhatsappText).mockClear(); });

it("cliente que já recebeu aviso hoje espera o de amanhã; os outros seguem", async () => {
  tables.tasks = []; tables.plans = []; tables.tags = [];
  tables.whatsapp_messages.push(
    message({ project_id: "cliente", dedupe_key: "approval:cliente:enviado", status: "sent", sent_at: "2026-11-04T09:00:00-03:00" }),
    message({ project_id: "cliente", dedupe_key: "approval:cliente:pending" }),
    message({ project_id: "outro", dedupe_key: "approval:outro:pending" }),
  );
  await processOutbox();
  expect(tables.whatsapp_messages.find((row) => row.dedupe_key === "approval:cliente:pending")?.status).toBe("pending");
  expect(tables.whatsapp_messages.find((row) => row.project_id === "outro")?.status).not.toBe("pending");
});

it("um envio que falha não barra o próximo aviso do mesmo cliente", async () => {
  await queueApprovalNotice("cliente");
  const [first] = tables.whatsapp_messages;
  first.scheduled_at = new Date(Date.now() - 1000).toISOString();

  await processOutbox(); // a leitura das tarefas falha antes de a chave ser liberada
  expect(first).toMatchObject({ status: "failed" });
  expect(first.dedupe_key).not.toBe("approval:cliente:pending");

  await queueApprovalNotice("cliente");
  expect(tables.whatsapp_messages.filter((row) => row.status === "pending" && row.dedupe_key === "approval:cliente:pending")).toHaveLength(1);
});

it("a mensagem só lista o que o cliente consegue aprovar no portal", async () => {
  const task = (id: string, status: string, due: string, link: string | null = null) => ({ id, project_id: "cliente", plan_id: "novembro", name: id, status, due_date: due, drive_link: link, description: null, format_tag_ids: [], status_history: [], updated_at: "2026-11-03T12:00:00Z" });
  tables.tasks = [
    task("texto", "aprovacao_copy", "2026-11-20"),
    task("voltou-para-texto", "aprovacao_copy", "2026-11-20"),
    task("ja-passou", "para_aprovacao", "2026-11-01", "https://drive.example/material"),
  ];
  tables.plans = [{ id: "novembro", title: "Plano", period_month: "2026-11", status: "draft", kind: "content", source: "native" }];
  tables.tags = [];
  tables.plan_item_approvals = [
    { task_id: "texto", status: "pending", review_version: 1 },
    { task_id: "voltou-para-texto", status: "pending", review_version: 100 },
    { task_id: "ja-passou", status: "pending", review_version: 100 },
  ];
  expect((await pendingApprovalsByProject()).get("cliente")?.map((item) => item.taskId)).toEqual(["texto"]);
});

it("a tarefa em Para aprovação entra na fila; com a pausa geral ligada, nada entra", async () => {
  tables.whatsapp_settings[0].settings = { enabled: true, paused: true };
  await queueTaskNotice("cliente", "tarefa");
  expect(tables.whatsapp_messages).toHaveLength(0);
  tables.whatsapp_settings[0].settings = { enabled: true };
  await queueTaskNotice("cliente", "tarefa");
  expect(tables.whatsapp_messages.map((row) => row.dedupe_key)).toEqual(["standalone:tarefa:pending"]);
});

it("desligar os avisos segura também o que já estava na fila", async () => {
  tables.whatsapp_settings = [{ id: 1, settings: { enabled: false, reminders: false, team: { enabled: false, groupId: "time" } } }];
  tables.whatsapp_messages.push(
    message({ project_id: "cliente", dedupe_key: "standalone:t1:pending" }),
    message({ project_id: "cliente", kind: "reminder", dedupe_key: "reminder:cliente:hoje", body: "Lembrete" }),
    message({ project_id: null, kind: "team", dedupe_key: "team:hoje", body: "Atrasadas" }),
  );
  expect(await processOutbox()).toBe(0);
  expect(tables.whatsapp_messages.map((row) => row.status)).toEqual(["skipped", "skipped", "skipped"]);
  expect(sendWhatsappText).not.toHaveBeenCalled();
  // Ligado de novo, a mesma tarefa consegue avisar outra vez.
  tables.whatsapp_settings = [{ id: 1, settings: { enabled: true } }];
  await queueTaskNotice("cliente", "t1");
  expect(tables.whatsapp_messages.filter((row) => row.status === "pending")).toHaveLength(1);
});

it("cliente com avisos desligados não recebe; comunicado e Enviar agora saem mesmo assim", async () => {
  tables.whatsapp_settings = [{ id: 1, settings: { enabled: true, reminders: true, team: { enabled: false, groupId: "time" } } }];
  tables.project_communication[0].notify_enabled = false;
  tables.whatsapp_messages.push(
    message({ project_id: "cliente", kind: "reminder", dedupe_key: "reminder:cliente:hoje", body: "Lembrete" }),
    message({ project_id: "cliente", kind: "broadcast", dedupe_key: null, body: "Comunicado" }),
    message({ project_id: null, kind: "team", dedupe_key: "team:hoje:manual-1", body: "Atrasadas" }),
  );
  expect(await processOutbox()).toBe(1);
  expect(tables.whatsapp_messages.map((row) => row.status)).toEqual(["skipped", "sent", "pending"]);
  expect(sendWhatsappText).toHaveBeenCalledWith("grupo", "Comunicado");
});
