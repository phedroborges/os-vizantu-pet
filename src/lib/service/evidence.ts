/** Só metadados e trechos filtrados. Nunca incluir o nome ou telefone do contato. */
export type EvidenceLine = { at: string; store: boolean; text: string; payment?: boolean };
export type EvidenceCase = {
  id: string;
  contact: string;
  at: string;
  seller: string | null;
  sold: boolean;
  marked: boolean;
  payment?: string;
  categories: string[];
  issues: string[];
  criteria: Record<string, boolean>;
  missing: string[];
  lost?: string;
  consult: boolean;
  lines: EvidenceLine[];
};
export type EvidenceSummary = {
  month: string;
  readAt: string;
  conversations: number;
  /** `sold`: quantas dessas conversas tiveram venda no mesmo atendimento em que o tema apareceu. */
  categories: { label: string; count: number; sold?: number }[];
  identified: number;
  unmarked: number;
  leads: number;
  payments: number;
};
export type EvidenceFile = { summary: EvidenceSummary; cases: EvidenceCase[] };
export const normalizeText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const keywords: Record<string, RegExp> = {
  "Ração e alimentação":
    /\b(racao|racoes|rassao|raca[oã]|petiscos?|saches?|pat[eê]|biscoitos?|alimento|gran ?plus|golden|finotrato|premier|whiskas|atacama|quatree|formula natural|special dog|magnus|pedigree|royal canin|bionatural|besser|nutrilus|purina|friskies|farmina|pro ?plan|dog chow|origens|cat chow|sach[eê]zinhos?)\b/,
  Acessórios:
    /\b(coleira\w*|guia|peitoral|brinquedo\w*|casinha\w*|comedouro\w*|bebedouro\w*|aquario|caminhas?|cama|transporte|roup\w*|bola|bolinha|mordedor\w*|laco\w*|focinheira|arranhador|tela de protecao|portao|canguru|lampada|gaiola)\b/,
  Medicamentos:
    /\b(remedio\w*|medicamento\w*|vermifug\w*|antipulga\w*|anti[- ]?inflamatorio\w*|antibiotico\w*|vitamina\w*|suplemento\w*|probiotico\w*|nexga?rd\w*|simparic\w*|bravecto|credel[iy]o|frontline|sindolor|onsior|cronidor|creme 6a|dexatabs|biocanis|xanim|prohep|hphar|alantol|rilexine|gabapentina|dipirona|cortavance|comprimido\w*|injecao|pomada|colirio|antialergico|carrapato\w*|pulgas?|vermes?)\b/,
  Consultas:
    /\b(consultas?|consultorio|veterinari[oa]s?|veterinaria|vet|agendar consulta|atendimento veterinario|exame\w*|cirurgia\w*|castracao|ultrassom)\b/,
  "Higiene e cuidados":
    /\b(banho|tosa|higien\w*|shamp\w*|xampu|tapet\w*|areia|granulado|perfume|colonia|fraldas?|lencos?|sabonete|escova\w*|condicionador|limpador|allermyl)\b/,
  Vacinas: /\b(vacin\w*|v8|v10|antirrabica|antirabica|imuniza\w*)\b/,
};
export function topics(text: string) {
  const value = normalizeText(text);
  return Object.keys(keywords).filter((k) => keywords[k].test(value));
}
/** Indícios para conferência humana. Nenhum deles altera o faturamento ou a etapa. */
export function paymentSignal(messages: { fromMe: boolean; text: string }[]) {
  let offer = false,
    paid = false;
  for (const m of messages) {
    const s = normalizeText(m.text);
    if (/\b(cancel\w*|desisti|nao vou (comprar|querer)|estorno|devolvi|nao paguei|nao deu certo)\b/.test(s)) {
      offer = paid = false;
      continue;
    }
    if (
      m.fromMe &&
      /\b(formas? de pagamento|(?:nosso|chave|segue o|pelo|via) pix|pix ou|link (?:de |para )?pagamento|como (?:vai|prefere) pagar|dinheiro ou cartao|aceitamos (?:cartao|pix))\b/.test(
        s,
      )
    )
      offer = true;
    if (
      !s.includes("?") &&
      !/\b(nao|pendente|falta)\b/.test(s) &&
      (m.fromMe
        ? /\b(pagamento (recebido|confirmado)|pix (recebido|confirmado)|recebi o pix)\b/
        : /\b(paguei|fiz o pix|enviei o pix|pix feito|segue o comprovante|pagamento efetuado)\b/
      ).test(s)
    )
      paid = true;
  }
  return paid ? "Pagamento mencionado como feito" : offer ? "Forma de pagamento enviada" : undefined;
}

export function summarizeEvidence(cases: EvidenceCase[], month: string, readAt: string): EvidenceSummary {
  const count = (items: EvidenceCase[]) => new Set(items.map((c) => c.contact)).size;
  const unmarked = cases.filter((c) => c.sold && !c.marked);
  return {
    month,
    readAt,
    conversations: count(cases),
    identified: count(cases.filter((c) => c.categories.length)),
    categories: Object.keys(keywords)
      .map((label) => {
        const own = cases.filter((c) => c.categories.includes(label));
        return { label, count: count(own), sold: count(own.filter((c) => c.sold)) };
      })
      .sort((a, b) => b.count - a.count),
    unmarked: unmarked.length,
    leads: count(unmarked),
    payments: cases.filter((c) => c.payment && !c.sold).length,
  };
}

export function redactMessage(raw: string) {
  const text = raw.replace(/\s+/g, " ").trim();
  const media: Record<string, string> = {
    audioMessage: "Áudio",
    videoMessage: "Vídeo",
    imageMessage: "Foto",
    stickerMessage: "Figurinha",
    documentMessage: "Documento",
    locationMessage: "Localização",
    contactMessage: "Contato",
  };
  if (Object.hasOwn(media, text)) return "[" + media[text] + "]";
  if (!text) return "[Sem texto]";
  const s = normalizeText(text);
  if (
    /\b(chave pix|nosso pix|pix copia|cnpj|cpf|cep|bairro|rua|avenida|av\.|setor|quadra|lote|apartamento|residencial|endereco|localizacao|condominio|q[d]+[a.]?\s*\d|lt\s*\d|bloco|apto|referencia|entregar na|entregar no|meu nome|me chamo|nome completo|titular|banco|telefone|whatsapp:|senha)\b/.test(
      s,
    ) ||
    /@|https?:|www\.|(?:\d[\s().+/-]*){6}|[A-Za-z0-9_-]{24}/i.test(text)
  )
    return "[Dados pessoais ou de pagamento ocultos]";
  return text.replace(/\b(oi|olá|bom dia|boa (?:tarde|noite)|obrigad[oa]|dona|senhor[a]?)\s*,?\s+[\p{Lu}][\p{Ll}]+/gu, "$1 […]");
}
