import { describe, expect, it } from "vitest";
import { attention, centsFrom, flows, forecast, funnelStages, nextStage, heat, HEAT_RULES, results, stalledDays, suggestions, timeline, toCsv } from "@/lib/crm/figures";
import { limiter, readForm } from "@/lib/crm/form";
import { historyMessages, readAccountMessage, readMessage, readReceipt } from "@/lib/crm/message";
import { adOrigin, appOf, buildLink, cameStraight, channelOf, cleanOrigin, LINKS, originLines, siteChannel, slug } from "@/lib/crm/origin";
import { normalizePhone, phoneKey, showPhone } from "@/lib/crm/phone";
import { callerIp, publicOrigin } from "@/lib/crm/site";
import type { CrmDeal, CrmStage } from "@/lib/crm/types";

const channel = (origin: Record<string, string>) => channelOf(cleanOrigin(origin)).channel;

describe("origem", () => {
  it("separa anúncio de link comum", () => {
    expect(channel({ utm_source: "ig", utm_medium: "paid_social" })).toBe("meta_ads");
    expect(channel({ utm_source: "fb", utm_medium: "cpc" })).toBe("meta_ads");
    expect(channel({ utm_source: "instagram", utm_medium: "social", utm_content: "bio" })).toBe("instagram");
    expect(channel({ fbclid: "x", referrer: "https://l.instagram.com/" })).toBe("instagram");
    expect(channel({ gclid: "x" })).toBe("google_ads");
    expect(channel({ utm_source: "google", utm_medium: "cpc" })).toBe("google_ads");
    expect(channel({ referrer: "https://www.google.com.br/" })).toBe("google");
    expect(channel({ utm_source: "tiktok", utm_medium: "paid_social" })).toBe("tiktok_ads");
    expect(channel({ utm_source: "vizantu.pet", utm_medium: "organico" })).toBe("site");
    expect(channel({ utm_source: "jornal", utm_medium: "paid" })).toBe("outro_ads");
    expect(channel({ referrer: "https://blogdopet.com.br/a" })).toBe("outro");
    expect(channel({ referrer: "https://lp.vizantu.pet/" })).toBe("direto");
    expect(channel({})).toBe("direto");
  });
  it("reconhece sem UTM: código do Google, aplicativo e e-mail", () => {
    expect(channel({ pagina_entrada: "https://lp.vizantu.pet/?gad_source=1&gbraid=x" })).toBe("google_ads");
    expect(channel({ referrer: "android-app://com.google.android.googlequicksearchbox/" })).toBe("google");
    expect(channel({ referrer: "https://mail.google.com/" })).toBe("email");
    expect(channelOf({ app: "Instagram" }).channel).toBe("instagram");
    expect(channelOf({ app: "Instagram", utm_source: "vizantu.pet", utm_medium: "organico" }).channel).toBe("instagram");
    expect(channelOf({ app: "Instagram", utm_source: "ig", utm_medium: "paid_social" }).channel).toBe("meta_ads");
    expect(channelOf({ app: "Facebook", referrer: "https://vizantu.pet/" }).channel).toBe("facebook");
    expect([appOf("Mozilla/5.0 (iPhone) Instagram 300.0"), appOf("Mozilla/5.0 [FBAN/FBIOS;FBAV/400]"), appOf("trill_1 BytedanceWebview/d8a21c6"), appOf("Mozilla/5.0 Chrome/140 Safari/537.36"), appOf()]).toEqual(["Instagram", "Facebook", "TikTok", undefined, undefined]);
  });
  it("sem nenhuma pista só é \"sem origem\" quem não passou pelo site", () => {
    expect([siteChannel("direto"), siteChannel("meta_ads")]).toEqual(["site", "meta_ads"]);
    expect([cameStraight({ pagina_entrada: "https://lp.vizantu.pet/" }), cameStraight({ referrer: "https://lp.vizantu.pet/" }), cameStraight({ utm_source: "ig" }), cameStraight({ referrer: "https://www.google.com/" })]).toEqual([true, true, false, false]);
    expect(originLines({ pagina_entrada: "https://lp.vizantu.pet/?a=1" }, false)).toEqual([{ label: "Página de entrada", value: "lp.vizantu.pet" }]);
  });
  it("todo link pronto volta para o canal certo", () => {
    const expected: Record<string, string> = { meta: "meta_ads", google: "google_ads", tiktok: "tiktok_ads", instagram: "instagram", "tiktok-bio": "tiktok", whatsapp: "whatsapp", email: "email", indicacao: "indicacao", evento: "evento" };
    for (const { id } of LINKS) {
      const { url } = buildLink(id, "https://lp.vizantu.pet/", { campaign: "Dia das Mães", content: "bio" });
      const origin = Object.fromEntries(new URL(url.replace("{{site_source_name}}", "ig")).searchParams);
      expect([id, channel(origin)]).toEqual([id, expected[id]]);
    }
  });
  it("campo que a plataforma não preencheu não vira campanha", () => {
    expect(cleanOrigin({ utm_campaign: "{{campaign.name}}", utm_term: "{keyword}", utm_content: "__CID_NAME__", utm_source: "ig", outro: "x" })).toEqual({ utm_source: "ig" });
    expect(slug("Dia das Mães 2027!")).toBe("dia-das-maes-2027");
    expect(buildLink("google", "https://lp.vizantu.pet/", {}).missing).toBe(true);
    expect(buildLink("meta", "https://lp.vizantu.pet/").params).toBe("utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}");
  });
});

it("o número é o mesmo escrito de qualquer jeito", () => {
  expect(normalizePhone("(64) 99999-0001")).toBe("5564999990001");
  expect(normalizePhone("+55 64 99999-0001")).toBe("5564999990001");
  expect(phoneKey("5564999990001")).toBe(phoneKey("556499990001"));
  expect(normalizePhone("123")).toBeNull();
  expect(showPhone("5564999990001")).toBe("(64) 99999-0001");
  expect(showPhone("351912345678")).toBe("+351912345678");
});

describe("formulário", () => {
  const body = { evento: "lead_completo", lead_id: "abcdefgh-1", etapa: 1, total_etapas: 1, dados: { nome: " Ana ", whatsapp: "(64) 99999-0001", tipo: "Pet shop" }, consentimento: { aceito: true, texto: "ok", aceito_em: "2026-12-24T12:00:00Z" } };
  const now = Date.parse("2026-12-24T12:00:00Z");
  it("não guarda contato sem autorização, sem número ou de formato estranho", () => {
    expect(readForm(body, undefined, now)).toHaveProperty("input.contact.name", "Ana");
    expect(readForm({ ...body, consentimento: { aceito: "true", texto: "ok" } })).toEqual({ error: "Faltou a autorização." });
    expect(readForm({ ...body, consentimento: undefined })).toEqual({ error: "Faltou a autorização." });
    expect(readForm({ ...body, dados: { nome: "Ana", whatsapp: "12" } })).toHaveProperty("error");
    for (const odd of [null, [], "x", { ...body, evento: "outro" }, { ...body, lead_id: "x; drop" }]) expect(readForm(odd)).toHaveProperty("error");
  });
  it("quem preenche o formulário nunca fica sem origem", () => {
    const read = (extra: object) => { const answer = readForm({ ...body, origem: { referrer: "", pagina_entrada: "https://lp.vizantu.pet/" }, ...extra }, undefined, now); if (!("input" in answer)) throw new Error(); return answer.input; };
    expect(read({})).toMatchObject({ channel: "site", paid: false, origin: { pagina_entrada: "https://lp.vizantu.pet/" } });
    expect(read({ consentimento: { ...body.consentimento, navegador: "Mozilla/5.0 (iPhone) Instagram 300.0" } })).toMatchObject({ channel: "instagram", origin: { app: "Instagram" } });
  });
  it("corta o que passa do tamanho e ignora campo desconhecido", () => {
    const read = readForm({ ...body, dados: { ...body.dados, nome: "a".repeat(500), uf: "goiás", senha: "x" } }, undefined, now);
    if (!("input" in read)) throw new Error();
    expect(read.input.contact.name).toHaveLength(120);
    expect(read.input.contact.uf).toBeUndefined();
    expect(JSON.stringify(read.input)).not.toContain("senha");
  });
  it("segura enxurrada do mesmo endereço", () => {
    const allow = limiter(2, 1000);
    expect([allow("a", 0), allow("a", 1), allow("a", 2), allow("b", 2), allow("a", 1500)]).toEqual([true, true, false, true, true]);
  });
});

describe("mensagem do WhatsApp", () => {
  const info = { ID: "X1", Chat: "556499990001@s.whatsapp.net", IsFromMe: false, IsGroup: false, PushName: "Ana", Timestamp: "2026-12-24T12:00:00Z" };
  it("lê texto, foto com legenda, áudio e anúncio de clique", () => {
    expect(readMessage({ Info: info, Message: { conversation: "oi" } })).toMatchObject({ jid: info.Chat, phone: "556499990001", kind: "texto", text: "oi", mine: false, name: "Ana" });
    expect(readMessage({ Info: info, Message: { imageMessage: { caption: "olha", mimetype: "image/jpeg" } } })).toMatchObject({ kind: "imagem", text: "olha", preview: "Foto: olha", media: { mime: "image/jpeg" } });
    expect(readMessage({ Info: { ...info, Chat: "556499990001:7@s.whatsapp.net" }, Message: { audioMessage: { seconds: 12, PTT: true } } })).toMatchObject({ jid: info.Chat, kind: "audio", media: { seconds: 12, voice: true } });
    expect(readMessage({ Info: info, Message: { extendedTextMessage: { text: "Quero saber mais", contextInfo: { externalAdReply: { title: "Pet lotado", sourceType: "ad", sourceID: "123", ctwaClid: "abc" } } } } })).toMatchObject({ text: "Quero saber mais", ad: { title: "Pet lotado", sourceId: "123", clid: "abc" } });
    expect(readMessage({ Info: info, Message: { ephemeralMessage: { message: { conversation: "some" } } } })).toMatchObject({ text: "some" });
  });
  it("sabe quando a conversa veio de anúncio da Meta", () => {
    const adOf = (contextInfo: unknown) => { const read = readMessage({ Info: info, Message: { extendedTextMessage: { text: "oi", contextInfo } } }); return read && "ad" in read ? read.ad : undefined; };
    for (const mark of [{ externalAdReply: { ctwaClid: "abc" } }, { externalAdReply: { sourceType: "ad" } }, { entryPointConversionSource: "ctwa_ad" }, { conversionSource: "FB_Ads" }]) expect(adOf(mark)).toBeDefined();
    // Prévia de link e botão do perfil também trazem dados, e não são anúncio.
    for (const other of [undefined, {}, { externalAdReply: { title: "Um site", sourceURL: "https://site.com" } }, { entryPointConversionSource: "click_to_chat_link" }]) expect(adOf(other)).toBeUndefined();
    expect(adOrigin({ title: "Pet lotado", sourceId: "123", app: "instagram" })).toEqual({ utm_source: "instagram", utm_medium: "paid_social", utm_content: "Pet lotado · 123" });
    for (const [ad, source] of [[{}, "meta"], [{ url: "https://fb.me/x" }, "facebook"], [{ url: "https://www.instagram.com/p/x" }, "instagram"]] as const) {
      expect(adOrigin(ad).utm_source).toBe(source);
      expect(channelOf(adOrigin(ad))).toEqual({ channel: "meta_ads", paid: true });
    }
  });
  it("lê a mensagem automática de empresa", () => {
    for (const message of [{ templateMessage: { hydratedTemplate: { hydratedContentText: "Seu pedido saiu" } } }, { templateMessage: { Format: { HydratedFourRowTemplate: { hydratedContentText: "Seu pedido saiu" } } } }, { interactiveMessage: { body: { text: "Seu pedido saiu" } } }, { buttonsMessage: { contentText: "Seu pedido saiu" } }, { listMessage: { title: "Loja", description: "Seu pedido saiu" } }]) expect(readMessage({ Info: info, Message: message })).toMatchObject({ kind: "texto", text: "Seu pedido saiu" });
    expect(readMessage({ Info: info, Message: { pollCreationMessageV3: { name: "Qual dia?" } } })).toMatchObject({ text: "Enquete: Qual dia?" });
    expect(readMessage({ Info: info, Message: { albumMessage: { expectedImageCount: 3 } } })).toBeNull();
    expect(readMessage({ Info: info, Message: { orderMessage: { orderID: "1" } } })).toMatchObject({ kind: "outro" });
  });
  it("ignora status, reação e aviso interno", () => {
    const ok = { conversation: "oi" };
    expect(readMessage({ Info: { ...info, Chat: "status@broadcast" }, Message: ok })).toBeNull();
    expect(readMessage({ Info: info, Message: ok, isStatus: true })).toBeNull();
    expect(readMessage({ Info: info, Message: { reactionMessage: { text: "👍" } } })).toBeNull();
    expect(readMessage({ Info: info, Message: { senderKeyDistributionMessage: {} } })).toBeNull();
    for (const odd of [null, "x", [], {}, { Info: 3 }]) expect(readMessage(odd)).toBeNull();
  });
  it("lê o grupo sabendo quem escreveu, e sem confundir com um lead", () => {
    const group = { ...info, Chat: "120363000000000001@g.us", IsGroup: true, Sender: "100000000000001:7@lid", SenderAlt: "5564999990001:7@s.whatsapp.net", PushName: "Ana Teste" };
    const author = { jid: "100000000000001@lid", name: "Ana Teste", phone: "5564999990001" };
    const ad = { extendedTextMessage: { text: "olha", contextInfo: { stanzaId: "Q1", participant: "100000000000002:3@lid", quotedMessage: { conversation: "qual?" }, externalAdReply: { ctwaClid: "x", sourceType: "ad" } } } };
    const read = readMessage({ Info: group, Message: ad });
    expect(read).toMatchObject({ jid: "120363000000000001@g.us", group: true, author, text: "olha", preview: "Ana: olha", quoted: { wa_id: "Q1", author: "100000000000002@lid" } });
    expect(read).toMatchObject({ ad: undefined });
    for (const key of ["name", "phone", "phone_key"]) expect(read).not.toHaveProperty(key);
    const ours = readMessage({ Info: { ...group, IsFromMe: true }, Message: { conversation: "oi" } });
    expect(ours).toMatchObject({ mine: true, preview: "oi" });
    expect(ours).not.toHaveProperty("author");
    // O histórico e o aviso resumido da conta chegam em outros formatos.
    expect(readMessage({ key: { remoteJid: group.Chat, id: "H1", fromMe: false, participant: author.jid, participantAlt: "5564999990001@s.whatsapp.net" }, pushName: "Ana Teste", messageTimestamp: 1766664000, message: { conversation: "oi" } }, true)).toMatchObject({ group: true, author, past: true });
    expect(readAccountMessage("message.received", { message_id: "M9", chat: group.Chat, from: "5564999990001@s.whatsapp.net", is_group: true, push_name: "Ana Teste", timestamp: "2026-12-25T12:00:00Z", type: "text", text: "oi" })).toMatchObject({ group: true, author: { jid: "5564999990001@s.whatsapp.net", phone: "5564999990001" }, preview: "Ana: oi" });
    expect(readAccountMessage("message.reaction", { target_message_id: "M1", reaction: "👍", from_me: false, is_group: true, from: author.jid })).toEqual({ change: "reagir", wa_id: "M1", emoji: "👍", mine: false, author: author.jid });
    // Uma pessoa ler não quer dizer que o grupo inteiro leu.
    expect(readAccountMessage("message.read", { message_ids: ["M1"], is_group: true })).toMatchObject({ receipt: "entregue" });
    expect(readReceipt("Read", { MessageIDs: ["M1"], IsGroup: true })).toMatchObject({ receipt: "entregue" });
  });
  it("entende mensagem editada e apagada", () => {
    expect(readMessage({ Info: info, Message: { protocolMessage: { type: 14, key: { ID: "X0" }, editedMessage: { conversation: "certo" } } } })).toEqual({ change: "editar", wa_id: "X0", text: "certo" });
    expect(readMessage({ Info: info, Message: { protocolMessage: { type: 0, key: { id: "X0" } } } })).toEqual({ change: "apagar", wa_id: "X0", text: "" });
  });
  it("sabe a mensagem respondida, o recibo e a reação", () => {
    const quote = { conversation: "quanto custa?" };
    expect(readMessage({ Info: info, Message: { extendedTextMessage: { text: "depende", contextInfo: { stanzaID: "Q1", quotedMessage: quote } } } })).toMatchObject({ text: "depende", quoted: { wa_id: "Q1", kind: "texto", text: "quanto custa?" } });
    expect(readMessage({ Info: info, Message: { imageMessage: { mimetype: "image/jpeg", fileLength: 2048, contextInfo: { stanzaId: "Q1", quotedMessage: { audioMessage: {} } } } } })).toMatchObject({ kind: "imagem", media: { size: 2048 }, quoted: { kind: "audio" } });
    expect(readAccountMessage("message.read", { message_ids: ["M1", "M2"], is_group: false })).toEqual({ change: "recibo", wa_ids: ["M1", "M2"], receipt: "lida" });
    expect(readAccountMessage("message.delivered", { message_ids: [] })).toBeNull();
    expect(readAccountMessage("message.reaction", { target_message_id: "M1", reaction: "👍", from_me: false })).toEqual({ change: "reagir", wa_id: "M1", emoji: "👍", mine: false });
    expect(readReceipt("Read", { MessageIDs: ["M1"], IsGroup: false })).toEqual({ change: "recibo", wa_ids: ["M1"], receipt: "lida" });
    expect(readReceipt("ReadSelf", { MessageIDs: ["M1"] })).toBeNull();
  });
  it("lê o histórico nos formatos conhecidos", () => {
    const old = { key: { id: "H1", remoteJid: "556499990001@s.whatsapp.net", fromMe: true }, message: { conversation: "antes" }, messageTimestamp: 1766577600 };
    expect(historyMessages({ data: { chat: "x", messages: [old] } })).toEqual([old]);
    expect(readMessage(old, true)).toMatchObject({ wa_id: "H1", mine: true, text: "antes", past: true, sent_at: "2025-12-24T12:00:00.000Z" });
    expect(historyMessages({ ok: true, list: [1, 2] })).toEqual([]);
  });
});

const stages: CrmStage[] = [{ id: "s1", funnel: "aquisicao", name: "Novo", position: 1, chance: 10, staleDays: 1, color: "violet", icon: "entrada" }, { id: "s2", funnel: "aquisicao", name: "Reunião", position: 2, chance: 50, staleDays: 7, color: "amber", icon: "reuniao" }];
const recStages: CrmStage[] = [{ id: "r1", funnel: "recorrencia", name: "Pós-venda", position: 1, chance: 30, staleDays: 7, color: "green", icon: "foguete" }, { id: "r2", funnel: "recorrencia", name: "Possível recompra", position: 2, chance: 85, staleDays: 5, color: "amber", icon: "negociacao" }];
const NOW = Date.parse("2026-12-24T15:00:00Z");
const deal = (over: Partial<CrmDeal>): CrmDeal => ({
  id: "d", contactId: "c", contact: { id: "c", name: "Ana", phone: null, email: null, instagram: null, business: null, businessTypes: [], city: null, uf: null, team: null, revenue: null, pains: [], createdAt: "" },
  funnel: "aquisicao", stageId: "s1", furthest: 1, status: "aberto", service: null, monthCents: 100000, onceCents: 0, months: null, expectedOn: null, lostReason: null, lostNote: null, closedAt: null,
  stageSince: "2026-12-20T12:00:00Z", touchedAt: "2026-12-20T12:00:00Z", seenAt: "2026-12-20T12:00:00Z", channel: "direto", paid: false, origin: {}, projectId: null, createdAt: "2026-12-20T12:00:00Z", tagIds: [], ownerId: null, chat: null, form: null, activities: [], ...over,
});
const step = (dueOn: string) => ({ id: "a", dealId: "d", kind: "ligacao" as const, title: "Ligar", dueOn, dueTime: null, doneAt: null });

describe("contas", () => {
  it("diz por que cada lead precisa de alguém", () => {
    const why = (over: Partial<CrmDeal>) => attention(deal(over), stages[0], "2026-12-24", NOW);
    expect(why({ seenAt: null })).toBe("novo");
    expect(why({ activities: [step("2026-12-23")] })).toBe("atrasado");
    expect(why({ activities: [step("2026-12-24")] })).toBe("hoje");
    expect(why({ activities: [step("2026-12-30")] })).toBeNull();
    expect(why({})).toBe("parado");
    expect(why({ touchedAt: "2026-12-24T14:00:00Z" })).toBe("sem-passo");
    expect(why({ status: "ganho" })).toBeNull();
    expect(why({ chat: { id: "x", unread: 2, lastAt: null, lastText: null, lastMine: false, photoAt: null } })).toBe("responder");
    expect(stalledDays(deal({}), stages[0], "2026-12-24", NOW)).toBe(4);
  });
  it("previsão usa a chance da etapa, e só do que está aberto", () => {
    expect(forecast([deal({}), deal({ stageId: "s2", onceCents: 5000 }), deal({ status: "ganho" })], stages)).toEqual({ count: 2, month: 60000, once: 2500 });
  });
  it("resultado conta quem chegou e quem fechou no período", () => {
    const all = [
      deal({ id: "1", channel: "meta_ads", paid: true, origin: { utm_campaign: "A" }, status: "ganho", closedAt: "2026-12-24T12:00:00Z" }),
      deal({ id: "2", channel: "meta_ads", paid: true, origin: { utm_campaign: "A" }, status: "perdido", lostReason: "Achou caro", closedAt: "2026-12-24T12:00:00Z", furthest: 2 }),
      deal({ id: "3" }), deal({ id: "4", createdAt: "2026-11-01T12:00:00Z", status: "ganho", closedAt: "2026-12-05T12:00:00Z" }),
    ];
    const report = results(all, stages, { from: "2026-12-01", to: "2026-12-31" });
    expect(report).toMatchObject({ arrived: 3, lost: 1, winRate: 67, cycleDays: 19, reasons: [{ label: "Achou caro", count: 1 }] });
    expect(report.won).toEqual({ count: 2, month: 200000, once: 0 });
    expect(report.funnel.map((item) => item.count)).toEqual([3, 2, 1]);
    expect(report.channels[0]).toMatchObject({ id: "meta_ads", leads: 2, won: 1, lost: 1, month: 100000 });
  });
  it("a temperatura diz o que contou", () => {
    const hot = heat(deal({ touchedAt: "2026-12-24T12:00:00Z", form: { state: "completo", step: 8, total: 8, version: "completa" }, contact: { ...deal({}).contact, revenue: "R$ 150 mil a R$ 300 mil", pains: ["Horário vazio na agenda"] } }), NOW);
    expect([hot.level, hot.reasons.length]).toEqual(["quente", 3]);
    expect(heat(deal({ touchedAt: "2026-12-01T12:00:00Z" }), NOW)).toEqual({ level: "frio", points: -2, reasons: [{ rule: "parado", points: -2, good: false, text: "Nada aconteceu nos últimos 23 dias" }] });
    expect([hot.points, HEAT_RULES.length]).toEqual([5, 8]);
    // Quem acabou de ser respondido não vira frio por isso.
    const chat = (lastMine: boolean) => ({ id: "c", phone: null, name: null, contactId: null, lastAt: "2026-12-24T12:00:00Z", lastText: "Oi", lastMine, unread: 0, archived: false, pinned: false, ad: null, photoAt: null });
    const told = { ...deal({}).contact, pains: ["Horário vazio na agenda"] };
    expect([true, false].map((mine) => heat(deal({ touchedAt: "2026-12-24T12:00:00Z", contact: told, chat: chat(mine) }), NOW).level)).toEqual(["morno", "morno"]);
    expect(suggestions(stages[1])[0].title).toBe("Confirmar a reunião");
    expect(suggestions(undefined)).toHaveLength(3);
  });
  it("o caminho e a linha do tempo somam o mesmo que os leads", () => {
    const all = [deal({ paid: true, channel: "meta_ads", form: { state: "parcial", step: 1, total: 8, version: "completa" } }), deal({ id: "2" }), deal({ id: "3", createdAt: "2026-12-22T01:00:00Z" })];
    expect(flows(all)).toEqual([{ channel: "meta_ads", door: "site", status: "aberto", count: 1, cents: 0, priced: 0 }, { channel: "direto", door: "manual", status: "aberto", count: 2, cents: 0, priced: 0 }]);
    const days = timeline(all, { from: "2026-12-20", to: "2026-12-31" }, "2026-12-24");
    expect([days.step, days.points.length, days.points[0], days.points[1].free]).toEqual(["dia", 5, { from: "2026-12-20", to: "2026-12-20", paid: 1, free: 1 }, 1]);
    const months = timeline(all, { from: "2026-01-15", to: null }, "2026-12-24");
    expect([months.step, months.points.length, months.points[1].from, months.points.at(-1)!.to]).toEqual(["mes", 12, "2026-02-01", "2026-12-24"]);
    expect(timeline([], { from: null, to: null }, "2026-12-24").points).toHaveLength(1);
  });
  it("lê dinheiro do jeito que se escreve aqui", () => {
    expect(["1.990", "1990", "R$ 1.990,50", "", "1990.5", "abc", "1.99.0"].map(centsFrom)).toEqual([199000, 199000, 199050, 0, 199050, null, null]);
  });
  it("a planilha não executa nada que veio do formulário", () => {
    expect(toCsv([['=1+1', 'a"b']])).toBe('\ufeff"\'=1+1";"a""b"');
  });
  it("separa etapas e resultados entre Aquisição e Recorrência e sugere passos do ciclo", () => {
    const allStages = [...stages, ...recStages];
    expect(funnelStages(allStages, "aquisicao").map((item) => item.id)).toEqual(["s1", "s2"]);
    expect(funnelStages(allStages, "recorrencia").map((item) => item.id)).toEqual(["r1", "r2"]);
    expect(suggestions(recStages[0])[0].title).toContain("pós-venda");
    expect(suggestions({ id: "rx", funnel: "aquisicao", name: "Reativação", position: 2, chance: 20, staleDays: 5, color: "orange", icon: "espera" })[0].title).toContain("reativação");
    const mixed = [
      deal({ id: "a1", funnel: "aquisicao", stageId: "s1", status: "ganho", closedAt: "2026-12-24T12:00:00Z" }),
      deal({ id: "r1", funnel: "recorrencia", stageId: "r1", status: "aberto" }),
    ];
    const acq = results(mixed, allStages, { from: "2026-12-01", to: "2026-12-31" }, "aquisicao");
    const rec = results(mixed, allStages, { from: "2026-12-01", to: "2026-12-31" }, "recorrencia");
    expect([acq.arrived, acq.won.count, rec.arrived, rec.won.count]).toEqual([1, 1, 1, 0]);
    expect(rec.funnel.at(-1)?.label).toBe("Recomprou");
    const back = { ...stages[1], id: "volta", name: "Reativação", position: 2 };
    const full = [stages[0], back, { ...stages[1], position: 3 }, ...recStages];
    expect([nextStage(full, stages[0])?.id, nextStage(full, back)?.id, nextStage(full, recStages[1])]).toEqual(["s2", "s2", undefined]);
    expect(results(mixed, full, { from: null, to: null }, "aquisicao").funnel.map((item) => item.id)).toEqual(["s1", "s2", "ganho"]);
  });
});

it("o endereço de quem chamou vem do proxy, e a ligação do WhatsApp só do sistema publicado", () => {
  const request = (headers: Record<string, string>) => new Request("http://x/", { headers });
  expect(callerIp(request({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" }))).toBe("203.0.113.9");
  expect(callerIp(request({ "x-forwarded-for": "<script>" }))).toBeUndefined();
  expect(publicOrigin(request({ "x-forwarded-host": "os.vizantu.pet", "x-forwarded-proto": "https" }))).toBe("https://os.vizantu.pet");
  expect(publicOrigin(request({ host: "localhost:3000" }))).toBeNull();
});
