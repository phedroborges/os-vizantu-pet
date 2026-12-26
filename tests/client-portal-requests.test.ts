import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const { change } = vi.hoisted(() => ({ change: vi.fn() }));
vi.mock("@/lib/client-access", () => ({ requireClientAccess: async () => "p1" }));
vi.mock("@/lib/storage", () => ({ requestTaskDateChange: change }));
import { POST } from "../src/app/api/c/date-change/route";
import { todayIso } from "../src/lib/dates";

const ask = (requestedDate: string) => POST(new NextRequest("http://localhost/api/c/date-change", { method: "POST", body: JSON.stringify({ taskId: "t1", reviewerName: "Ana", requestedDate }) }));
beforeEach(() => { change.mockReset().mockResolvedValue({ id: "t1" }); });

it("pedido de nova data só vale de hoje em diante", async () => {
  const past = await ask("2020-01-01");
  expect(past.status).toBe(400);
  expect((await past.json()).error).toContain("já passou");
  expect(change).not.toHaveBeenCalled();
  expect((await ask(todayIso())).status).toBe(200);
});
