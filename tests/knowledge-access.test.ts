import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireUser, store, storage, confirm, update } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  store: { createLearning: vi.fn(), updateLearning: vi.fn(), deleteLearning: vi.fn(), listLearnings: vi.fn(), listReviewEvents: vi.fn() },
  storage: { updateMember: vi.fn(), listKnowledgeDocs: vi.fn(), deleteKnowledgeDoc: vi.fn(), updateKnowledgeDoc: vi.fn() },
  confirm: vi.fn(), update: vi.fn(),
}));
vi.mock("@/lib/authz", () => ({
  requireUser, isResponse: (value: unknown) => value instanceof NextResponse,
  podeAbrirProjeto: (user: { accessibleProjectIds: string[] | "all" }, id: string) => user.accessibleProjectIds === "all" || user.accessibleProjectIds.includes(id),
  semAcesso: () => NextResponse.json({ error: "Sem acesso." }, { status: 403 }),
}));
vi.mock("@/lib/knowledge/store", () => store);
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/confirm-login", () => ({ confirmLogin: confirm }));
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({ auth: { admin: { updateUserById: update } } }) }));
import { POST as teach } from "../src/app/api/knowledge/learnings/route";
import { DELETE as drop, PATCH as decide } from "../src/app/api/knowledge/learnings/[id]/route";
import { DELETE as dropDoc } from "../src/app/api/knowledge/[id]/route";
import { PATCH as patchMe } from "../src/app/api/me/route";
import { POST as password } from "../src/app/api/me/password/route";
import { PATCH as patchMember } from "../src/app/api/members/[id]/route";

const owner = { id: "dono", name: "Dono", role: "dono", accessibleProjectIds: "all" };
const team = { id: "eu", name: "Cynthia", role: "social_media", accessibleProjectIds: ["a"] };
const send = (body: unknown) => new NextRequest("http://localhost/api", { method: "POST", body: JSON.stringify(body) });
const at = (id: string) => ({ params: Promise.resolve({ id }) });
beforeEach(() => {
  vi.resetAllMocks();
  requireUser.mockResolvedValue(owner);
  store.listLearnings.mockResolvedValue([]);
  store.listReviewEvents.mockResolvedValue([]);
  store.createLearning.mockImplementation(async (input) => ({ id: "novo", ...input }));
  storage.listKnowledgeDocs.mockResolvedValue([]);
});

describe("ensinar", () => {
  it("do dono vale na hora; da equipe espera", async () => {
    await teach(send({ text: "Capa curta", area: "pet" }));
    expect(store.createLearning).toHaveBeenLastCalledWith(expect.objectContaining({ status: "valendo", decidedBy: "dono" }));
    requireUser.mockResolvedValue(team);
    await teach(send({ text: "Capa curta", area: "cliente", projectId: "a", status: "valendo" }));
    expect(store.createLearning).toHaveBeenLastCalledWith(expect.objectContaining({ status: "pendente", origin: "Cynthia", createdBy: "eu", decidedBy: undefined }));
  });
  it("ninguém ensina sobre cliente que não abre", async () => {
    requireUser.mockResolvedValue(team);
    expect((await teach(send({ text: "Capa curta", area: "cliente", projectId: "b" }))).status).toBe(403);
    expect(store.createLearning).not.toHaveBeenCalled();
  });
  it("aprovar é só do dono, e o que o sistema percebeu vira registro na decisão", async () => {
    const event = (taskId: string) => ({ taskId, taskName: taskId, projectId: "a", action: "changes_requested", comment: "Vídeo muito longo", createdAt: "2026-12-01" });
    store.listReviewEvents.mockResolvedValue([event("1"), event("2")]);
    const id = "motivo:a:video-muito-longo";
    expect((await decide(send({ status: "valendo" }), at(id))).status).toBe(200);
    expect(requireUser).toHaveBeenCalledWith(["dono"]);
    expect(store.createLearning).toHaveBeenCalledWith(expect.objectContaining({ sourceKey: id, status: "valendo", text: "Fazer vídeos mais curtos.", decidedBy: "dono" }));
    expect((await decide(send({ status: "valendo" }), at("motivo:a:inventado"))).status).toBe(404);
    expect((await decide(send({ status: "talvez" }), at(id))).status).toBe(400);
  });
  it("a equipe retira só a própria sugestão, e só antes da decisão", async () => {
    requireUser.mockResolvedValue(team);
    store.listLearnings.mockResolvedValue([{ id: "1", createdBy: "eu", status: "pendente" }, { id: "2", createdBy: "eu", status: "valendo" }, { id: "3", createdBy: "x", status: "pendente" }]);
    const statuses = [];
    for (const id of ["1", "2", "3", "4"]) statuses.push((await drop(send({}), at(id))).status);
    expect(statuses).toEqual([200, 403, 403, 404]);
    expect(store.deleteLearning.mock.calls).toEqual([["1"]]);
  });
  it("não apaga uma pesquisa pelo endereço dos documentos", async () => {
    expect((await dropDoc(send({}), at("pesquisa"))).status).toBe(404);
    expect(storage.deleteKnowledgeDoc).not.toHaveBeenCalled();
  });
});

describe("perfil e membros", () => {
  it("a pessoa muda nome e foto, nunca o próprio cargo", async () => {
    requireUser.mockResolvedValue(team);
    await patchMe(send({ name: " Cynthia  A. ", role: "dono", active: true }));
    expect(storage.updateMember).toHaveBeenCalledWith("eu", { name: "Cynthia A.", avatarUrl: undefined });
    expect((await patchMe(send({ role: "dono" }))).status).toBe(400);
    expect((await patchMe(send({ avatarUrl: "javascript:alert(1)" }))).status).toBe(400);
  });
  it("troca a senha só com a atual certa", async () => {
    confirm.mockResolvedValue("invalid");
    expect((await password(send({ current: "errada", next: "nova-senha" }))).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
    confirm.mockResolvedValue("confirmed");
    update.mockResolvedValue({ error: null });
    expect((await password(send({ current: "certa", next: "curta" }))).status).toBe(400);
    expect((await password(send({ current: "certa", next: "nova-senha" }))).status).toBe(200);
    expect(update).toHaveBeenCalledWith("dono", { password: "nova-senha" });
  });
  it("o dono não se tranca para fora e cargo inventado não entra", async () => {
    expect((await patchMember(send({ active: false }), at("dono"))).status).toBe(400);
    expect((await patchMember(send({ role: "gestor" }), at("dono"))).status).toBe(400);
    expect((await patchMember(send({ role: "chefe" }), at("eu"))).status).toBe(400);
    expect(storage.updateMember).not.toHaveBeenCalled();
    storage.updateMember.mockResolvedValue(team);
    expect((await patchMember(send({ role: "gestor" }), at("eu"))).status).toBe(200);
  });
});
