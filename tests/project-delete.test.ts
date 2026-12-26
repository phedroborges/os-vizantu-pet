import { NextRequest, NextResponse } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
const { auth, remove } = vi.hoisted(() => ({ auth: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/authz", () => ({ requireUser: auth, isResponse: (value: unknown) => value instanceof NextResponse, podeAbrirProjeto: () => true, semAcesso: vi.fn() }));
vi.mock("@/lib/storage", () => ({ deleteProject: remove, updateProject: vi.fn() }));
import { DELETE } from "../src/app/api/projects/[id]/route";
const erase = () => DELETE(new NextRequest("http://localhost/api/projects/p1", { method: "DELETE" }), { params: Promise.resolve({ id: "p1" }) });
beforeEach(() => { vi.clearAllMocks(); auth.mockResolvedValue({ id: "dono", role: "dono" }); });

it("só o dono exclui projeto", async () => {
  auth.mockResolvedValue(NextResponse.json({}, { status: 403 }));
  expect((await erase()).status).toBe(403);
  expect(auth).toHaveBeenCalledWith(["dono"]); expect(remove).not.toHaveBeenCalled();
});
it("com lançamento no Financeiro, explica por que não exclui", async () => {
  remove.mockRejectedValue(new Error('update or delete on table "projects" violates foreign key constraint "finance_entries_project_id_fkey" on table "finance_entries"'));
  const blocked = await erase();
  expect([blocked.status, (await blocked.json()).error]).toEqual([409, expect.stringContaining("lançamentos no Financeiro")]);
  remove.mockResolvedValue(true); expect((await erase()).status).toBe(200);
  remove.mockResolvedValue(false); expect((await erase()).status).toBe(404);
});
