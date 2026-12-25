// O que chega do formulário do site. O endereço é público, então nada aqui é
// confiável: só passa o que tem o formato combinado, no tamanho combinado.
import { appOf, channelOf, cleanOrigin, siteChannel } from "./origin";
import { normalizePhone, phoneKey } from "./phone";

/** De onde o formulário pode ser enviado. */
export const SITES = ["https://lp.vizantu.pet", "https://lps.vizantu.pet", "https://vizantu.pet", "https://www.vizantu.pet"];
export const MAX_BODY = 20_000;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) || undefined : undefined);
const list = (value: unknown) => (Array.isArray(value) ? value : [value]).flatMap((item) => text(item, 80) ?? []).slice(0, 12);
const whole = (value: unknown, fallback: number) => (Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 50 ? Number(value) : fallback);
const record = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const EVENTS: Record<string, "etapa" | "completo" | "desistiu"> = { lead_etapa: "etapa", lead_completo: "completo", lead_desqualificado: "desistiu" };

export type FormInput = {
  form_id: string; event: "etapa" | "completo" | "desistiu"; version: string; step: number; total: number; step_id?: string;
  contact: { name: string; phone: string; phone_key: string; email?: string; business?: string; types: string[]; city?: string; uf?: string; team?: string; pains: string[]; revenue?: string };
  answers: Record<string, unknown>;
  consent: { text: string; policy?: string; policy_version?: string; accepted_at: string; timezone?: string; place?: string; page?: string; browser?: string };
  channel: string; paid: boolean; origin: ReturnType<typeof cleanOrigin>; page?: string; ip?: string;
};

export function readForm(raw: unknown, ip?: string, now = Date.now()): { input: FormInput } | { error: string } {
  const body = record(raw);
  const data = record(body.dados);
  const accepted = record(body.consentimento);
  const event = EVENTS[String(body.evento)];
  const form_id = text(body.lead_id, 64);
  const name = text(data.nome, 120);
  const phone = normalizePhone(data.whatsapp);
  if (!event || !form_id || !/^[\w-]{8,64}$/.test(form_id)) return { error: "Envio inválido." };
  if (!name || !phone) return { error: "Faltou o nome ou o WhatsApp." };
  // Sem a autorização marcada não se guarda contato de ninguém.
  const consentText = text(accepted.texto, 1500);
  if (accepted.aceito !== true || !consentText) return { error: "Faltou a autorização." };
  const at = Date.parse(String(accepted.aceito_em));
  const app = appOf(text(accepted.navegador, 400));
  const origin = { ...cleanOrigin(body.origem), ...(app ? { app } : {}) };
  const { channel, paid } = channelOf(origin);
  const step = whole(body.etapa, 1);
  const contact: FormInput["contact"] = {
    name, phone, phone_key: phoneKey(phone), email: text(data.email, 160)?.toLowerCase(), business: text(data.negocio, 120), types: list(data.tipo),
    city: text(data.cidade, 80), uf: /^[A-Z]{2}$/.test(String(data.uf)) ? String(data.uf) : undefined, team: text(data.funcionarios, 40), pains: list(data.problemas), revenue: text(data.faturamento, 60),
  };
  return {
    input: {
      form_id, event, version: body.versao === "simples" ? "simples" : "completa", step, total: Math.max(step, whole(body.total_etapas, 1)), step_id: text(body.etapa_id, 40), contact,
      answers: Object.fromEntries(Object.entries({ nome: contact.name, whatsapp: contact.phone, email: contact.email, negocio: contact.business, tipo: contact.types, cidade: contact.city, uf: contact.uf, funcionarios: contact.team, problemas: contact.pains, faturamento: contact.revenue, ciente: text(data.ciente, 80) }).filter(([, value]) => value && value.length)),
      // O relógio é do aparelho da pessoa: hora sem sentido vira a do servidor, que não muda entre as etapas.
      consent: { text: consentText, policy: text(accepted.politica, 200), policy_version: text(accepted.politica_versao, 40), accepted_at: new Date(Number.isFinite(at) && Math.abs(now - at) < 400 * 86_400_000 ? at : 0).toISOString(), timezone: text(accepted.fuso, 60), place: text(accepted.onde, 80), page: text(accepted.pagina, 500), browser: text(accepted.navegador, 400) },
      channel: siteChannel(channel), paid, origin, page: text(body.pagina, 500), ip,
    },
  };
}

/** Trava simples contra enxurrada, por endereço. Vale para um processo só, que
 * é como o sistema roda. */
export function limiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now()): boolean => {
    if (hits.size > 5000) hits.clear();
    const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
    if (recent.length >= max) return false;
    hits.set(key, [...recent, now]);
    return true;
  };
}
