import { expect, it, vi } from "vitest";
import type { UserRole } from "@/lib/types";

let role: UserRole = "dono";
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "eu", role, active: true }) }));
vi.mock("@/lib/storage", () => ({ listContracts: async () => [], contractsWithClient: async (list: unknown) => list, createContract: vi.fn() }));

it("a lista de contratos só abre para o dono", async () => {
  const { GET } = await import("@/app/api/contracts/route");
  expect((await GET()).status).toBe(200);
  for (role of ["gestor", "social_media", "diretor_criativo", "agente"] as UserRole[]) expect([role, (await GET()).status]).toEqual([role, 403]);
});
