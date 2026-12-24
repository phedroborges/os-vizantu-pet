import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import type { UserRole } from "@/lib/types";
import { changeContract, ContractRuleError, type ContractPatch } from "@/lib/contract-change";
import { startSigned, undoSigned } from "@/lib/contract-signing";
import { contractsWithClient, deleteContract, getContract, updateContract } from "@/lib/storage";
import { todayInSaoPaulo } from "@/lib/onboarding/store";

// Alterar contrato é do dono; o gestor só acompanha (ver o GET em ../route.ts).
const ROLES_ESCRITA: UserRole[] = ["dono"];

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_ESCRITA);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  const body = (await request.json()) as ContractPatch;

  try {
    const stored = await getContract(id);
    if (!stored) return NextResponse.json({ error: "Contrato não encontrado." }, { status: 404 });
    // O que vale é o contrato como ele aparece na tela: o rascunho com a ficha.
    const [current] = await contractsWithClient([stored]);
    const { patch, effect, day } = changeContract(current, body, todayInSaoPaulo());
    const contract = await updateContract(id, patch);
    if (!contract) return NextResponse.json({ error: "Contrato não encontrado." }, { status: 404 });
    const started = effect === "sign" ? await startSigned(contract, day, auth.id) : undefined;
    const warning = effect === "undo" ? await undoSigned(current, auth.id) : undefined;
    return NextResponse.json({ contract: (await contractsWithClient([contract]))[0], started, warning });
  } catch (error) {
    if (error instanceof ContractRuleError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiFailure(error, "salvar o contrato");
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(ROLES_ESCRITA);
  if (isResponse(auth)) return auth;
  const { id } = await params;
  try {
    const stored = await getContract(id);
    if (stored && (stored.status === "assinado" || stored.status === "encerrado")) {
      return NextResponse.json({ error: "Contrato assinado não se exclui. Encerre ou desfaça a assinatura antes." }, { status: 400 });
    }
    const removed = await deleteContract(id);
    if (!removed) return NextResponse.json({ error: "Contrato não encontrado." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiFailure(error, "excluir o contrato");
  }
}
