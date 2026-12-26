import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
beforeAll(async () => {
  await db.exec("create role service_role; create role anon; create role authenticated; create table public.tasks (id int primary key, comments jsonb not null default '[]');");
  await db.exec(readFileSync("supabase/migrations/20270101090000_dashboard_leve.sql", "utf8"));
}, 30000);
afterAll(() => db.close());

it("devolve quem mexeu e quando, na ordem, sem os textos", async () => {
  const comments = [
    { id: "a", kind: "activity", fieldKey: "created", authorMemberId: "m1", createdAt: "1", author: "Sistema", text: "" },
    { id: "b", kind: "activity", fieldKey: "description", authorMemberId: "m1", createdAt: "2", oldValue: "texto longo", newValue: "outro texto" },
    { id: "c", kind: "activity", fieldKey: "dueDate", createdAt: "3", oldValue: "2026-12-01", newValue: "2026-12-09" },
    { id: "d", authorMemberId: "m2", createdAt: "4", text: "Comentário da equipe", attachments: [{ url: "x" }] },
  ];
  await db.query("insert into tasks values (1, $1), (2, '[]'), (3, 'null')", [JSON.stringify(comments)]);
  const { rows } = await db.query<{ dashboard_comments: unknown }>("select t.dashboard_comments from tasks t order by id");
  expect(rows.map((row) => row.dashboard_comments)).toEqual([[
    { kind: "activity", fieldKey: "created", authorMemberId: "m1", createdAt: "1" },
    { kind: "activity", fieldKey: "description", authorMemberId: "m1", createdAt: "2" },
    { kind: "activity", fieldKey: "dueDate", createdAt: "3", oldValue: "2026-12-01", newValue: "2026-12-09" },
    { authorMemberId: "m2", createdAt: "4" },
  ], [], []]);
});

it("só o servidor pode chamar", async () => {
  const can = async (role: string) => (await db.query<{ ok: boolean }>("select has_function_privilege($1, 'public.dashboard_comments(public.tasks)', 'execute') ok", [role])).rows[0].ok;
  expect([await can("service_role"), await can("anon"), await can("authenticated")]).toEqual([true, false, false]);
});
