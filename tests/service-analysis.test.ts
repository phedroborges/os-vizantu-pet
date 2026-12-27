import { describe, expect, it } from "vitest";
import { formatWait, introducedAs, isAcknowledgement, measure, openMinutes, readAttendances, sameSeller, summarize, type OpeningHours, type ServiceConversation } from "@/lib/service/analysis";
import { checkHours, describeHours } from "@/lib/service/hours";

const week: [number, number] = [450, 1080];
const hours: OpeningHours = { 1: week, 2: week, 3: week, 4: week, 5: week, 6: [450, 840] };
// Horários em UTC: 13:00Z é 10h na loja. 2026-12-23 é quarta.
const talk = (id: string, ...lines: [who: "C" | "L", at: string, text: string][]): ServiceConversation => ({
  id, source: "untracked",
  messages: lines.map(([who, at, text]) => ({ fromMe: who === "L", at: `2026-12-${at}:00Z`, text })),
});

const later = Date.parse("2026-12-30T15:00:00Z");
const read = (list: ServiceConversation[], open = hours, now = later) => sameSeller(readAttendances(list).map((item) => measure(item, open, now)));

describe("tempo de resposta", () => {
  it("conta só com a loja aberta", () => {
    expect(openMinutes(Date.parse("2026-12-23T20:50:00Z"), Date.parse("2026-12-24T10:40:00Z"), hours)).toBe(20);
    expect(openMinutes(Date.parse("2026-12-27T12:00:00Z"), Date.parse("2026-12-27T15:00:00Z"), hours)).toBe(0);
    expect(openMinutes(Date.parse("2026-12-25T12:00:00Z"), Date.parse("2026-12-25T15:00:00Z"), { ...hours, "2026-12-25": null })).toBe(0);
  });
  it("mede cada resposta desde a primeira mensagem sem retorno", () => {
    const [item] = read([talk("a", ["C", "23T13:00", "Oi"], ["C", "23T13:02", "Tem ração?"], ["L", "23T13:05", "Temos"], ["L", "23T13:06", "R$ 80"], ["C", "23T13:10", "E entrega?"], ["L", "23T13:11", "Sim"])]);
    expect(item.waits).toEqual([5, 1]);
    expect(item.duration).toBe(11);
    expect(item.unanswered).toBe(false);
  });
  it("o que foi respondido com a loja fechada não entra no tempo", () => {
    const night = talk("a", ["C", "23T22:00", "Tem ração?"], ["L", "23T22:05", "Temos"], ["C", "23T22:10", "Entrega?"], ["L", "24T10:35", "Sim"]);
    expect(read([night])[0]).toMatchObject({ waits: [null, 5], duration: 5 });
    expect(summarize(read([night])).firstReply).toBeNull();
    // Mudou o horário: a mesma leitura dá outra conta.
    expect(read([night], { ...hours, 3: [450, 1200] })[0].waits).toEqual([5, 55]);
  });
  it("só está sem resposta quem escreveu e a loja já abriu depois", () => {
    const night = talk("a", ["C", "23T22:00", "Tem ração?"]);
    expect(read([night], hours, Date.parse("2026-12-24T09:00:00Z"))[0].unanswered).toBe(false);
    expect(read([night], hours, Date.parse("2026-12-24T11:00:00Z"))[0].unanswered).toBe(true);
  });
  it("a resposta automática não vale como atendimento", () => {
    const item = talk("a", ["C", "23T22:00", "Vocês têm vaga?"]);
    item.messages.push({ fromMe: true, at: "2026-12-23T22:00:01Z", text: "No momento não estamos abertos. ".repeat(4) });
    expect(read([item])[0]).toMatchObject({ waits: [], unanswered: true, messages: 1 });
    item.messages[1].at = "2026-12-23T22:01:10Z";
    item.messages[1].text = "Oi! Aqui é o Caramelo. No momento não estamos abertos, mas entraremos em contato assim que possível!";
    expect(read([item])[0]).toMatchObject({ waits: [], seller: null });
  });
  it("agradecimento e risada não deixam o cliente esperando", () => {
    for (const text of ["Ok", "Tá bom, obrigada", "ok, obrigada", "Mto obrigada", "Certinho então", "Entendi", "Tá certo então", "stickerMessage", "👍", "É né kkkkkkk"]) expect(isAcknowledgement(text), text).toBe(true);
    for (const text of ["10", "Tem de 3kg?", "?", "Quero"]) expect(isAcknowledgement(text), text).toBe(false);
  });
});

describe("vendedor e venda", () => {
  it("reconhece quem se apresenta", () => {
    expect(introducedAs("Olá, tudo bem?\nMeu nome é Sara e irei te auxiliar")).toBe("Sara");
    expect(introducedAs("Me chamo Maria Julia e vou seguir com seu atendimento")).toBe("Maria Julia");
    expect(introducedAs("Sou a Fernanda, vou fazer seu atendimento")).toBe("Fernanda");
    expect(introducedAs("Oi, tudo bem?")).toBeNull();
  });
  it("cliente que volta outro dia é outro atendimento", () => {
    const items = read([talk("a", ["C", "21T13:00", "Tem ração?"], ["L", "21T13:01", "Meu nome é Sara"], ["C", "23T13:00", "Quero outra"], ["L", "23T13:03", "Obrigada pela preferência!"])]);
    expect(items.map((item) => [item.seller, item.sold])).toEqual([["Sara", false], [null, true]]);
  });
  it("agradecimento no fim fecha o assunto, pergunta não", () => {
    const end = (...texts: string[]) => read([talk("a", ["C", "23T13:00", "Tem ração?"], ["L", "23T13:01", "Temos"], ...texts.map((text, index) => ["C", `23T13:0${index + 2}`, text] as ["C", string, string]))])[0].unanswered;
    expect(end("Vou continuar com o remédio então", "Obg vcs")).toBe(false);
    expect(end("Eu q agradeço 🙌🏼")).toBe(false);
    expect(end("Guarda pra mim por favor")).toBe(true);
    expect(end("Qual o preço?", "Obrigada")).toBe(true);
  });
  it("saudação automática não é gente respondendo", () => {
    const item = talk("a", ["C", "23T13:00", "Oi"], ["L", "23T13:05", "Oi, sou a Flávia! Que bom te ver por aqui!"], ["L", "23T13:09", "Temos sim"]);
    expect(read([item])[0]).toMatchObject({ waits: [9], seller: null });
    expect(introducedAs("Disponível aqui")).toBeNull();
  });
  it("reconhece a venda e avisa quando o Tintim não marcou", () => {
    const sale = (text: string, bought = false) => read([{ ...talk("a", ["C", "23T13:00", "Quero uma"], ["L", "23T13:01", text]), bought }])[0];
    for (const text of ["Agradecemos a preferência", "Jajá estará chegando aí", "Já vamos mandar", "Vou separar aqui", "Combinado, está separada"]) expect(sale(text), text).toMatchObject({ sold: true, unmarkedSale: true });
    for (const text of ["Vou te mandar as fotos", "Posso mandar?", "Está separadinho o troco", "Já já ele responde"]) expect(sale(text).sold, text).toBe(false);
    expect(sale("Obrigada pela preferência!", true).unmarkedSale).toBe(false);
  });
  it("forma de pagamento enviada é venda, menos se o cliente desistir ou for conta antiga", () => {
    const sale = (...texts: ["C" | "L", string, string][]) => read([talk("a", ["C", "23T13:00", "Quero uma ração"], ...texts)])[0].sold;
    expect(sale(["L", "23T13:01", "Segue a chave Pix"])).toBe(true);
    expect(sale(["L", "23T13:01", "Segue a chave Pix"], ["C", "23T13:05", "Pode deixar, desisti"])).toBe(false);
    expect(sale(["L", "23T13:01", "Segue a chave Pix da notinha"])).toBe(false);
    expect(sale(["C", "23T13:01", "Aceita Pix ou cartão?"])).toBe(false);
  });
  it("reação a status e conversa puxada pela loja não entram na nota", () => {
    const report = summarize(read([
      talk("a", ["C", "23T13:00", "Tem ração?"]),
      talk("b", ["C", "23T13:00", "❤"], ["L", "23T13:09", "Linda né"]),
      talk("c", ["L", "23T13:00", "Já fez a vacina?"]),
    ]));
    expect(report).toMatchObject({ attendances: 1, reactions: 1, outbound: 1, unanswered: 1, messages: 4, clientMessages: 2 });
    expect(report.sellers).toHaveLength(1);
  });
});

it("escreve a espera do jeito que se fala", () => {
  expect([null, 0.8, 1.25, 25, 75, 120].map(formatWait)).toEqual(["–", "48 s", "1 min 15 s", "25 min", "1h15", "2h"]);
});

describe("horário de atendimento", () => {
  it("escreve por extenso", () => {
    expect(describeHours({ ...hours, "2026-12-25": null })).toBe("segunda a sexta das 7h30 às 18h, sábado das 7h30 às 14h");
    expect(describeHours({ 0: [480, 1320], 1: [480, 1320], 2: [480, 1320], 3: [480, 1320], 4: [480, 1320], 5: [480, 1320], 6: [480, 1320] })).toBe("todos os dias das 8h às 22h");
    expect(describeHours({ 1: week, 2: week, 4: week })).toBe("segunda e terça das 7h30 às 18h, quinta das 7h30 às 18h");
  });
  it("só aceita horário inteiro", () => {
    expect(checkHours({ ...hours, "2026-12-25": null })).toEqual({ ...hours, "2026-12-25": null });
    for (const wrong of [null, [], {}, { 1: null }, { 1: [600, 500] }, { 1: [0, 1500] }, { 1: ["8", "9"] }, { 1: [NaN, 5] }, { ...hours, 7: week }, { ...hours, "2026-02-31": null }, { ...hours, x: week }]) expect(checkHours(wrong), JSON.stringify(wrong)).toBeNull();
  });
});
