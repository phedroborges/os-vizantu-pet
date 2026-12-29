import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PIECE_TYPES } from "../src/lib/piece-types";

// Dados inventados: um plano com um caso de cada situação do sistema antigo.
const db = new PGlite();
const plan = "00000000-0000-4000-8000-000000000001";
const brand = "00000000-0000-4000-8000-000000000002";
const paid = "00000000-0000-4000-8000-000000000003";
const OLD = ["Reels", "Vídeo", "Stories", "Carrossel", "Estático", "Impresso", "Apresentação", "Anúncios", "Capa do Facebook", "Capa de catálogo", "PDF", "Direcionamento", "Interno", "Marca", "Moldura"];
const CHANNELS = ["Instagram", "Interno", "Canva"];
const tagId = (kind: string, label: string) => `(select id from tags where kind='${kind}' and label='${label}')`;
const ids = (kind: string, labels: string[]) => `array[${labels.map((label) => tagId(kind, label)).join(",")}]::uuid[]`;
type Row = { title: string; name: string; type: string | null; channels: string[] | null; is_ad: boolean; paid_as: string | null; status: string; due_date: string; comments: { fieldKey: string; oldValue: unknown }[] };
let rows: Map<string, Row>;

beforeAll(async () => {
  await db.exec(`
    create role service_role bypassrls; create role anon; create role authenticated;
    create table plans(id uuid primary key, kind text, track text default 'organic');
    create table tags(id uuid primary key default gen_random_uuid(), kind text, label text, created_at timestamptz default now());
    create table tasks(id uuid primary key default gen_random_uuid(), plan_id uuid not null references plans(id), project_id uuid,
      name text not null, status text default 'rascunho', format_tag_ids uuid[] default '{}', channel_tag_ids uuid[] default '{}',
      due_date text default '2026-12-01', created_at timestamptz default now(), comments jsonb default '[]');
    insert into plans values('${plan}','content','organic'),('${brand}','brand','organic'),('${paid}','content','paid');
    insert into tags(kind,label) values ${[...OLD.map((l) => `('formato','${l}')`), ...CHANNELS.map((l) => `('canal','${l}')`)].join(",")};
  `);
  await db.exec(readFileSync("supabase/migrations/20261103205305_task_naming_standard.sql", "utf8"));
  const add = (title: string, formats: string[], status = "rascunho", channels: string[] = ["Instagram"], to = plan) =>
    db.exec(`insert into tasks(plan_id,name,status,format_tag_ids,channel_tag_ids) values('${to}','${title}','${status}',${ids("formato", formats)},${ids("canal", channels)})`);
  await add("Reels comum", ["Reels"]);
  await add("Vídeo antigo", ["Vídeo"], "finalizado");
  await add("Só anúncio", ["Anúncios"], "aprovacao_copy");
  await add("Anúncio estático", ["Anúncios", "Estático"]);
  await add("Capa entregue", ["Capa do Facebook"], "finalizado", ["Interno"]);
  await add("Capa por fazer", ["Capa do Facebook"]);
  await add("Agenda animada", ["Stories", "Vídeo"], "finalizado");
  await add("Checklist", ["PDF"], "finalizado", ["Instagram", "Canva"]);
  await add("Roteiro do parceiro", ["Direcionamento"]);
  await add("Sem formato", []);
  await add("Apresentação", ["Marca"], "aguardando_informacao", [], brand);
  await add("Identidade visual", ["Marca"], "aguardando_informacao", [], brand);
  await db.exec(readFileSync("supabase/migrations/20270102090000_tipo_de_peca.sql", "utf8"));
  const { rows: all } = await db.query<Row>(`select regexp_replace(t.name, '^[A-Z]+[0-9]+ · ', '') title, t.name, t.is_ad, t.paid_as, t.status, t.due_date, t.comments,
    (select label from tags where id = t.format_tag_ids[1]) type, (select array_agg(label) from tags where id = any(t.channel_tag_ids)) channels from tasks t`);
  rows = new Map(all.map((row) => [row.title, row]));
}, 30000);
afterAll(() => db.close());

it("deixa só os sete tipos da tela e tira os canais que não são canal", async () => {
  const { rows: tags } = await db.query<{ kind: string; label: string }>("select kind,label from tags");
  expect(tags.filter((t) => t.kind === "formato").map((t) => t.label).sort()).toEqual(PIECE_TYPES.map((t) => t.label).sort());
  expect(tags.filter((t) => t.kind === "canal").map((t) => t.label)).toEqual(["Instagram"]);
});

it("leva cada demanda para o tipo certo, sem perder nenhuma", () => {
  expect(rows.size).toBe(12);
  expect(Object.fromEntries([...rows].map(([title, row]) => [title, row.type]))).toEqual({
    "Reels comum": "Reels", "Vídeo antigo": "Reels", "Só anúncio": "Reels", "Anúncio estático": "Estático", "Capa entregue": "Estático",
    "Capa por fazer": "Estático", "Agenda animada": "Stories", Checklist: "Impresso", "Roteiro do parceiro": null, "Sem formato": null,
    Apresentação: "Apresentação", "Identidade visual": null,
  });
});

it("anúncio vira marcação, e só para quem era anúncio", () => {
  expect([...rows.values()].filter((row) => row.is_ad).map((row) => row.title).sort()).toEqual(["Anúncio estático", "Só anúncio"]);
});

it("o código acompanha o tipo e quem não mudou mantém o seu", () => {
  expect(rows.get("Reels comum")!.name).toBe("V1 · Reels comum");
  expect(rows.get("Vídeo antigo")!.name).toBe("V2 · Vídeo antigo");
  expect(rows.get("Só anúncio")!.name).toBe("V3 · Só anúncio");
  expect(rows.get("Agenda animada")!.name).toBe("S1 · Agenda animada");
  expect(rows.get("Checklist")!.name).toBe("I1 · Checklist");
});

it("peça entregue mantém o valor de antes; a que falta fazer segue a regra nova", () => {
  expect(rows.get("Capa entregue")!.paid_as).toBe("nenhum");
  expect(rows.get("Agenda animada")!.paid_as).toBe("reels");
  for (const title of ["Capa por fazer", "Vídeo antigo", "Reels comum", "Só anúncio", "Checklist"]) expect(rows.get(title)!.paid_as).toBeNull();
});

it("status e prazo não mudam, e o antes fica no histórico e na cópia", async () => {
  expect(rows.get("Só anúncio")).toMatchObject({ status: "aprovacao_copy", due_date: "2026-12-01" });
  expect(rows.get("Capa entregue")!.channels).toBeNull();
  expect(rows.get("Capa entregue")!.comments).toEqual(expect.arrayContaining([
    expect.objectContaining({ fieldKey: "formatTagIds", oldValue: ["Capa do Facebook"], newValue: ["Estático"] }),
    expect.objectContaining({ fieldKey: "channelTagIds", oldValue: ["Interno"] }),
    expect.objectContaining({ fieldKey: "name" }),
  ]));
  expect(rows.get("Reels comum")!.comments).toHaveLength(0);
  const { rows: [{ n }] } = await db.query<{ n: number }>("select count(*)::int n from piece_types_backup where source='tasks'");
  expect(n).toBe(12);
});

it("plano de marca vira plano comum", async () => {
  expect((await db.query<{ kind: string }>("select kind from plans where id=$1", [brand])).rows[0].kind).toBe("process");
});

it("demanda nova em plano de tráfego pago nasce como anúncio", async () => {
  const insert = async (to: string) => (await db.query<{ is_ad: boolean }>("insert into tasks(plan_id,name) values($1,'Nova') returning is_ad", [to])).rows[0].is_ad;
  expect(await insert(paid)).toBe(true);
  expect(await insert(plan)).toBe(false);
});
