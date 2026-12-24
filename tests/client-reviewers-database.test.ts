import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const migration = readFileSync("supabase/migrations/20261223170000_pessoas_que_aprovam.sql", "utf8");
beforeAll(async () => {
  await db.exec(`
    create table projects (id uuid primary key default gen_random_uuid(), name text);
    create table tasks (id uuid primary key default gen_random_uuid(), project_id uuid references projects(id) on delete cascade);
    create table plan_approval_responses (id uuid primary key default gen_random_uuid(), task_id uuid references tasks(id) on delete cascade, reviewer_name text not null, created_at timestamptz default now());
    insert into projects (name) values ('A'), ('B');
    insert into tasks (project_id) select id from projects;
    insert into plan_approval_responses (task_id, reviewer_name)
      select t.id, n from tasks t join projects p on p.id = t.project_id, unnest(array['João', 'joão ', 'Maria', 'Cliente', 'Aprovação automática (prazo)', '  ']) n where p.name = 'A';
  `);
  await db.exec(migration);
}, 30000);
afterAll(() => db.close());

it("quem já respondeu entra na lista uma vez só, sem os nomes do sistema", async () => {
  const { rows } = await db.query<{ project: string; name: string }>("select p.name as project, lower(r.name) as name from client_reviewers r join projects p on p.id = r.project_id order by 2");
  expect(rows).toEqual([{ project: "A", name: "joão" }, { project: "A", name: "maria" }]);
});
it("pode rodar de novo e não aceita a mesma pessoa duas vezes no cliente", async () => {
  await db.exec(migration);
  expect((await db.query("select 1 from client_reviewers")).rows).toHaveLength(2);
  const a = "(select id from projects where name = 'A')", b = "(select id from projects where name = 'B')";
  await expect(db.query(`insert into client_reviewers (project_id, name) values (${a}, 'MARIA')`)).rejects.toThrow();
  await db.query(`insert into client_reviewers (project_id, name) values (${b}, 'Maria')`);
});
