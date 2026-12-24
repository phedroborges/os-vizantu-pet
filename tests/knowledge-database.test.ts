import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const migration = readFileSync("supabase/migrations/20261224110000_base_de_conhecimento.sql", "utf8");
const mcpMigration = readFileSync("supabase/migrations/20261224140000_mcp_completo.sql", "utf8");
beforeAll(async () => {
  await db.exec(`
    create table projects (id uuid primary key default gen_random_uuid(), name text);
    create table members (id uuid primary key default gen_random_uuid(), name text);
    create table knowledge_docs (id uuid primary key default gen_random_uuid(), title text not null, content text not null default '');
    insert into projects (name) values ('A'); insert into members (name) values ('Dono');
    insert into knowledge_docs (title) values ('Antigo'), ('__survey__:{}');
  `);
  await db.exec(migration);
  await db.exec(mcpMigration);
  await db.exec(mcpMigration);
}, 30000);
afterAll(() => db.close());

it("documento antigo continua fechado, e rodar de novo não muda nada", async () => {
  const read = async () => (await db.query("select area, topic, shared from knowledge_docs where title = 'Antigo'")).rows;
  expect(await read()).toEqual([{ area: "vizantu", topic: "processos", shared: false }]);
  await db.exec("update knowledge_docs set shared = true where title = 'Antigo'");
  await db.exec(migration);
  expect(await read()).toEqual([{ area: "vizantu", topic: "processos", shared: true }]);
});
it("aprendizado de cliente exige cliente, e a sugestão do sistema não duplica", async () => {
  await expect(db.query("insert into knowledge_learnings (area, text, source) values ('cliente', 'regra', 'equipe')")).rejects.toThrow();
  await expect(db.query("insert into knowledge_learnings (area, project_id, text, source) select 'pet', id, 'regra', 'equipe' from projects")).rejects.toThrow();
  const insert = "insert into knowledge_learnings (area, project_id, text, source, source_key) select 'cliente', id, 'regra', 'aprovacao', 'motivo:a' from projects";
  await db.query(insert);
  await expect(db.query(insert)).rejects.toThrow();
});
it("desligar a IA leva o registro de acesso e guarda o que ela ensinou", async () => {
  await db.exec(`
    insert into ai_connections (name, provider, member_id, key_hash, key_hint) select 'Claude', 'claude', id, 'h', 'abcd' from members;
    insert into ai_access_log (connection_id, action) select id, 'leu' from ai_connections;
    insert into knowledge_learnings (area, text, source, connection_id) select 'pet', 'da ia', 'ia', id from ai_connections;
    delete from ai_connections;
  `);
  expect((await db.query("select 1 from ai_access_log")).rows).toHaveLength(0);
  expect((await db.query("select connection_id from knowledge_learnings where text = 'da ia'")).rows).toEqual([{ connection_id: null }]);
});
it("nenhuma tabela nova fica aberta para o navegador", async () => {
  const { rows } = await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relname in ('knowledge_learnings', 'ai_connections', 'ai_access_log')");
  expect(rows.map((row) => row.relrowsecurity)).toEqual([true, true, true]);
});
it("mcp completo libera gemini, can_write e novas ações no log", async () => {
  await db.exec(`
    insert into ai_connections (name, provider, member_id, key_hash, key_hint, can_write) select 'Gemini', 'gemini', id, 'h2', 'efgh', false from members;
    insert into ai_access_log (connection_id, action, detail) select id, 'financeiro', '2026-12' from ai_connections where provider = 'gemini';
    insert into ai_access_log (connection_id, action, detail) select id, 'criou', 'V1 · Teste' from ai_connections where provider = 'gemini';
  `);
  expect((await db.query("select provider, can_write from ai_connections where provider = 'gemini'")).rows).toEqual([{ provider: "gemini", can_write: false }]);
  expect((await db.query<{ action: string }>("select action from ai_access_log order by id")).rows.map((r) => r.action)).toEqual(["financeiro", "criou"]);
});
