import { createHmac } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { readAccountMessage } from "@/lib/crm/message";

// Um banco de mentira com só o que a ligação usa: a linha de crm_settings e a
// função que guarda a mensagem.
const settings: Record<string, unknown> = {};
const stored: Record<string, unknown>[] = [];
vi.mock("@/lib/supabase-client", () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...settings }, error: null }) }) }),
      update: (patch: Record<string, unknown>) => ({ eq: async () => { Object.assign(settings, patch); return { data: null, error: null }; } }),
    }),
    rpc: async (_: string, { p }: { p: Record<string, unknown> }) => { stored.push(p); return { data: { added: true }, error: null }; },
  }),
}));

const HERE = "https://os.exemplo.com/api/webhooks/whatsapp";
const SECRET = "whsec_teste";
let hooks: { id: string; url: string; active: boolean }[] = [];
let calls: string[] = [];
let refuse: { status: number; code: string } | null = null;
const reply = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status });

beforeEach(() => {
  Object.assign(settings, { hook_secret: null, hook_since: null, hook_last_at: null });
  stored.length = 0; calls = []; refuse = null;
  hooks = [{ id: "velho", url: HERE, active: false }, { id: "alheio", url: "https://outro.com/x", active: true }];
  vi.stubEnv("CREDENTIALS_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("STEVO_API_URL", "https://numero.exemplo.com"); vi.stubEnv("STEVO_API_KEY", "token-do-numero"); vi.stubEnv("STEVO_ACCOUNT_KEY", "chave-da-conta");
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const path = `${init.method ?? "GET"} ${input.replace("https://openapi.stevo.chat/v1", "conta").replace("https://numero.exemplo.com", "numero")}`;
    calls.push(path);
    if (refuse && path.includes(" conta")) return reply({ error: { code: refuse.code } }, refuse.status);
    if (path === "GET conta/instances") return reply({ data: [{ id: "de-cliente", token: "outro" }, { id: "nosso", token: "token-do-numero" }] });
    if (path === "GET conta/instances/nosso/webhook") return reply({ data: { url: "https://quem.recebe.com/hook?token=segredo" } });
    if (path === "GET conta/webhooks") return reply({ data: hooks });
    if (path === "POST conta/webhooks") { hooks.push({ id: "novo", url: JSON.parse(String(init.body)).url, active: true }); return reply({ data: { id: "novo", secret: SECRET } }, 201); }
    if (path.startsWith("DELETE conta/webhooks/")) { hooks = hooks.filter((item) => !path.endsWith(item.id)); return reply(null, 204); }
    if (path === "GET numero/instance/status") return reply({ data: { loggedIn: true } });
    if (path === "GET numero/instance/profile") return reply({ data: { number: "5564900000000" } });
    if (path === "GET numero/instance/webhook-stats") return reply({ classes: { webhook: { enqueued: 9 } } });
    return reply({}, 404);
  });
});
const crm = () => import("@/lib/crm/storage");

it("liga pela conta sem encostar no webhook do número", async () => {
  const { hookSecret, linkWhatsapp, unlinkWhatsapp, whatsappLink } = await crm();
  expect(await whatsappLink(HERE)).toMatchObject({ receiving: false, taken: false, other: "quem.recebe.com" });
  await linkWhatsapp(HERE, false);
  expect(hooks.map((item) => item.id)).toEqual(["alheio", "novo"]);
  expect(await hookSecret()).toBe(SECRET);
  expect(settings.hook_secret).not.toContain("whsec");
  expect((await whatsappLink(HERE)).receiving).toBe(true);
  // A Stevo desliga o aviso depois de falhas seguidas: a tela volta a oferecer a ligação.
  hooks.find((item) => item.id === "novo")!.active = false;
  expect((await whatsappLink(HERE)).receiving).toBe(false);
  await unlinkWhatsapp(HERE);
  expect(hooks.map((item) => item.id)).toEqual(["alheio"]);
  expect(settings.hook_secret).toBeNull();
  expect(calls.filter((path) => path.includes("numero/") && !path.startsWith("GET"))).toEqual([]);
});
it("desligar sem estar ligado não derruba o sistema que recebe pelo número", async () => {
  await (await crm()).unlinkWhatsapp(HERE);
  expect(calls).toEqual([]);
});
it("diz o que falta na chave", async () => {
  const { linkWhatsapp } = await crm();
  for (const [status, code, text] of [[403, "instance_restricted_key", /limitada a uma instância/], [403, "insufficient_scope", /Falta permissão/], [401, "unauthorized", /não foi aceita/]] as const) {
    refuse = { status, code };
    await expect(linkWhatsapp(HERE, false)).rejects.toThrow(text);
    expect(settings.hook_secret).toBeNull();
  }
});

const info = { ID: "M1", Chat: "556499990001@s.whatsapp.net", IsFromMe: false, IsGroup: false, PushName: "Ana", Timestamp: "2026-12-25T12:00:00Z" };
const flat = { message_id: "M1", chat: "556499990001@s.whatsapp.net", from_me: false, is_group: false, push_name: "Ana", timestamp: "2026-12-25T12:00:00Z", type: "text", text: "oi" };
it("recebe assinado, e só do número deste servidor", async () => {
  await (await crm()).linkWhatsapp(HERE, false);
  const { POST } = await import("@/app/api/webhooks/whatsapp/route");
  const post = (id: string, secret = SECRET) => {
    const raw = JSON.stringify({ event_id: "evt_1", type: "message.received", instance: { id }, data: { ...flat, raw: { event: "Message", data: { Info: info, Message: { conversation: "oi" } } } } });
    const stamp = String(Math.floor(Date.now() / 1000));
    return POST(new Request(HERE, { method: "POST", body: raw, headers: { "x-stevo-timestamp": stamp, "x-stevo-signature": "sha256=" + createHmac("sha256", secret).update(`${stamp}.${raw}`).digest("hex") } }));
  };
  expect((await post("nosso", "whsec_errado")).status).toBe(401);
  expect((await post("de-cliente")).status).toBe(200);
  expect(stored).toEqual([]);
  expect((await post("nosso")).status).toBe(200);
  expect(stored).toMatchObject([{ wa_id: "M1", text: "oi", mine: false, phone: "556499990001" }]);
});
it("lê o aviso da conta com e sem o evento original", () => {
  const same = { jid: info.Chat, wa_id: "M1", text: "oi", kind: "texto", name: "Ana", mine: false, sent_at: "2026-12-25T12:00:00.000Z" };
  const original = { Info: info, Message: { conversation: "oi" } };
  for (const data of [flat, { ...flat, raw: {} }, { ...flat, chat: "556499990001" }, { ...flat, raw: original }, { ...flat, raw: { data: original } }]) expect(readAccountMessage("message.received", data)).toMatchObject(same);
  expect(readAccountMessage("message.sent", { ...flat, from_me: true })).toMatchObject({ mine: true, name: undefined });
  expect(readAccountMessage("message.received", { ...flat, type: "image", text: "olha" })).toMatchObject({ kind: "imagem", preview: "Foto: olha" });
  expect(readAccountMessage("message.edited", { ...flat, target_message_id: "M0", text: "certo" })).toEqual({ change: "editar", wa_id: "M0", text: "certo" });
  expect(readAccountMessage("message.deleted", { ...flat, target_message_id: "M0", text: null })).toEqual({ change: "apagar", wa_id: "M0", text: "" });
  for (const [type, over] of [["message.received", { is_group: true }], ["message.received", { chat: "1@g.us" }], ["message.received", { chat: "status@broadcast" }], ["message.received", { raw: { data: original, isStatus: true } }], ["message.read", {}], ["instance.connected", {}]] as const) expect(readAccountMessage(type, { ...flat, ...over })).toBeNull();
  for (const odd of [null, "x", [], {}]) expect(readAccountMessage("message.received", odd)).toBeNull();
});
