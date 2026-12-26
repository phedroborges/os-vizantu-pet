import type { DashboardPeriod } from "@/lib/dashboard-period";
import type { OpeningHours, ServiceReport, StoredAttendance } from "@/lib/service/analysis";
import { buildReport, type ServiceContact } from "@/lib/service/report";

const DAYS = 150;
const HOUR = 3_600_000;
const MINUTE = 60_000;
const SELLERS = ["Bruna Exemplo", "Caio Exemplo", "Bruna Exemplo", null, "Lia Exemplo", "Bruna Exemplo", null, "Caio Exemplo"];
export const demoHours: OpeningHours = { 1: [480, 1080], 2: [480, 1080], 3: [480, 1080], 4: [480, 1080], 5: [480, 1080], 6: [480, 720] };

/** Sorteio que dá sempre o mesmo resultado. */
function dice(seed: number) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** Conversas inventadas: a prévia não guarda conversa nem avaliação de gente real. */
function demoContacts(now: number): ServiceContact[] {
  const roll = dice(77);
  const midnight = Math.floor((now - 3 * HOUR) / (24 * HOUR)) * 24 * HOUR + 3 * HOUR;
  const contacts: ServiceContact[] = [];
  for (let day = DAYS; day >= 0; day--) {
    const start = midnight - day * 24 * HOUR;
    const weekday = new Date(start).getUTCDay();
    const many = Math.round((weekday === 0 ? 2 : weekday === 6 ? 5 : 8) * (0.6 + roll() * 0.7) * (1.3 - day / 300));
    for (let turn = 0; turn < many; turn++) {
      const id = `${day}-${turn}`;
      const source = roll() < 0.35 ? "meta" : roll() < 0.12 ? "google" : "untracked";
      const visits = [0, ...(roll() < 0.35 ? [3 + Math.floor(roll() * 25)] : [])];
      const items = visits.flatMap((after): StoredAttendance[] => {
        const asked = start + after * 24 * HOUR + (8 + roll() * (weekday === 6 ? 4 : 10)) * HOUR;
        if (asked > now - HOUR) return [];
        const lost = roll() < 0.05;
        const replies = Array.from({ length: lost ? 0 : 1 + Math.floor(roll() * 7) }, (_, index): [number, number] => {
          const from = asked + index * 6 * MINUTE;
          return [from, from + (0.4 + roll() ** 3 * (index ? 6 : 14 + day / 12)) * MINUTE];
        });
        const sold = !lost && roll() < 0.26;
        return [{
          conversationId: id, source, startedAt: new Date(asked).toISOString(),
          kind: roll() < 0.1 ? "reacao" : roll() < 0.08 ? "ativo" : "pedido",
          seller: lost ? null : SELLERS[Math.floor(roll() * SELLERS.length)], replies,
          talked: lost ? null : [asked, replies.at(-1)![1]], waiting: lost ? asked : null,
          sold, unmarkedSale: sold, led: roll() < 0.45, messages: replies.length * 3 + 2, clientMessages: replies.length + 2,
        }];
      });
      const sold = items.some((item) => item.sold);
      // Uma parte das vendas fica sem valor na conversa, como na vida real.
      const cents = sold && (day + turn) % 6 ? 2500 + Math.round(((day * 37 + turn * 61) % 180) * (source === "meta" ? 1.3 : 1)) * 100 : undefined;
      if (items.length) contacts.push({ id, source, cents, bought: sold && roll() < 0.8, first: items[0].startedAt, last: items.at(-1)!.startedAt, changed: null, items, whole: true });
    }
  }
  return contacts;
}

export const demoService = (hours: OpeningHours, period: DashboardPeriod, now: number): ServiceReport =>
  buildReport(demoContacts(now), { account: "exemplo", hours, sale: "conversa" }, now, period);
