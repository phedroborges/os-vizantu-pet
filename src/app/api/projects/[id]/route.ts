import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, podeAbrirProjeto, requireUser, semAcesso } from "@/lib/authz";
import { ROLES_QUE_PLANEJAM } from "@/lib/permissions";
import { isSetupStep } from "@/lib/project-setup";
import { deleteProject, updateProject } from "@/lib/storage";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_QUE_PLANEJAM);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id)) return semAcesso();
  const body = await request.json();
  const project = await updateProject(id, {
    name: body.name,
    client: body.client,
    clientRole: body.clientRole,
    clientCity: body.clientCity,
    clientInstagram: body.clientInstagram,
    avatarUrl: body.avatarUrl,
    avatarColor: body.avatarColor,
    status: body.status,
    setupStep: isSetupStep(body.setupStep) ? body.setupStep : undefined,
  });
  if (!project) return NextResponse.json({ error: "Projeto não encontrado." }, { status: 404 });
  return NextResponse.json({ project });
}

// Apagar leva junto o histórico inteiro do cliente e não tem volta: só o dono.
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(["dono"]);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  if (!podeAbrirProjeto(auth, id)) return semAcesso();
  let removed: boolean;
  try {
    removed = await deleteProject(id);
  } catch (error) {
    if (/finance_entries/.test(error instanceof Error ? error.message : ""))
      return NextResponse.json({ error: "Este projeto tem lançamentos no Financeiro e não pode ser excluído. Edite o projeto e mude a situação para Concluído." }, { status: 409 });
    return apiFailure(error, "excluir o projeto");
  }
  if (!removed) return NextResponse.json({ error: "Projeto não encontrado." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
