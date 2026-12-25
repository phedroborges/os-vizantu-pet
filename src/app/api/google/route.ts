import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { readConnection, removeConnection } from "@/lib/drive/connection";
import type { GoogleState } from "@/lib/drive/files";
import { listDrives } from "@/lib/drive/google";
import { listProjectDrives, setProjectDrive } from "@/lib/drive/store";
import { GoogleError, googleReady } from "@/lib/google/oauth";
import { listProjects } from "@/lib/storage";

// A conexão com o Google e o drive de cada projeto, numa tela só do dono.
const failure = (error: unknown, action: string) => (error instanceof GoogleError ? NextResponse.json({ error: error.message }, { status: error.status }) : apiFailure(error, action));
const reply = (body: GoogleState | { ok: true }) => NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });

export async function GET() {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const connection = await readConnection();
    if (!connection) return reply({ ready: googleReady() });
    const base = { ready: googleReady(), email: connection.email, connectedAt: connection.connectedAt };
    try {
      const [drives, linked] = await Promise.all([listDrives(), listProjectDrives()]);
      return reply({ ...base, drives, linked });
    } catch (error) {
      if (!(error instanceof GoogleError)) throw error;
      return reply({ ...base, problem: error.message });
    }
  } catch (error) {
    return failure(error, "abrir a conexão com o Google");
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    const { links } = await request.json() as { links?: Record<string, string> };
    const [drives, projects] = await Promise.all([listDrives(), listProjects()]);
    const chosen = Object.entries(links ?? {}).map(([projectId, driveId]) => ({ projectId, driveId, drive: drives.find((item) => item.id === driveId) ?? null }));
    if (chosen.some((item) => !projects.some((project) => project.id === item.projectId) || (item.driveId && !item.drive))) return NextResponse.json({ error: "A lista mudou. Atualize a página e escolha de novo." }, { status: 400 });
    for (const { projectId, drive } of chosen) await setProjectDrive(projectId, drive);
    return reply({ ok: true });
  } catch (error) {
    return failure(error, "salvar os drives dos projetos");
  }
}

export async function DELETE() {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  try {
    await removeConnection();
    return reply({ ok: true });
  } catch (error) {
    return failure(error, "desligar o Google");
  }
}
