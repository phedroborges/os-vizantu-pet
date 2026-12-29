import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/lib/supabase-client", () => ({ getSupabase: getDb }));
vi.mock("@/lib/whatsapp/queue", async (original) => ({ ...(await original<typeof import("@/lib/whatsapp/queue")>()), queueApprovalNotice: vi.fn(), queueStandaloneNotice: vi.fn() }));
import { addClientReviewer, ApprovalRoundError, clientMaterialLink, clientPlanView, createTask, duplicateTask, openPlanApprovalRound, requestTaskDateChange, submitPlanApprovalResponse, updateTask } from "@/lib/storage";
import { TASK_STATUSES } from "@/lib/types";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
const plan = (id: string, month: string | null, project = "client") => ({ id, project_id: project, title: id, kind: "content", status: "draft", source: "native", period_month: month, track: "organic" });
const task = (id: string, planId: string) => ({ id, project_id: "client", plan_id: planId, name: id, kind: "conteudo", status: "rascunho", due_date: "2026-09-10", format_tag_ids: [], channel_tag_ids: [], category_tag_ids: [], comments: [], status_history: [], created_at: "2026-09-01T12:00:00Z", updated_at: "2026-09-01T12:00:00Z" });
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-15T12:00:00Z"));
  tables = {
    projects: [{ id: "client", name: "Casa Caramelo" }],
    plans: [plan("september", "2026-09"), plan("october", "2026-10"), plan("november", "2026-11"), plan("december", "2026-12"), plan("campaign", null), plan("foreign", "2026-10", "other")],
    tasks: [task("old", "september"), task("current", "october"), task("future", "november")],
  };
  getDb.mockReturnValue(createClient("https://database.example", "test", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (input, init) => {
    const url = new URL(String(input)); const table = url.pathname.split("/").at(-1)!;
    if (table === "append_task_comments") {
      const { p_task_id, p_comments } = JSON.parse(String(init?.body));
      const target = tables.tasks.find((row) => row.id === p_task_id);
      if (target) target.comments = [...(target.comments as unknown[]), ...p_comments];
      return Response.json(target ? [target] : []);
    }
    const rows = tables[table] ||= [];
    const matches = (row: Row) => [...url.searchParams].every(([key, value]) => {
      if (value.startsWith("eq.")) return String(row[key]) === value.slice(3);
      if (value.startsWith("in.(")) return value.slice(4, -1).split(",").includes(String(row[key]));
      if (value.startsWith("neq.")) return String(row[key]) !== value.slice(4);
      return true;
    });
    let result = rows.filter(matches);
    if (init?.method === "PATCH") {
      const patch = JSON.parse(String(init.body)); result.forEach(row => Object.assign(row, patch));
    } else if (init?.method === "POST") {
      const payload = JSON.parse(String(init.body));
      const incoming = (Array.isArray(payload) ? payload : [payload]).map(row => ({ id: crypto.randomUUID(), ...row }));
      const mergeKey = table === "plan_item_approvals" ? "task_id" : table === "project_communication" ? "project_id" : "id";
      if (new Headers(init.headers).get("prefer")?.includes("resolution=merge-duplicates")) {
        result = incoming.map(row => {
          const current = rows.find(existing => existing[mergeKey] === row[mergeKey]);
          if (current) { Object.assign(current, row); return current; }
          rows.push(row); return row;
        });
      } else { result = incoming; rows.push(...result); }
    }
    const single = new Headers(init?.headers).get("accept")?.includes("vnd.pgrst.object");
    return Response.json(single ? result[0] || null : result);
  } } }));
});
afterEach(() => vi.useRealTimers());

describe("planos na persistência e no portal", () => {
  it("vídeo de captação pronto para criação fica com quem edita o pacote", async () => {
    const pack = { plan_id: "october", label: "Reels", sequence_order: 0, recording_assignee_id: "dono", editing_assignee_id: "dono", created_at: "2026-10-01T12:00:00Z" };
    tables.plan_captacoes = [{ ...pack, id: "gravado", package_kind: "capture" }, { ...pack, id: "criado", package_kind: "creation" }];
    const video = (id: string, captacao: string) => ({ ...task(id, "october"), status: "aguardando_captacao", captacao_id: captacao, assignee_id: "design" });
    tables.tasks.push(video("v1", "gravado"), video("v2", "criado"));
    const ready = await updateTask("v1", { status: "pronto_para_criacao" });
    expect(ready).toMatchObject({ assigneeId: "dono", assigneeSource: "captacao" });
    expect(ready?.statusHistory.at(-1)).toMatchObject({ status: "pronto_para_criacao", assigneeId: "dono" });
    expect((await updateTask("v2", { status: "pronto_para_criacao" }))?.assigneeId).toBe("design");
    // Outra edição não devolve a demanda: só a entrada em pronto para criação.
    await updateTask("v1", { assigneeId: "outra" });
    expect((await updateTask("v1", { name: "V1 · Novo tema" }))?.assigneeId).toBe("outra");
  });

  it("cria qualquer tarefa no mês atual e preserva plano explícito", async () => {
    const automatic = await createTask({ projectId: "client", name: "Sem prazo" });
    expect(automatic.planId).toBe("october");
    const selected = await createTask({ projectId: "client", name: "Novembro", planId: "november", dueDate: "2026-10-20" });
    expect(selected.planId).toBe("november");
    await expect(createTask({ projectId: "client", name: "Inválida", planId: "foreign" })).rejects.toThrow("deste cliente");
  });
  it("tira o nome do cliente do título ao criar e ao renomear", async () => {
    expect((await createTask({ projectId: "client", name: "Agenda | Casa Caramelo" })).name).toBe("Agenda");
    expect((await updateTask("current", { name: "V1 · Banho | Casa Caramelo" }))?.name).toBe("V1 · Banho");
  });
  it("com orgânico e pago no mesmo mês, tarefa solta e portal ficam com o orgânico", async () => {
    tables.plans.unshift({ ...plan("october-paid", "2026-10"), track: "paid" });
    expect((await createTask({ projectId: "client", name: "Solta" })).planId).toBe("october");
    expect((await createTask({ projectId: "client", name: "Anúncio", planId: "october-paid" })).planId).toBe("october-paid");
    tables.tasks.forEach(row => { row.status = "aprovacao_copy"; });
    const view = await clientPlanView("client");
    expect(view.items.map(i => i.id)).toContain("current");
    expect(view.items.map(i => i.name)).not.toContain("Anúncio");
    expect(view.plans.map(p => p.id)).toContain("october-paid");
  });
  it("trocar prazo não transfere; transferir preserva prazo e registra histórico", async () => {
    expect((await updateTask("current", { dueDate: "2026-12-01" }))?.planId).toBe("october");
    const moved = await updateTask("old", { planId: "october" }, "author");
    expect(moved?.planId).toBe("october"); expect(moved?.dueDate).toBe("2026-09-10");
    expect(moved?.comments).toEqual(expect.arrayContaining([expect.objectContaining({ fieldKey: "planId", oldValue: "september", newValue: "october" })]));
  });
  it("impede edição e aprovação de mês encerrado, inclusive com link antigo", async () => {
    await expect(updateTask("old", { status: "aprovacao_copy" })).rejects.toThrow("encerrado");
    await expect(submitPlanApprovalResponse({ projectId: "client", taskId: "old", status: "approved", reviewerName: "Maria" })).rejects.toThrow("encerrado");
    await expect(updateTask("current", { planId: "september" })).rejects.toThrow("encerrado");
  });
  it("o servidor entrega somente o mês atual ou o plano escolhido e nunca mistura clientes", async () => {
    tables.tasks.forEach(row => { row.status = "aprovacao_copy"; });
    const view = await clientPlanView("client");
    expect(view.items.map(i => i.id)).toEqual(["current"]);
    expect(view.plans.map(p => p.id)).not.toContain("september");
    expect(view.plans.map(p => p.id)).not.toContain("foreign");
    expect((await clientPlanView("client", "november")).items.map(i => i.id)).toEqual(["future"]);
    expect((await clientPlanView("client", "foreign")).items.map(i => i.id)).toEqual(["current"]);
  });

  it("só o que está para aprovação sai do servidor; do resto vai a conta do que ele já respondeu", async () => {
    const statuses = TASK_STATUSES.map(({ value }) => value);
    tables.tasks = statuses.map(status => ({ ...task(status, "october"), status, name: `Interno ${status}` }));
    tables.plan_item_approvals = [{ task_id: "aprovado", status: "approved", review_version: 100 }];
    const view = await clientPlanView("client");
    expect(view.items.map(i => i.status).sort()).toEqual(["aprovacao_copy", "para_aprovacao"]);
    expect(view.answered).toContainEqual({ id: "aprovado", result: "approved" });
    expect(view.answered.map(entry => entry.id)).not.toContain("rascunho");
    expect(JSON.stringify(view)).not.toContain("Interno em_criacao");
  });

  it("pedir outra data só vale para o que está para aprovação", async () => {
    const ask = () => requestTaskDateChange({ projectId: "client", taskId: "current", reviewerName: "Ana", requestedDate: "2026-10-20" });
    expect(await ask()).toBeUndefined();
    tables.tasks[1].status = "aprovacao_copy";
    expect(await ask()).toBeTruthy();
  });

  describe("conteúdo incompleto não chega ao cliente", () => {
    const full = "**Direcionamento**\nMostrar\n\n**Roteiro**\nCena 1\n\n**Legenda**\nTexto";
    const semRoteiro = "**Direcionamento**\nMostrar\n\n**Legenda**\nTexto";
    beforeEach(() => { tables.plan_item_approvals = []; tables.plan_approval_events = []; });
    const status = (id: string) => tables.tasks.find(row => row.id === id)?.status;
    it("trocar o status, criar e enviar o plano inteiro param no que falta", async () => {
      Object.assign(tables.tasks[1], { description: semRoteiro, format_tag_ids: ["f1"] });
      tables.tasks.push({ ...task("ready", "october"), description: full, format_tag_ids: ["f1"] });
      await expect(updateTask("current", { status: "aprovacao_copy" })).rejects.toThrow("falta: roteiro");
      await expect(updateTask("current", { status: "para_aprovacao", driveLink: "https://drive.test/a" })).rejects.toThrow("falta: roteiro");
      await expect(createTask({ projectId: "client", name: "Novo", kind: "conteudo", planId: "october", status: "para_aprovacao" })).rejects.toThrow("falta:");
      const failure = await openPlanApprovalRound("october", "copy").catch(error => error);
      expect(failure).toBeInstanceOf(ApprovalRoundError);
      expect(failure.blockers).toEqual(["current: falta roteiro"]);
      expect([status("current"), status("ready")]).toEqual(["rascunho", "rascunho"]);
      expect(tables.plan_item_approvals).toEqual([]);
    });
    it("o motivo no campo Roteiro libera o envio; a cópia volta para rascunho", async () => {
      Object.assign(tables.tasks[1], { description: semRoteiro + "\n\n**Roteiro**\nSem roteiro: só cenas.", format_tag_ids: ["f1"] });
      tables.tags = [{ id: "f1", kind: "formato", label: "Reels" }, { id: "f2", kind: "formato", label: "Estático" }];
      expect(await openPlanApprovalRound("october", "copy", ["current"])).toMatchObject({ opened: 1 });
      expect(status("current")).toBe("aprovacao_copy");
      expect((await duplicateTask("current"))?.status).toBe("rascunho");
      await expect(updateTask("current", { description: semRoteiro })).rejects.toThrow("não foi salva");
      // Um tipo de peça só, e só da lista. Trocar o tipo solta o valor combinado antes.
      await expect(updateTask("current", { formatTagIds: ["f1", "f2"] })).rejects.toThrow("Escolha só um");
      await expect(updateTask("current", { formatTagIds: ["apagado"] })).rejects.toThrow("não existe mais");
      const current = () => tables.tasks.find((row) => row.id === "current")!;
      current().paid_as = "nenhum";
      await updateTask("current", { isAd: true });
      expect(current()).toMatchObject({ is_ad: true, paid_as: "nenhum" });
      await updateTask("current", { formatTagIds: ["f2"] });
      expect(current()).toMatchObject({ format_tag_ids: ["f2"], paid_as: null });
    });
  });

  it("abrir o portal não aprova sozinho o que passou do prazo sem o cliente ser avisado", async () => {
    tables.project_communication = [{ project_id: "client", approval_deadline_days: 7 }];
    tables.tasks.push({
      ...task("expired", "october"), status: "aprovacao_copy", updated_at: "2026-10-01T12:00:00Z",
      status_history: [{ status: "aprovacao_copy", enteredAt: "2026-10-01T12:00:00Z", exitedAt: null }],
    });
    tables.plan_item_approvals = [{ task_id: "expired", status: "pending", review_version: 1, updated_at: "2026-10-01T12:00:00Z" }];
    await clientPlanView("client");
    expect(tables.tasks.find(row => row.id === "expired")?.status).toBe("aprovacao_copy");
    expect(tables.plan_item_approvals[0].status).toBe("pending");
  });

  it("o portal recebe o dia do prazo contado do aviso do WhatsApp", async () => {
    tables.project_communication = [{ project_id: "client", approval_deadline_days: 7, whatsapp_group_id: "grupo", notify_enabled: true }];
    tables.whatsapp_settings = [{ id: 1, settings: { enabled: true, reminders: true } }];
    tables.tasks.push({
      ...task("waiting", "october"), status: "aprovacao_copy", updated_at: "2026-10-01T12:00:00Z", due_date: null,
      status_history: [{ status: "aprovacao_copy", enteredAt: "2026-10-01T12:00:00Z", exitedAt: null }],
    });
    tables.plan_item_approvals = [{ task_id: "waiting", status: "pending", review_version: 1, updated_at: "2026-10-01T12:00:00Z" }];
    const deadline = async () => (await clientPlanView("client")).items.find((item) => item.id === "waiting")?.approvalDeadline;
    expect(await deadline()).toBeNull();
    tables.whatsapp_messages = [{ id: "m1", project_id: "client", kind: "approval", status: "sent", sent_at: "2026-10-02T12:00:00Z", dedupe_key: "approval:client:m1" }];
    expect(await deadline()).toBe("2026-10-09T12:00:00.000Z");
    expect((await clientPlanView("client")).approvalAutoRelease).toBe(true);
  });

  it("guarda cada pessoa uma vez e só entrega o material do próprio cliente na fase da arte", async () => {
    expect(await addClientReviewer("client", " João  Silva ")).toBe("João Silva");
    expect(await addClientReviewer("client", "joao silva")).toBe("João Silva");
    expect(await addClientReviewer("client", "Maria")).toBe("Maria");
    expect((await clientPlanView("client")).reviewers).toEqual(["João Silva", "Maria"]);
    tables.tasks.push({ ...task("art", "october"), drive_link: "https://drive.google.com/drive/folders/abc" });
    tables.plan_item_approvals = [{ task_id: "art", status: "pending", review_version: 1 }];
    expect(await clientMaterialLink("client", "art")).toBeNull();
    tables.plan_item_approvals[0].review_version = 100;
    expect(await clientMaterialLink("client", "art")).toBeNull();
    tables.tasks.at(-1)!.status = "para_aprovacao";
    expect(await clientMaterialLink("client", "art")).toContain("folders/abc");
    expect(await clientMaterialLink("outro", "art")).toBeNull();
  });

  it("duas respostas ao mesmo tempo viram uma só; a outra recebe o aviso", async () => {
    tables.tasks.push({ ...task("twice", "october"), status: "aprovacao_copy", status_history: [{ status: "aprovacao_copy", enteredAt: "2026-10-14T12:00:00Z", exitedAt: null }] });
    tables.plan_item_approvals = [{ task_id: "twice", status: "pending", review_version: 1, updated_at: "2026-10-14T12:00:00Z" }];
    tables.plan_approval_responses = [];
    tables.plan_approval_events = [];
    const answer = (status: "approved" | "rejected") => submitPlanApprovalResponse({ projectId: "client", taskId: "twice", status, reviewerName: "Maria", comment: "Ok", reviewVersion: 1 });
    const results = await Promise.allSettled([answer("approved"), answer("rejected")]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find(result => result.status === "rejected")).toMatchObject({ reason: { message: "Este conteúdo já foi revisado nesta rodada." } });
    expect(tables.plan_approval_responses).toHaveLength(1);
    expect(tables.plan_approval_events.filter(event => event.action !== "reopened")).toHaveLength(1);
  });
});
