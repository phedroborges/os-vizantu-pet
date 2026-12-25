// O número é o que liga o formulário do site à conversa do WhatsApp. Aqui ele
// vira sempre a mesma coisa: só dígitos, com o 55 na frente.

export function normalizePhone(raw: unknown): string | null {
  const text = String(raw ?? "").trim();
  const digits = text.replace(/\D/g, "").replace(/^0+/, "");
  if (!text.startsWith("+") && (digits.length === 10 || digits.length === 11)) return "55" + digits;
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** O mesmo celular com e sem o nono dígito é a mesma pessoa. O WhatsApp ainda
 * responde sem ele em boa parte do Brasil. */
export function phoneKey(phone: string): string {
  return phone.length === 13 && phone.startsWith("55") && phone[4] === "9" ? phone.slice(0, 4) + phone.slice(5) : phone;
}

export function showPhone(phone?: string | null): string {
  if (!phone) return "";
  if (!/^55\d{10,11}$/.test(phone)) return "+" + phone;
  const local = phone.slice(4);
  return `(${phone.slice(2, 4)}) ${local.slice(0, -4)}-${local.slice(-4)}`;
}
