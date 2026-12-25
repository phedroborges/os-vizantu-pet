import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { readForm } from "@/lib/crm/form";
import { readMessage } from "@/lib/crm/message";

const db = new PGlite();
const migration = readFileSync("supabase/migrations/20261225030000_crm.sql", "utf8");
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table projects (id uuid primary key default gen_random_uuid(), name text);
    create table members (id uuid primary key default gen_random_uuid(), name text);
  `);
  await db.exec(migration);
  await db.exec("update crm_stages set name = 'Entrada' where position = 1");
  await db.exec(migration);
}, 30000);
afterAll(() => db.close());
beforeEach(() => db.exec("truncate crm_contacts, crm_chats, crm_consents cascade"));

const at = "2026-12-24T12:00:00.000Z";
const lead = (over: Record<string, unknown> = {}, dados: Record<string, unknown> = {}) => ({
  evento: "lead_etapa", versao: "completa", lead_id: "lead-um-0001", etapa: 1, etapa_id: "contato", total_etapas: 8,
  dados: { nome: "Ana Teste", whatsapp: "(64) 99999-0001", aceite: true, ...dados },
  consentimento: { aceito: true, texto: "Autorizo o contato.", aceito_em: at }, origem: { utm_source: "ig", utm_medium: "paid_social", utm_campaign: "Campanha A" }, ...over,
});
async function send(body: unknown) {
  const read = readForm(body, "203.0.113.9", Date.parse(at));
  if ("error" in read) throw new Error(read.error);
  return (await db.query<{ r: { deal_id: string; fresh: boolean } }>("select crm_receive_form($1) r", [JSON.stringify(read.input)])).rows[0].r;
}
const one = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows[0];
const count = async (table: string) => Number((await one(`select count(*) n from ${table}`)).n);

it("rodar de novo não duplica nem desfaz as etapas do funil", async () => {
  expect((await db.query("select name from crm_stages order by position")).rows).toEqual(["Entrada", "Em conversa", "Reunião marcada", "Proposta enviada", "Contrato"].map((name) => ({ name })));
  expect(await count("crm_settings")).toBe(1);
});
it("cada etapa do formulário completa o mesmo lead", async () => {
  const first = await send(lead());
  await send(lead({ etapa: 3, etapa_id: "negocio" }, { email: "ana@exemplo.com", negocio: "Pet Teste", tipo: ["Pet shop", "Clínica"] }));
  const last = await send(lead({ evento: "lead_completo", etapa: 8, etapa_id: "ciencia" }, { email: "ana@exemplo.com", negocio: "Pet Teste", tipo: ["Pet shop"], cidade: "Mineiros", uf: "GO" }));
  expect(last.deal_id).toBe(first.deal_id);
  expect([await count("crm_contacts"), await count("crm_deals"), await count("crm_forms"), await count("crm_consents")]).toEqual([1, 1, 1, 1]);
  expect(await one("select state, step, total, answers->>'negocio' negocio from crm_forms")).toEqual({ state: "completo", step: 8, total: 8, negocio: "Pet Teste" });
  expect(await one("select business, business_types, city, phone, phone_key from crm_contacts")).toEqual({ business: "Pet Teste", business_types: ["Pet shop"], city: "Mineiros", phone: "5564999990001", phone_key: "556499990001" });
  expect(await one("select channel, paid, status from crm_deals")).toEqual({ channel: "meta_ads", paid: true, status: "aberto" });
  // Uma etapa atrasada não desfaz o que já chegou.
  await send(lead({ etapa: 2, etapa_id: "email" }));
  expect(await one("select state, step from crm_forms")).toEqual({ state: "completo", step: 8 });
  expect((await one("select count(*) n from crm_events where kind = 'formulario'")).n).toBe(1);
});
it("a mesma pessoa em outro formulário não vira outro lead nem perde o que já tinha", async () => {
  const first = await send(lead({}, { negocio: "Nome certo", tipo: ["Pet shop"] }));
  const again = await send(lead({ lead_id: "lead-dois-0002", origem: { utm_source: "google", utm_medium: "cpc" } }, { nome: "Outra pessoa", whatsapp: "(64) 9999-0001", negocio: "Trocado", cidade: "Jataí" }));
  expect(again).toEqual({ deal_id: first.deal_id, fresh: false });
  expect(await one("select name, business, city from crm_contacts")).toEqual({ name: "Ana Teste", business: "Nome certo", city: "Jataí" });
  expect((await one("select channel from crm_deals")).channel).toBe("meta_ads");
  expect((await db.query("select channel from crm_forms order by created_at, id")).rows).toHaveLength(2);
});
it("quem errou o número e voltou corrige o próprio cadastro", async () => {
  await send(lead());
  await send(lead({}, { whatsapp: "(64) 99999-0002" }));
  expect(await one("select phone from crm_contacts")).toEqual({ phone: "5564999990002" });
});
it("quem disse que não era o que procurava sai do funil, e volta se mudar de ideia", async () => {
  await send(lead());
  await send(lead({ evento: "lead_desqualificado", etapa: 8, etapa_id: "ciencia" }));
  expect(await one("select status, lost_auto, lost_reason from crm_deals")).toEqual({ status: "perdido", lost_auto: true, lost_reason: "Não era o que procurava" });
  await send(lead({ lead_id: "lead-tres-0003", evento: "lead_completo", versao: "simples", etapa: 1, total_etapas: 1 }));
  expect(await count("crm_deals")).toBe(1);
  expect(await one("select status, lost_auto, lost_reason, closed_at from crm_deals")).toEqual({ status: "aberto", lost_auto: false, lost_reason: null, closed_at: null });
});
it("quem já é cliente e preenche de novo abre outro negócio", async () => {
  const first = await send(lead());
  await db.exec("update crm_deals set status = 'ganho', closed_at = now()");
  const again = await send(lead({ lead_id: "lead-dois-0002" }));
  expect(again.fresh).toBe(true);
  expect(again.deal_id).not.toBe(first.deal_id);
  expect(await count("crm_contacts")).toBe(1);
});
it("a autorização não muda depois de gravada e sobrevive ao lead apagado", async () => {
  await send(lead());
  expect(await one("select text, ip, phone from crm_consents")).toEqual({ text: "Autorizo o contato.", ip: "203.0.113.9", phone: "5564999990001" });
  await expect(db.exec("update crm_consents set text = 'outro'")).rejects.toThrow(/autorização/);
  await db.exec("delete from crm_contacts");
  expect([await count("crm_deals"), await count("crm_forms"), await count("crm_consents")]).toEqual([0, 0, 1]);
});

const message = (id: string, over: Record<string, unknown> = {}, text = "oi", past = false) =>
  readMessage({ Info: { ID: id, Chat: "556499990001@s.whatsapp.net", IsFromMe: false, IsGroup: false, PushName: "Ana", Timestamp: "2026-12-24T12:00:00Z", ...over }, Message: { conversation: text } }, past);
const receive = async (input: unknown) => (await db.query<{ r: { chat_id: string; added: boolean } }>("select crm_receive_message($1) r", [JSON.stringify(input)])).rows[0].r;

it("a conversa se liga ao lead mesmo sem o nono dígito, e mensagem repetida não entra duas vezes", async () => {
  await send(lead());
  await db.exec("update crm_deals set touched_at = '2026-12-01'");
  expect((await receive(message("A1"))).added).toBe(true);
  expect((await receive(message("A1"))).added).toBe(false);
  expect(await one("select c.name = 'Ana Teste' ligado, unread, last_text from crm_chats h join crm_contacts c on c.id = h.contact_id")).toEqual({ ligado: true, unread: 1, last_text: "oi" });
  expect((await one("select touched_at::date::text d from crm_deals")).d).toBe("2026-12-24");
});
it("conversa que veio antes do formulário passa a ser do lead", async () => {
  await receive(message("A1"));
  expect((await one("select contact_id from crm_chats")).contact_id).toBeNull();
  await send(lead());
  expect((await one("select contact_id from crm_chats")).contact_id).not.toBeNull();
});
it("histórico antigo não vira mensagem nova nem troca a última", async () => {
  await receive(message("A2", {}, "recente"));
  await receive(message("A0", { Timestamp: "2026-11-01T12:00:00Z" }, "antiga", true));
  expect(await one("select unread, last_text from crm_chats")).toEqual({ unread: 1, last_text: "recente" });
  await receive(message("A3", { IsFromMe: true, Timestamp: "2026-12-24T13:00:00Z", PushName: "Vizantu" }, "respondi"));
  expect(await one("select unread, last_text, last_mine, name from crm_chats")).toEqual({ unread: 0, last_text: "respondi", last_mine: true, name: "Ana" });
});
it("quem chega pelo código interno e depois pelo número é a mesma conversa", async () => {
  await receive(message("B1", { Chat: "777@lid" }));
  await receive(message("B2", { Chat: "777@lid", SenderAlt: "556499990001@s.whatsapp.net" }));
  await receive(message("B3"));
  expect(await count("crm_chats")).toBe(1);
  expect(await count("crm_messages")).toBe(3);
});
it("nada do CRM fica aberto para o navegador", async () => {
  const { rows } = await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relkind = 'r' and relname like 'crm\\_%'");
  expect(rows).toHaveLength(12);
  expect(rows.every((row) => row.relrowsecurity)).toBe(true);
  expect(await one("select has_function_privilege('anon', 'crm_receive_form(jsonb)', 'execute') a, has_function_privilege('authenticated', 'crm_receive_message(jsonb)', 'execute') b, has_function_privilege('service_role', 'crm_receive_form(jsonb)', 'execute') c")).toEqual({ a: false, b: false, c: true });
});
