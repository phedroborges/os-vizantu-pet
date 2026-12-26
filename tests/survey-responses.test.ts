import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/lib/supabase-client", () => ({ getSupabase: getDb }));
import { getSurvey, submitSurveyResponse, updateSurvey } from "@/lib/storage";

type Row = Record<string, string>;
let row: Row;
beforeEach(() => {
  row = { id: "s1", title: "__survey__:p1:Pesquisa", created_at: "2026-12-26T12:00:00+00:00", updated_at: "2026-12-26T12:00:00+00:00",
    content: JSON.stringify({ projectId: "p1", title: "Pesquisa", description: "", status: "published", token: "tok", questions: [], responses: [] }) };
  getDb.mockReturnValue(createClient("https://database.example", "test", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: async (input, init) => {
    const url = new URL(String(input));
    // Um respiro antes de cada operação, para as respostas se cruzarem como num banco de verdade.
    await new Promise((resolve) => setTimeout(resolve, 2));
    const version = url.searchParams.get("updated_at")?.slice(3);
    const match = !version || version === row.updated_at;
    if (init?.method === "PATCH" && match) row = { ...row, ...JSON.parse(String(init.body)) };
    const single = new Headers(init?.headers).get("accept")?.includes("vnd.pgrst.object");
    return Response.json(single ? (match ? row : null) : match ? [row] : []);
  } } }));
});

it("respostas no mesmo instante ficam todas guardadas", async () => {
  await Promise.all(["Ana", "Bia", "Caio", "Duda", "Eva"].map((respondentName) => submitSurveyResponse("tok", { respondentName, answers: [] })));
  expect((await getSurvey("s1"))!.responses.map((response) => response.respondentName).sort()).toEqual(["Ana", "Bia", "Caio", "Duda", "Eva"]);
});

it("editar a pesquisa não apaga a resposta que chegou junto", async () => {
  await Promise.all([updateSurvey("s1", { title: "Nome novo" }), submitSurveyResponse("tok", { respondentName: "Ana", answers: [] })]);
  expect(await getSurvey("s1")).toMatchObject({ title: "Nome novo", responses: [{ respondentName: "Ana" }] });
});
