import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { readForm } from "@/lib/crm/form";
import { readMessage } from "@/lib/crm/message";

const db = new PGlite();
const migration = ["20261225030000_crm.sql", "20261226090000_crm_completo.sql", "20261227090000_crm_funis.sql", "20261228090000_crm_grupos.sql", "20270103090000_crm_conversa_unica.sql"].map((name) => readFileSync(`supabase/migrations/${name}`, "utf8")).join("\n");
const unicaMigration = readFileSync("supabase/migrations/20270103090000_crm_conversa_unica.sql", "utf8");
const funisMigration = readFileSync("supabase/migrations/20261227090000_crm_funis.sql", "utf8");
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table projects (id uuid primary key default gen_random_uuid(), name text, created_at timestamptz not null default now());
    create table members (id uuid primary key default gen_random_uuid(), name text);
  `);
  await db.exec(migration);
  await db.exec("update crm_stages set name = 'Entrada' where funnel = 'aquisicao' and position = 1");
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

it("rodar de novo não duplica nem desfaz as etapas dos dois funis", async () => {
  expect((await db.query("select name from crm_stages where funnel = 'aquisicao' order by position")).rows).toEqual(["Entrada", "Reativação", "Em conversa", "Reunião marcada", "Proposta enviada", "Contrato"].map((name) => ({ name })));
  expect((await db.query("select name from crm_stages where funnel = 'recorrencia' order by position")).rows).toEqual(["Pós-venda", "Relacionamento", "Oferta de novos produtos", "Possível recompra"].map((name) => ({ name })));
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
it("resposta que chega só com o código interno entra na conversa certa", async () => {
  const sent = message("C1", { IsFromMe: true }, "tem day-use?");
  const reply = (id: string, quoted?: string) => ({ ...(message(id, { Chat: "888@lid", PushName: "" }, "Não.") as object), ...(quoted ? { quoted: { wa_id: quoted, kind: "texto", text: "tem day-use?" } } : {}) });
  await receive(sent);
  await receive(reply("C2", "C1"));
  // Dali em diante o código já é conhecido, mesmo sem responder a nada.
  await receive(reply("C3"));
  expect(await count("crm_chats")).toBe(1);
  expect(await one("select phone_key, lid, last_text, unread from crm_chats")).toEqual({ phone_key: "556499990001", lid: "888@lid", last_text: "Não.", unread: 2 });
});
it("o código que vem ao lado do número fica guardado", async () => {
  await receive(message("D1", { SenderAlt: "888:3@lid" }));
  await receive(message("D2", { Chat: "888@lid", PushName: "" }));
  expect(await count("crm_chats")).toBe(1);
});
it("conversa separada volta para a certa com tudo o que tinha, e outra pessoa fica de fora", async () => {
  await receive(message("E1"));
  await receive(message("E2", { Chat: "888@lid", PushName: "", Timestamp: "2026-12-24T13:00:00Z" }, "perdida"));
  await receive(message("E3", { Chat: "999@lid", PushName: "Outra" }));
  await db.exec("insert into crm_scheduled (chat_id, text, send_at) select id, 'depois', now() + interval '1 day' from crm_chats where jid = '888@lid'");
  expect(await count("crm_chats")).toBe(3);
  await receive(message("E4", { SenderAlt: "888@lid", Timestamp: "2026-12-24T12:30:00Z" }));
  expect(await count("crm_chats")).toBe(2);
  expect(await count("crm_messages")).toBe(4);
  expect(await one("select h.last_text, h.unread, h.name, (select count(*)::int from crm_messages m where m.chat_id = h.id) mensagens, (select count(*)::int from crm_scheduled s where s.chat_id = h.id) agendadas from crm_chats h where phone_key is not null")).toEqual({ last_text: "perdida", unread: 3, name: "Ana", mensagens: 3, agendadas: 1 });
});
it("dois leads diferentes não se misturam", async () => {
  await receive(message("F1"));
  await receive(message("F2", { Chat: "888@lid", PushName: "" }));
  await db.exec("with a as (insert into crm_contacts (name) values ('Um') returning id), b as (insert into crm_contacts (name) values ('Dois') returning id) update crm_chats set contact_id = case when phone_key is null then (select id from a) else (select id from b) end");
  await receive(message("F3", { SenderAlt: "888@lid" }));
  expect(await count("crm_chats")).toBe(2);
});
it("resposta no particular a uma mensagem de grupo não junta com o grupo", async () => {
  await db.query("select crm_receive_message($1)", [JSON.stringify({ jid: "120363000000000009@g.us", group: true, wa_id: "G9", mine: true, kind: "texto", text: "oi", preview: "oi", sent_at: at })]);
  await receive({ ...(message("H1", { Chat: "888@lid" }) as object), quoted: { wa_id: "G9", kind: "texto", text: "oi" } });
  expect(await count("crm_chats")).toBe(2);
});
it("a atualização junta as que já estavam separadas", async () => {
  await receive(message("I1", { IsFromMe: true }));
  await receive(message("I2", { Chat: "888@lid", PushName: "" }, "Não."));
  await receive(message("I3", { Chat: "999@lid", PushName: "Outra" }));
  await db.exec(`update crm_messages set quoted = '{"wa_id":"I1"}' where wa_id = 'I2'; update crm_chats set lid = null`);
  await db.exec(unicaMigration);
  expect(await count("crm_chats")).toBe(2);
  expect(await one("select lid, last_text from crm_chats where phone_key is not null")).toMatchObject({ lid: "888@lid" });
});
it("nada do CRM fica aberto para o navegador", async () => {
  const { rows } = await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relkind = 'r' and relname like 'crm\\_%'");
  expect(rows).toHaveLength(14);
  expect(rows.every((row) => row.relrowsecurity)).toBe(true);
  expect(await one("select has_function_privilege('anon', 'crm_receive_form(jsonb)', 'execute') a, has_function_privilege('authenticated', 'crm_receive_message(jsonb)', 'execute') b, has_function_privilege('service_role', 'crm_receive_form(jsonb)', 'execute') c")).toEqual({ a: false, b: false, c: true });
});

it("etapas já criadas ganham cor e símbolo pelo nome", async () => {
  expect((await db.query("select color, icon from crm_stages where funnel = 'aquisicao' order by position")).rows).toEqual([["violet", "entrada"], ["orange", "espera"], ["blue", "conversa"], ["amber", "reuniao"], ["orange", "proposta"], ["green", "contrato"]].map(([color, icon]) => ({ color, icon })));
  expect((await db.query("select color, icon from crm_stages where funnel = 'recorrencia' order by position")).rows).toEqual([["green", "foguete"], ["teal", "conversa"], ["violet", "proposta"], ["amber", "negociacao"]].map(([color, icon]) => ({ color, icon })));
});
it("quem já tinha comprado entra uma vez só no Pós-venda, e o formulário respeita o funil da pessoa", async () => {
  const { id } = await one("insert into crm_contacts (name, phone, phone_key) values ('Clara Exemplo', '5564900000077', '5564900000077') returning id");
  await db.query("insert into crm_deals (contact_id, stage_id, status, month_cents, once_cents, closed_at) select $1, id, 'ganho', 100000, 5000, now() from crm_stages where name = 'Contrato'", [id]);
  await db.exec(funisMigration);
  await db.exec(funisMigration);
  const deals = () => db.query("select d.funnel, d.status, s.name stage, d.month_cents::int m, d.once_cents::int o from crm_deals d join crm_stages s on s.id = d.stage_id where d.contact_id = $1 order by d.created_at, d.funnel", [id]).then((result) => result.rows);
  expect(await deals()).toEqual([{ funnel: "aquisicao", status: "ganho", stage: "Contrato", m: 100000, o: 5000 }, { funnel: "recorrencia", status: "aberto", stage: "Pós-venda", m: 100000, o: 0 }]);
  const form = (form_id: string) => db.query("select crm_receive_form($1)", [JSON.stringify({ form_id, event: "etapa", version: "completa", channel: "site", step: 1, total: 5, step_id: "a", contact: { name: "Clara", phone: "5564900000077", phone_key: "5564900000077" }, consent: { text: "ok", accepted_at: new Date().toISOString() } })]);
  await form("00000000-0000-4000-8000-000000000071");
  expect(await deals()).toHaveLength(2);
  await db.query("update crm_deals set status = 'perdido' where contact_id = $1 and funnel = 'recorrencia'", [id]);
  await form("00000000-0000-4000-8000-000000000072");
  expect((await deals()).at(-1)).toMatchObject({ funnel: "aquisicao", status: "aberto", stage: "Reativação" });
});
it("lead que chega sozinho já nasce com o responsável padrão", async () => {
  const { id } = await one("insert into members (name) values ('Bia Teste') returning id");
  await db.query("update crm_settings set default_owner_id = $1", [id]);
  await send(lead());
  expect((await one("select owner_id from crm_deals")).owner_id).toBe(id);
  await db.exec("delete from members");
  expect((await one("select owner_id from crm_deals")).owner_id).toBeNull();
});
it("a resposta da pessoa cancela o que estava agendado, e só o que pediu isso", async () => {
  const message = (wa_id: string, mine: boolean, over = {}) => db.query("select crm_receive_message($1)", [JSON.stringify({ jid: "556499990001@s.whatsapp.net", phone: "556499990001", phone_key: "556499990001", wa_id, mine, kind: "texto", text: "oi", preview: "oi", sent_at: new Date(Date.now() + 1000).toISOString(), ...over })]);
  await message("A1", true, { quoted: { wa_id: "A0", kind: "texto", text: "antes" } });
  expect((await one("select quoted->>'text' q from crm_messages")).q).toBe("antes");
  await db.exec("insert into crm_scheduled (chat_id, text, send_at, unless_reply) select id, texto, now() + interval '1 day', sozinha from crm_chats, (values ('cancela', true), ('fica', false)) v(texto, sozinha)");
  await message("A2", true);
  expect((await one("select count(*) n from crm_scheduled where state = 'agendada'")).n).toBe(2);
  await message("A3", false);
  expect((await db.query("select text, state from crm_scheduled order by text")).rows).toEqual([{ text: "cancela", state: "cancelada" }, { text: "fica", state: "agendada" }]);
});
it("a nota interna não muda a conversa nem conta como resposta", async () => {
  await db.query("select crm_receive_message($1)", [JSON.stringify({ jid: "1@lid", wa_id: "B1", mine: false, kind: "texto", text: "oi", preview: "oi", sent_at: at })]);
  await db.exec("insert into crm_messages (chat_id, wa_id, mine, kind, text, sent_at) select id, 'nota-1', true, 'nota', 'só nossa', now() from crm_chats");
  expect(await one("select last_text, last_mine, unread from crm_chats")).toEqual({ last_text: "oi", last_mine: false, unread: 1 });
});

it("grupo guarda quem escreveu, não vira lead e continua arquivado", async () => {
  const jid = "120363000000000001@g.us";
  await db.query("insert into crm_contacts (name, phone, phone_key) values ('Ana Teste', '5564999990001', '556499990001')");
  await db.query("insert into crm_chats (jid, name, is_group) values ($1, 'Pet Teste + Vizantu', true)", [jid]);
  const receive = async (id: string, over: Record<string, unknown> = {}) => {
    const input = readMessage({ Info: { ID: id, Chat: jid, IsGroup: true, IsFromMe: false, Sender: "5564999990001@s.whatsapp.net", PushName: "Ana Teste", Timestamp: at, ...over }, Message: { conversation: "oi" } });
    return (await db.query<{ r: { added: boolean } }>("select crm_receive_message($1) r", [JSON.stringify(input)])).rows[0].r;
  };
  expect((await receive("G1")).added).toBe(true);
  expect((await receive("G1")).added).toBe(false);
  expect(await one("select name, is_group, contact_id, phone_key, unread, last_text from crm_chats")).toEqual({ name: "Pet Teste + Vizantu", is_group: true, contact_id: null, phone_key: null, unread: 1, last_text: "Ana: oi" });
  expect(await one("select author_jid, author_name, author_phone from crm_messages")).toEqual({ author_jid: "5564999990001@s.whatsapp.net", author_name: "Ana Teste", author_phone: "5564999990001" });
  await db.exec("update crm_chats set archived = true");
  await receive("G2");
  expect(await one("select archived, unread from crm_chats")).toEqual({ archived: true, unread: 2 });
  // Um grupo que ainda não estava na lista entra marcado como grupo.
  await receive("G3", { Chat: "120363000000000002@g.us" });
  expect((await one("select is_group, name from crm_chats where jid like '%2@g.us'"))).toEqual({ is_group: true, name: null });
  // A conversa da mesma pessoa continua separada.
  await db.query("select crm_receive_message($1)", [JSON.stringify(readMessage({ Info: { ID: "P1", Chat: "5564999990001@s.whatsapp.net", IsFromMe: false, PushName: "Ana Teste", Timestamp: at }, Message: { conversation: "oi" } }))]);
  expect(await count("crm_chats")).toBe(3);
});
