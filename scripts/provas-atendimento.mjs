// Importa o fechamento local já avaliado. Nunca consulta a API nem escreve no Tintim.
// node --experimental-strip-types scripts/provas-atendimento.mjs <mês.json> <pasta da leitura>
import { readFileSync, readdirSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { splitAttendances, measure, readAttendances, isAutomatic } from "../src/lib/service/analysis.ts";
import { topics, paymentSignal, summarizeEvidence, redactMessage } from "../src/lib/service/evidence.ts";

const [file, folder] = process.argv.slice(2);
const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const snapshot = json(file);
const { month, readAt, client, review } = snapshot;
const load = (name) => json(join(folder, name));
const conversations = new Map(load("todas/conversas.json").map((c) => [String(c.id), c]));
const byIndex = [...load("mes.json").map((m) => m.id), ...load("todas/idx.json")].map(String);
const notes = new Map(),
  missing = new Map();
const labels = Object.fromEntries(Array.from("PREMCNOFVQSH", (k, i) => [k, review.criteria[i].label]));
const losses = {
  sc: "Ninguém chamou de novo",
  tx: "Taxa de entrega",
  fa: "Produto em falta",
  pq: "Só pesquisando",
  dm: "Demora na resposta",
  pr: "Preço",
  fe: "Loja já fechada",
};
const flags = {
  G: "Esquecido",
  B: "Promessa sem cumprir",
  Xy: "Reclamação resolvida",
  Xn: "Reclamação pendente",
  Uy: "Urgência encaminhada",
  Un: "Urgência sem encaminhamento",
};
function addNote(line) {
  const shortage = line.match(/^FALTA (.+):\s*(.+)/);
  if (shortage) {
    for (const n of shortage[2].match(/\d+/g) ?? []) missing.set(+n, [...(missing.get(+n) ?? []), shortage[1]]);
    return;
  }
  const match = line.trim().match(/^(\d+)(?:\/(\d+))?\s+(.+)/);
  if (!match) return;
  const n = +match[1],
    marks = match[3].split(/\s+/);
  if (!marks.includes("I") && !marks.includes("Z")) notes.set(n, [...(notes.get(n) ?? []), { day: match[2], marks }]);
}
// O primeiro lote guarda as marcações num literal. Lê apenas os dados, sem executar o gerador.
const initial = readFileSync(join(folder, "monta.mts"), "utf8").match(/const grades = `([^`]+)`/);
initial?.[1].split(";").forEach(addNote);
const batch = join(folder, "todas");
for (const name of readdirSync(batch).filter((f) => /^n0.*\.txt$/.test(f)))
  readFileSync(join(batch, name), "utf8").split("\n").forEach(addNote);

const PROMISE = /vou (verificar|conferir|falar com)|te (aviso|retorno)|já te (passo|envio|falo)|irei (verificar|conferir)|vamos (estar )?verifica|já verifico/i;
const local = (at) => new Date(Date.parse(at) - 10800000).toISOString().slice(0, 16);
const cases = [];
const knownNames = new Set(review.sellers.map((s) => s.name).filter(Boolean));
for (const contact of snapshot.contacts) {
  if (client.ignore.includes(contact.id)) continue;
  const n = Number(contact.id.slice(1));
  const source = conversations.get(byIndex[n]);
  if (!source || source.first_message_datetime !== contact.first || source.last_message_datetime !== contact.last)
    throw Error("A leitura não corresponde ao fechamento.");
  const messages = source.messages.map((m) => ({ at: m.at, fromMe: m.me, text: m.t ?? "" }));
  const groups = splitAttendances(messages);
  const initial = readAttendances([{ id: contact.id, source: contact.source, messages }]);
  const items = contact.items.map((item, i) => {
    if (groups[i]?.[0]?.at !== item.startedAt) throw Error("Horário do atendimento incompatível.");
    const a = measure(item, client.hours, Date.parse(readAt));
    const at = local(a.startedAt);
    const talk = groups[i].filter((m, j, g) => !isAutomatic(m, g[j - 1]));
    const cleanNames = (source.name ?? "").split(/\s+/).filter((s) => s.length > 2 && /^\p{L}+$/u.test(s) && !knownNames.has(s));
    const redact = (m) => {
      let text = redactMessage(m.text);
      for (const word of cleanNames) text = text.replace(new RegExp("(?<!\\p{L})" + word + "(?!\\p{L})", "gui"), "[…]");
      return text;
    };
    const seller = client.names?.[a.seller] ?? a.seller;
    return {
      id: contact.id + "-" + i,
      contact: contact.id,
      at,
      seller: knownNames.has(seller) ? seller : null,
      sold: a.sold,
      marked: contact.bought,
      payment: paymentSignal(talk),
      categories: topics(
        talk
          .filter((m) => !m.fromMe)
          .map((m) => m.text)
          .join("\n"),
      ),
      issues: a.unanswered && a.kind === "pedido" ? ["Sem resposta"] : [],
      criteria: {},
      missing: [],
      consult: false,
      lines: groups[i].map((m) => ({
        at: local(m.at),
        store: m.fromMe,
        text: redact(m),
        payment: paymentSignal([m]) ? true : undefined,
      })),
    };
  });
  const current = items.filter((x) => x.at.startsWith(month));
  if (!current.length) continue;
  for (const { day, marks } of notes.get(n) ?? []) {
    const same = day ? current.filter((c) => c.at.slice(8, 10) === day) : current;
    const rank = (c) => Number(initial[items.indexOf(c)].sold) * 1e5 + initial[items.indexOf(c)].messages;
    const record =
      [...same].sort((a, b) => rank(b) - rank(a))[0] ?? current.find((c) => c.lines.some((l) => l.at.slice(8, 10) === day));
    if (!record) continue;
    const i = items.indexOf(record);
    const got = { P: !!record.seller };
    const wait = measure(contact.items[i], client.hours, Date.parse(readAt)).waits[0];
    if (wait != null) got.Q = wait <= 5;
    for (const k of marks) {
      if (/^[REMCNOFVS][yn]$/.test(k)) got[k[0]] = k[1] === "y";
      if (flags[k]) record.issues.push(flags[k]);
      if (k === "K") record.consult = true;
      if (k.startsWith("L:")) record.lost = losses[k.slice(2)];
    }
    if ("C" in got) got.E ??= false;
    if (record.sold || marks.some((m) => m.startsWith("$"))) got.O ??= false;
    if (record.sold || marks.some((m) => ["L:sc", "L:pq"].includes(m))) got.V ??= false;
    if (marks.some((m) => ["L:tx", "L:pr"].includes(m))) got.N ??= false;
    if (items.slice(0, i).some((x) => x.sold)) got.R ??= false;
    if (marks.includes("B")) got.H = false;
    else if (groups[i].some((m) => m.fromMe && PROMISE.test(m.text))) got.H = true;
    for (const [k, v] of Object.entries(got)) record.criteria[labels[k]] = v;
  }
  for (const product of missing.get(n) ?? []) {
    const token = product.split(" ")[0].toLowerCase();
    const candidates = current.filter((c) => c.lines.some((l) => l.text.toLowerCase().includes(token)));
    const match =
      candidates.find((c) => c.lost === losses.fa) ??
      candidates[0] ??
      current.find((c) => c.lost === losses.fa) ??
      (current.length === 1 ? current[0] : null);
    if (match) match.missing.push(product);
  }
  for (const item of current) {
    if (item.consult && !item.categories.includes("Consultas")) item.categories.push("Consultas");
    if (item.lost === losses.fa && !item.missing.length) item.missing.push("Item não identificado");
    cases.push(item);
  }
}
const summary = summarizeEvidence(cases, month, readAt);
if (summary.conversations !== review.read - client.ignore.length || cases.filter((c) => c.sold).length !== review.sales.count)
  throw Error("Os totais não conferem com o relatório.");
const output = file + ".provas.json";
writeFileSync(
  output,
  JSON.stringify({
    summary,
    cases,
    leads: Object.fromEntries(cases.map((c) => [c.contact, byIndex[Number(c.contact.slice(1))]])),
  }),
  { mode: 0o600 },
);
chmodSync(output, 0o600);
console.log(summary, {
  avaliados: cases.filter((c) => Object.keys(c.criteria).length).length,
  consultas: cases.filter((c) => c.consult).length,
  faltas: cases.filter((c) => c.missing.length).length,
  perdas: cases.filter((c) => c.lost).length,
});
