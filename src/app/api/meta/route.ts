import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { listAdAccounts } from "@/lib/meta/insights";
import { readMetaConnection, removeMetaConnection } from "@/lib/meta/connection";
import { MetaError, metaReady } from "@/lib/meta/oauth";
import { listProjectAdAccounts, setProjectAdAccount } from "@/lib/meta/store";
import type { MetaState } from "@/lib/meta/types";
import { listProjects } from "@/lib/storage";

// A conexão com a Meta e a conta de anúncios de cada projeto, numa tela só do dono.
const failure = (error: unknown, action: string) => (error instanceof MetaError ? NextResponse.json({ error: error.message }, { status: error.status }) : apiFailure(error, action));
const reply = (body: MetaState | { ok: true }) => NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });

export async function GET() {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const connection = await readMetaConnection();
    if (!connection) return reply({ ready: metaReady() });
    const base = { ready: metaReady(), name: connection.name, connectedAt: connection.connectedAt, expiresAt: connection.expiresAt };
    try {
      const [accounts, linked] = await Promise.all([listAdAccounts(), listProjectAdAccounts()]);
      return reply({ ...base, accounts, linked });
    } catch (error) {
      if (!(error instanceof MetaError)) throw error;
      return reply({ ...base, problem: error.message });
    }
  } catch (error) {
    return failure(error, "abrir a conexão com a Meta");
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const { links } = await request.json() as { links?: Record<string, string> };
    const [accounts, projects] = await Promise.all([listAdAccounts(), listProjects()]);
    const chosen = Object.entries(links ?? {}).map(([projectId, accountId]) => ({ projectId, accountId, account: accounts.find((item) => item.id === accountId) ?? null }));
    if (chosen.some((item) => !projects.some((project) => project.id === item.projectId) || (item.accountId && !item.account))) return NextResponse.json({ error: "A lista mudou. Atualize a página e escolha de novo." }, { status: 400 });
    for (const { projectId, account } of chosen) await setProjectAdAccount(projectId, account);
    return reply({ ok: true });
  } catch (error) {
    return failure(error, "salvar as contas dos projetos");
  }
}

export async function DELETE() {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    await removeMetaConnection();
    return reply({ ok: true });
  } catch (error) {
    return failure(error, "desligar a Meta");
  }
}
