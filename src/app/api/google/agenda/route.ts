import { calendarState, removeCalendar } from "@/lib/google/calendar";
import { crmRoute } from "@/lib/crm/route";

// A agenda do CRM no Google de quem está logado. Cada um só vê e desliga a sua.
export const dynamic = "force-dynamic";
export const GET = () => crmRoute("abrir a agenda do Google", (user) => calendarState(user.id));
export const DELETE = () => crmRoute("desligar a agenda do Google", async (user) => { await removeCalendar(user.id); return { ok: true }; });
