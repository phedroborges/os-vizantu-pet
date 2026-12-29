import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const { notify } = vi.hoisted(() => ({ notify: vi.fn() }));
const task = { id: "t1", projectId: "p1", name: "Banho", assigneeId: "ana", lists: [] as string[] };
vi.mock("@/lib/current-user", () => ({
  getCurrentUser: async () => ({ id: "dono", name: "Dono", email: "", role: "dono", aiEnabled: false, active: true, accessibleProjectIds: "all", accessibleListKinds: "all" }),
}));
vi.mock("@/lib/storage", () => ({
  TaskRuleError: class extends Error {}, notifyTaskAssigned: notify,
  getTask: async () => task, updateTask: async (_id: string, patch: { assigneeId?: string }) => ({ ...task, assigneeId: patch.assigneeId ?? task.assigneeId }),
}));
import { PATCH } from "../src/app/api/tasks/[id]/route";

const save = (body: object) => PATCH(new NextRequest("http://localhost/api", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "t1" }) });

it("compara sempre com o responsável anterior, também quando a edição não troca ninguém", async () => {
  expect((await save({ name: "Banho e tosa" })).status).toBe(200);
  expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ assigneeId: "ana" }), "dono", "ana");
  await save({ assigneeId: "bia" });
  expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ assigneeId: "bia" }), "dono", "ana");
});
