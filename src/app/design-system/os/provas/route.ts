import { readEvidence } from "../local-month";

// A prévia só entrega o índice e a conversa escolhida, nunca a base de mensagens.
async function local(req: Request) {
  const url = new URL(req.url);
  if (
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.get("host") ?? "") ||
    req.headers.get("sec-fetch-site") !== "same-origin" ||
    req.headers.get("x-vizantu") !== "provas"
  )
    return;
  const data = await readEvidence();
  if (data?.summary.readAt === url.searchParams.get("leitura") && data?.summary.month === url.searchParams.get("mes"))
    return data;
}
const headers = { "Cache-Control": "private, no-store" };
const absent = () => new Response(null, { status: 404, headers });
export async function GET(req: Request) {
  const data = await local(req);
  if (!data) return absent();
  const id = new URL(req.url).searchParams.get("caso");
  if (id) {
    const found = data.cases.find((c) => c.id === id);
    return found ? Response.json(found.lines, { headers }) : absent();
  }
  return Response.json(
    data.cases.map((c) => ({ ...c, lines: undefined })),
    { headers },
  );
}

// O arquivo é uma lista de conferência. Uma linha por contato, sem texto, nome, telefone ou valor presumido.
export async function POST(req: Request) {
  const data = await local(req);
  if (!data) return absent();
  const ids: unknown = await req.json().catch(() => null);
  if (!Array.isArray(ids) || !ids.length || !ids.every((v) => typeof v === "string")) return absent();
  const chosen = new Set(ids);
  const contacts = new Map<string, string[]>();
  for (const c of data.cases) {
    if (!chosen.has(c.id) || c.marked || !(c.sold || c.payment)) continue;
    const lead = data.leads[c.contact];
    if (!/^\d+$/.test(lead)) return absent();
    contacts.set(lead, [...(contacts.get(lead) ?? []), c.at.replace("T", " ")]);
    chosen.delete(c.id);
  }
  if (chosen.size || !contacts.size) return absent();
  const csv = [
    "Contato Tintim;Atendimentos selecionados;Datas em Brasília",
    ...Array.from(contacts, ([lead, dates]) => [lead, dates.length, dates.join(" | ")].join(";")),
  ];
  return new Response("\uFEFF" + csv.join("\r\n"), {
    headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=conferencia-tintim.csv",
    },
  });
}
