import { beforeEach, expect, it, vi } from "vitest";

const guard = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error("REDIRECT " + url); } }));
vi.mock("@/lib/page-guard", () => ({ requirePageAccess: guard }));
vi.mock("@/lib/storage", () => ({ listTasks: async () => [], listMembers: async () => [] }));
vi.mock("@/components/admin-shell", () => ({ AdminShell: () => null }));
vi.mock("@/components/ranking-report", () => ({ RankingReport: () => null }));

import RankingPage from "../src/app/ranking/page";

const open = (query: Record<string, string>) => RankingPage({ searchParams: Promise.resolve(query) });
beforeEach(() => guard.mockReset());

it.each(["dono", "gestor"])("%s vai para a aba Equipe, no mesmo período", async (role) => {
  guard.mockResolvedValue({ role });
  await expect(open({})).rejects.toThrow("REDIRECT /?aba=equipe&periodo=mes");
  await expect(open({ periodo: "7d" })).rejects.toThrow("REDIRECT /?aba=equipe&periodo=7d");
  await expect(open({ de: "2026-12-01", ate: "2026-12-10" })).rejects.toThrow("REDIRECT /?aba=equipe&de=2026-12-01&ate=2026-12-10");
});

it.each(["social_media", "diretor_criativo"])("%s continua na página", async (role) => {
  guard.mockResolvedValue({ role });
  await expect(open({})).resolves.toBeTruthy();
});
