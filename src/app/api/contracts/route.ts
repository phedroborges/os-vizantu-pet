import { NextRequest, NextResponse } from "next/server";
import { apiFailure } from "@/lib/api-error";
import { isResponse, requireUser } from "@/lib/authz";
import { rolesQueVeem } from "@/lib/permissions";
import type { UserRole } from "@/lib/types";
import { buildContractBody, contractTemplate, defaultStructure, initialFields, PAYMENT_STRUCTURES, type PaymentMode, type PaymentStructure } from "@/lib/contract-templates";
import { contractsWithClient, createContract, listContracts } from "@/lib/storage";

// Contrato tem valor, CNPJ e condição comercial. Fica com o dono, não com
// todo mundo que edita tarefa.
// O gestor acompanha o que foi contratado; alterar contrato continua sendo
// do dono.
const ROLES_LEITURA = rolesQueVeem("contratos");
const ROLES_ESCRITA: UserRole[] = ["dono"];

export async function GET() {
  const auth = await requireUser(ROLES_LEITURA);
  if (isResponse(auth)) return auth;
  return NextResponse.json({ contracts: await contractsWithClient(await listContracts()) });
}

export async function POST(request: NextRequest) {
  const auth = await requireUser(ROLES_ESCRITA);
  if (isResponse(auth)) return auth;
  const body = await request.json();

  if (!body?.title || typeof body.title !== "string" || !body.title.trim()) {
    return NextResponse.json({ error: "Informe o nome do contrato." }, { status: 400 });
  }
  const template = contractTemplate(body.templateId);
  if (!template) return NextResponse.json({ error: "Escolha um modelo de contrato." }, { status: 400 });
  const paymentMode: PaymentMode = body.paymentMode === "pos" ? "pos" : "pre";
  const paymentStructure: PaymentStructure = PAYMENT_STRUCTURES.some((s) => s.id === body.paymentStructure)
    ? body.paymentStructure
    : defaultStructure(template.id);

  try {
    // O texto do modelo é COPIADO agora. A partir daqui este contrato é um
    // documento próprio, e melhorar o modelo depois não mexe nele.
    const contract = await createContract({
      title: body.title,
      templateId: template.id,
      paymentMode,
      paymentStructure,
      body: buildContractBody(template.id, paymentMode, paymentStructure),
      fields: { ...initialFields(template.id), ...(typeof body.fields === "object" && body.fields ? body.fields : {}) },
      projectId: body.projectId || null,
      createdBy: auth.id,
    });
    return NextResponse.json({ contract: (await contractsWithClient([contract]))[0] }, { status: 201 });
  } catch (error) {
    return apiFailure(error, "criar o contrato");
  }
}
