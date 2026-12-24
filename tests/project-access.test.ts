import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const { auth, read, write } = vi.hoisted(() => ({ auth: vi.fn(), read: vi.fn(), write: vi.fn() }));
vi.mock("@/lib/authz", () => ({ requireUser: auth, isResponse: (value: unknown) => value instanceof NextResponse }));
vi.mock("@/lib/client-access", () => ({ clientBlock: read, setClientBlock: write }));
import { GET, PUT } from "../src/app/api/projects/[id]/access/route";
const params = { params: Promise.resolve({ id: "p1" }) };
const put = (body: unknown) => PUT(new NextRequest("http://localhost/api/projects/p1/access", { method: "PUT", body: JSON.stringify(body) }), params);
beforeEach(() => { vi.clearAllMocks(); auth.mockResolvedValue({ id: "owner", role: "dono" }); read.mockResolvedValue({ blocked: false, reason: "" }); });

it("só o dono vê e muda o acesso do cliente", async () => {
  auth.mockResolvedValue(NextResponse.json({}, { status: 403 }));
  expect((await GET(new NextRequest("http://localhost"), params)).status).toBe(403);
  expect((await put({ blocked: true, reason: "x" })).status).toBe(403);
  expect(auth).toHaveBeenCalledWith(["dono"]); expect(read).not.toHaveBeenCalled(); expect(write).not.toHaveBeenCalled();
});
it("pausar exige motivo; liberar não", async () => {
  expect((await put({ blocked: true, reason: "  " })).status).toBe(400); expect((await put({ blocked: "sim" })).status).toBe(400);
  expect(write).not.toHaveBeenCalled();
  expect(await (await put({ blocked: true, reason: " Atraso " })).json()).toEqual({ blocked: true, reason: "Atraso" });
  expect(write).toHaveBeenCalledWith("p1", true, "Atraso", "owner");
  expect((await put({ blocked: false })).status).toBe(200);
});
