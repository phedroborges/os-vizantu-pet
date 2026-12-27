import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const PROJECT = "48a143a3-b060-4089-b513-818cac40669f";
let role = "dono";
const saved = vi.fn();
vi.mock("@/lib/authz", () => ({
  requireUser: async (roles: string[]) => (roles.includes(role) ? { role } : NextResponse.json({}, { status: 403 })),
  isResponse: (value: unknown) => value instanceof Response, podeAbrirProjeto: () => true,
}));
vi.mock("@/lib/service/tintim", () => ({ saveReading: saved, readEvidence: async () => undefined }));
const context = { params: Promise.resolve({ id: PROJECT }) };
beforeEach(() => { role = "dono"; saved.mockReset(); });

it("só o dono envia a leitura, e arquivo errado não é guardado", async () => {
  const { PUT } = await import("../src/app/api/projects/[id]/service/leitura/route");
  const send = () => PUT(new NextRequest("https://app.test/x", { method: "PUT", body: "{}" }), context);
  expect((await send()).status).toBe(400);
  role = "designer";
  expect((await send()).status).toBe(403);
  expect(saved).not.toHaveBeenCalled();
});
it("as conversas pedem a permissão do atendimento e o pedido da própria tela", async () => {
  const { GET } = await import("../src/app/api/projects/[id]/service/provas/route");
  expect((await GET(new NextRequest("https://app.test/x?mes=2026-12"), context)).status).toBe(404);
  role = "designer";
  expect((await GET(new NextRequest("https://app.test/x?mes=2026-12", { headers: { "x-vizantu": "provas" } }), context)).status).toBe(403);
});
