import { NextResponse } from "next/server";
import { apiFailure } from "../api-error";
import { isResponse, requireUser } from "../authz";
import type { CurrentUser } from "../current-user";
import { GoogleError } from "../google/oauth";
import { rolesQueVeem } from "../permissions";
import { CrmInputError } from "./storage";

/** O CRM tem valor de venda e conversa de WhatsApp: só quem vê a área entra, e
 * cada rota ainda confere em access.ts se o que foi pedido é de quem pediu. */
export async function crmRoute(action: string, run: (user: CurrentUser) => Promise<unknown>): Promise<Response> {
  const user = await requireUser(rolesQueVeem("crm"));
  if (isResponse(user)) return user;
  try {
    const result = await run(user);
    return result instanceof Response ? result : NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof CrmInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof GoogleError) return NextResponse.json({ error: error.message }, { status: error.status });
    return apiFailure(error, action);
  }
}
export const bodyOf = async (request: Request): Promise<Record<string, unknown>> => {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new CrmInputError("Pedido inválido.");
  return body;
};
