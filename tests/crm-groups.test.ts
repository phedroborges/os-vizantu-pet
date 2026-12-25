import { beforeEach, expect, it, vi } from "vitest";

// Banco e serviço de mentira: nada sai daqui para um grupo de verdade.
const GROUP = "120363000000000001@g.us";
const ANA = "100000000000001@lid";
const CHAT = "11111111-1111-4111-8111-111111111111";
const NOTE = "22222222-2222-4222-8222-222222222222";
const calls: { path: string; body: Record<string, unknown> }[] = [];
const stored: Record<string, unknown>[] = [];
const saved: Record<string, unknown>[][] = [];
let single: Record<string, unknown> = {};
let many: Record<string, unknown>[] = [];
let groups: unknown = [];
function table(name: string) {
  let one = false;
  const chain: Record<string, unknown> = {};
  for (const step of ["select", "eq", "in", "is", "order", "limit", "update", "not"]) chain[step] = () => chain;
  chain.maybeSingle = () => { one = true; return chain; };
  chain.upsert = (rows: Record<string, unknown>[]) => { saved.push(rows); return chain; };
  chain.then = (done: (value: unknown) => unknown) => Promise.resolve({ data: one ? (name === "crm_chats" ? { id: CHAT, jid: GROUP, phone: null, contact_id: null, is_group: true, unread: 3 } : single) : many, error: null }).then(done);
  return chain;
}
vi.mock("@/lib/supabase-client", () => ({ getSupabase: () => ({ from: table, rpc: async (_: string, { p }: { p: Record<string, unknown> }) => { stored.push(p); return { data: { chat_id: CHAT, added: true, id: "m" }, error: null }; } }) }));
beforeEach(() => {
  vi.resetModules();
  calls.length = stored.length = saved.length = 0;
  vi.stubEnv("STEVO_API_URL", "https://numero.exemplo");
  vi.stubEnv("STEVO_API_KEY", "chave-de-teste");
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ path: new URL(url).pathname, body: JSON.parse(String(init?.body ?? "{}")) });
    return Response.json(url.endsWith("/group/list") ? groups : { data: {} });
  });
});
const crm = () => import("@/lib/crm/storage");
const row = { id: NOTE, wa_id: "W1", mine: false, kind: "texto", text: "qual o preço?", sent_at: "2026-12-25T12:00:00Z", author_jid: ANA };

it("responde no grupo citando quem escreveu", async () => {
  single = row;
  await (await crm()).mutateChat(CHAT, { action: "enviar", text: "já te passo", replyTo: NOTE }, "membro");
  expect(calls).toMatchObject([{ path: "/send/text", body: { number: GROUP, text: "já te passo", quoted: { messageId: "W1", participant: ANA, fromMe: false } } }]);
  expect(stored).toMatchObject([{ jid: GROUP, group: true, mine: true, quoted: { wa_id: "W1", author: ANA } }]);
});
it("reage dizendo de quem é a mensagem", async () => {
  single = { ...row, reactions: {} };
  await (await crm()).mutateChat(CHAT, { action: "reagir", messageId: NOTE, emoji: "👍" }, "membro");
  expect(calls).toMatchObject([{ path: "/message/react", body: { number: GROUP, id: "W1", fromMe: false, participant: ANA, reaction: "👍" } }]);
});
it("marca como lida separado por autor", async () => {
  many = [{ wa_id: "W3", author_jid: ANA }, { wa_id: "W2", author_jid: "2@lid" }, { wa_id: "W1", author_jid: ANA }];
  await (await crm()).mutateChat(CHAT, { action: "lida" }, "membro");
  expect(calls.map(({ body }) => body)).toEqual([{ number: GROUP, id: ["W3", "W1"], participant: ANA }, { number: GROUP, id: ["W2"], participant: "2@lid" }]);
});
it("traz os grupos do número com o nome, uma vez por minuto", async () => {
  groups = { data: [{ JID: GROUP, Name: "Pet Teste + Vizantu" }, { JID: "120363000000000002@g.us" }, { JID: "1@newsletter", Name: "Canal" }] };
  const { syncGroups } = await crm();
  expect(await syncGroups()).toEqual({ groups: 2 });
  await syncGroups();
  expect(calls).toHaveLength(1);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toEqual(expect.arrayContaining([{ jid: GROUP, is_group: true, name: "Pet Teste + Vizantu" }, { jid: "120363000000000002@g.us", is_group: true, name: null }]));
});

const FILE = { URL: "https://mmg.exemplo/a.enc", directPath: "/v/a.enc", mediaKey: "a2V5", fileEncSHA256: "ZW5j", fileSHA256: "c2hh", fileLength: 9, mimetype: "image/jpeg" };
it("foto de grupo guarda a origem do arquivo, sem a miniatura", async () => {
  const { readMessage } = await import("@/lib/crm/message");
  const read = readMessage({ Info: { ID: "F1", Chat: GROUP, Sender: ANA, IsGroup: true, Timestamp: "2026-12-25T12:00:00Z" }, Message: { imageMessage: { ...FILE, JPEGThumbnail: "xxxx", caption: "olha" } } });
  expect(read).toMatchObject({ kind: "imagem", text: "olha", media: { mime: "image/jpeg", size: 9, source: { imageMessage: FILE } } });
  expect(JSON.stringify(read)).not.toContain("xxxx");
});
it("arquivo que o serviço não guardou é baixado pela origem", async () => {
  single = { ...row, chat_id: CHAT, file_path: null, media: { mime: "image/jpeg", source: { imageMessage: FILE } }, chat: { jid: GROUP } };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ path, body: JSON.parse(String(init?.body ?? "{}")) });
    return path.endsWith("/by-id") ? Response.json({ error: "media not found or expired" }, { status: 404 }) : Response.json({ data: { base64: "data:image/jpeg;base64,b2k=" } });
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const file = await (await crm()).loadMedia(NOTE);
  expect(file?.bytes.toString()).toBe("oi");
  expect(calls.at(-1)).toEqual({ path: "/message/downloadmedia", body: { message: { imageMessage: FILE } } });
});
it("a chave do arquivo nunca vai para a tela", async () => {
  many = [{ ...row, kind: "imagem", media: { mime: "image/jpeg", source: { imageMessage: FILE } } }];
  const { messages } = await (await crm()).loadMessages(CHAT, { files: true });
  expect(messages[0].media).toEqual({ mime: "image/jpeg" });
});
it("grupo não pode ser fixado", async () => {
  await expect((await crm()).mutateChat(CHAT, { action: "fixar", pinned: true }, "membro")).rejects.toThrow("Só dá para fixar conversa de pessoa");
});
