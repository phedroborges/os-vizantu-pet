// Contratos e cadastro de projeto da prévia. Tudo é inventado e fica nesta aba
// do navegador; as regras são as mesmas do servidor.
import { demoOnboarding } from "@/components/project-onboard-panel";
import { changeContract, ContractRuleError } from "@/lib/contract-change";
import { clientFields, contractTitle, withClient } from "@/lib/contract-client";
import { buildContractBody, defaultStructure, initialFields, type ContractTemplateId } from "@/lib/contract-templates";
import { isoDateInSaoPaulo, todayIso } from "@/lib/dates";
import { contractEntries } from "@/lib/finance/calculations";
import { applyPatch, type OnboardingData, type OnboardingPatch } from "@/lib/onboarding/checklist";
import { signedChecks, signedMilestone, signedTimeline, startChecks, STARTED, startTimeline, type SigningResult } from "@/lib/project-setup";
import type { SendRequest } from "@/lib/send-request";
import type { TimelineInput, TimelineItem } from "@/lib/timeline/model";
import type { Contract, ContractStatus, Project, ProjectProfile } from "@/lib/types";
import { historySample } from "./client-sample";
import { readDemo, writeDemo } from "./demo-store";
import { sampleReport } from "./sample";

const CITIES = ["Goiânia", "Rio Verde", "Mineiros", "São Paulo", "Curitiba", "Brasília", "Uberlândia", "Salvador"];
const plain = (text: string) => text.normalize("NFD").replace(/[^a-zA-Z]/g, "").toLowerCase();
export const demoProjects = () =>
  readDemo<Project[]>("demo-projects", sampleReport().projects.map((project, i) => ({ ...project, clientCity: CITIES[i], clientInstagram: "@" + plain(project.name) })));

// Números de exemplo, dos que se usam em manual: passam na conferência e não são de ninguém.
const PEOPLE = ["Marina Prado", "Otávio Lins", "Célia Moura", "Renato Dias", "Lívia Torres", "Bruno Faria", "Sara Nunes", "Tomás Reis"];
const CARAMELO: Partial<ProjectProfile> = {
  quemEh: "Marina, que abriu a casa depois de anos atendendo em domicílio, e uma equipe de seis pessoas.",
  produtoServico: "Consulta, vacina, banho e tosa. O que mais procuram é o banho com avaliação da pele.",
  historiaDele: "O nome vem do Caramelo, o vira-lata que dormia na porta da primeira sala.",
  desejo: "Ser a clínica em que o tutor confia para tudo, do filhote ao idoso.",
  naoPodeFalar: "Não prometer cura. Não falar mal de outra clínica. Não mostrar procedimento cirúrgico.",
  pontosDePrecisao: "Repara no nome certo dos bichos e na cor da fachada, que mudou este ano.",
  comoExecutar: "Vídeo gravado na casa, com a equipe aparecendo. Arte só para data e aviso.",
  temasSugeridos: "Sinais de alerta na pele, primeira consulta do filhote, bastidor do banho.",
  formatosSugeridos: "Reels e carrossel. Stories para agenda do dia.",
  regiaoPublico: "Tutores de Goiânia que moram perto da clínica e já têm cão ou gato.",
  chamadaParaAcao: "Chamar no WhatsApp e escolher o horário.",
};
export function demoProfile(project: Project): Partial<ProjectProfile> | null {
  const i = Number(project.id.replace("pet-", ""));
  const sample = project.id.startsWith("pet-");
  return readDemo<Partial<ProjectProfile> | null>(
    "demo-profile-" + project.id,
    sample
      ? {
          projectId: project.id,
          updatedAt: sampleReport().nowIso,
          segmento: "Clínica veterinária",
          oQueFaz: `${project.name} oferece consultas, vacinação e acompanhamento preventivo para cães e gatos em ${project.clientCity}.`,
          responsavelNome: PEOPLE[i],
          estrategia: "Integrar campanhas de busca, anúncios no Instagram e conteúdo educativo.",
          ...(i === 0 ? CARAMELO : i % 3 === 1 ? { desejo: "Encher a agenda da semana, não só o sábado.", regiaoPublico: `Tutores de ${project.clientCity} e bairros próximos.`, chamadaParaAcao: "Agendar pelo WhatsApp." } : {}),
          perfilDoCliente: "Prefere acompanhar as entregas pelo WhatsApp às sextas-feiras.",
          cidade: project.clientCity,
          razaoSocial: `${project.name} Exemplo Ltda`,
          documento: i % 2 ? "11.222.333/0001-81" : "12.345.678/0001-95",
          representanteNome: PEOPLE[i],
          responsavelEmail: `contato@${plain(project.name)}.example`,
          // Um cadastro pela metade, para ver o contrato pedindo o que falta.
          ...(i === 3 ? {} : { endereco: `Rua das Acácias, ${120 + i * 37}, Centro, ${project.clientCity}`, representanteCpf: i % 2 ? "529.982.247-25" : "123.456.789-09" }),
        }
      : null,
  );
}

const day = (offset: number) => isoDateInSaoPaulo(Date.parse(todayIso() + "T12:00:00-03:00") + offset * 86_400_000);
function sampleContracts(projects: Project[]): Contract[] {
  const make = (at: number, templateId: ContractTemplateId, status: ContractStatus, start: number, fields: Record<string, string> = {}): Contract[] => {
    const project = projects.find((item) => item.id === "pet-" + at);
    if (!project) return [];
    const structure = defaultStructure(templateId);
    const signed = status === "assinado" || status === "encerrado";
    return [{
      id: `demo-contrato-${at}-${templateId}`,
      projectId: project.id,
      title: contractTitle(templateId, project.name),
      templateId,
      paymentMode: "pre",
      paymentStructure: structure,
      status,
      body: buildContractBody(templateId, "pre", structure),
      fields: { ...initialFields(templateId), marca: project.name, data_assinatura: day(start), vigencia_inicio: day(start), ...(templateId.startsWith("pet_") ? { meta_garantia: "20 agendamentos novos pelo WhatsApp" } : {}), ...(status === "rascunho" ? {} : clientFields(demoProfile(project))), ...(signed ? { assinado_em: day(start) } : {}), ...fields },
      createdAt: day(start) + "T12:00:00.000Z",
      updatedAt: day(start) + "T12:00:00.000Z",
    }];
  };
  return [
    ...make(3, "pet_performance", "rascunho", 0),
    ...make(0, "pet_organico", "rascunho", 0),
    ...make(2, "pet_organico", "enviado", -3),
    ...make(4, "pet_performance", "rascunho", -1, { meta_garantia: "" }),
    ...make(0, "pet_performance", "assinado", -52),
    ...make(1, "pet_performance_anual", "assinado", -347),
    ...make(6, "pet_performance_anual", "assinado", -120),
    ...make(7, "pet_organico", "assinado", -130),
    ...make(3, "pet_organico", "encerrado", -170, { encerrado_em: day(-26) }),
    ...make(2, "criacao_marca", "assinado", -40, { valor_mensal: "4200", parcelas: "3" }),
    ...make(5, "criacao_marca", "encerrado", -210, { valor_mensal: "4200", parcelas: "3" }),
  ];
}

const KEY = "demo-contracts";
const stored = () => readDemo<Contract[] | null>(KEY, null) ?? sampleContracts(demoProjects());
const store = (contracts: Contract[]) => writeDemo(KEY, contracts);
/** Os contratos como a tela lê: o rascunho acompanha o cadastro do cliente. */
export function demoContracts(): Contract[] {
  const projects = new Map(demoProjects().map((project) => [project.id, project]));
  return stored().map((contract) => {
    const project = projects.get(contract.projectId || "");
    return project ? withClient(contract, project, demoProfile(project)) : contract;
  });
}

const toItem = (projectId: string, input: TimelineInput, id: string = crypto.randomUUID()): TimelineItem => {
  const now = new Date().toISOString();
  return { ...(Object.fromEntries(Object.entries(input).map(([key, value]) => [key, value ?? undefined])) as TimelineInput), id, projectId, createdAt: now, updatedAt: now } as TimelineItem;
};
export function demoHistory(projectId: string): TimelineItem[] {
  const signed = stored().filter((contract) => contract.projectId === projectId && contract.status === "assinado" && contract.fields.assinado_em);
  return readDemo("demo-history-" + projectId, projectId.startsWith("pet-") ? [...historySample(projectId), ...signed.map((contract) => toItem(projectId, signedTimeline(contract, contract.fields.assinado_em, contract.fields.assinado_em), "marco-" + contract.id))] : []);
}
const saveHistory = (projectId: string, items: TimelineItem[]) => writeDemo("demo-history-" + projectId, items);
function check(projectId: string, patch: OnboardingPatch) {
  const key = "demo-check-" + projectId;
  writeDemo(key, applyPatch(readDemo<OnboardingData>(key, demoOnboarding(projectId)), patch, todayIso()));
}
export const demoTeam = (projectId: string) => readDemo<string[]>("demo-team-" + projectId, projectId.startsWith("pet-") ? ["m1", Number(projectId.slice(4)) > 4 ? "m5" : "m2", "m4"] : []);

/** Responde no lugar do servidor, com os mesmos formatos. Nada sai do navegador. */
export const contractRequest: SendRequest = async (url, init) => {
  const method = init?.method || "GET";
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  await new Promise((resolve) => window.setTimeout(resolve, 160));
  const ok = (value: unknown, status = 200) => Response.json(value, { status });
  const fail = (error: string, status = 400) => Response.json({ error }, { status });
  const now = new Date().toISOString();
  const [, , area, id, part] = url.split("/");

  if (area === "projects") {
    const projects = demoProjects();
    if (!id) {
      const project: Project = { ...body, id: "local-" + crypto.randomUUID(), createdAt: now, updatedAt: now };
      writeDemo("demo-projects", [project, ...projects]);
      return ok({ project }, 201);
    }
    const project = projects.find((item) => item.id === id);
    if (!project) return fail("Projeto não encontrado.", 404);
    const update = (patch: Partial<Project>) => {
      const next = { ...project, ...patch, updatedAt: now };
      writeDemo("demo-projects", projects.map((item) => (item.id === id ? next : item)));
      return ok({ project: next });
    };
    if (part === "profile") {
      const profile = { ...demoProfile(project), ...body, projectId: id, updatedAt: now };
      writeDemo("demo-profile-" + id, profile);
      return ok({ profile });
    }
    if (part === "team") {
      writeDemo("demo-team-" + id, body.memberIds);
      return ok({ ok: true });
    }
    if (part === "access") {
      const key = "demo-access-" + id;
      if (method === "GET") return ok(readDemo(key, { blocked: false, reason: "" }));
      writeDemo(key, { blocked: body.blocked, reason: body.reason || "" });
      return ok(readDemo(key, {}));
    }
    if (part === "start") {
      const history = demoHistory(id);
      const profile = demoProfile(project);
      if (!history.some((item) => item.title === STARTED)) saveHistory(id, [...history, ...startTimeline(profile, demoContracts().find((item) => item.projectId === id), todayIso()).map((input) => toItem(id, input))]);
      check(id, startChecks(profile, demoTeam(id)));
      return update({ setupStep: undefined });
    }
    return update(body);
  }

  if (area === "contracts") {
    if (!id) {
      const templateId = body.templateId as ContractTemplateId;
      const structure = defaultStructure(templateId);
      const contract: Contract = { id: "local-" + crypto.randomUUID(), projectId: body.projectId, title: body.title, templateId, paymentMode: "pre", paymentStructure: structure, status: "rascunho", body: buildContractBody(templateId, "pre", structure), fields: { ...initialFields(templateId), ...body.fields }, createdAt: now, updatedAt: now };
      store([contract, ...stored()]);
      return ok({ contract: demoContracts().find((item) => item.id === contract.id) }, 201);
    }
    const current = demoContracts().find((item) => item.id === id);
    if (!current) return fail("Contrato não encontrado.", 404);
    if (part) return fail("A IA não responde na prévia.", 503);
    if (method === "DELETE") {
      if (current.status === "assinado" || current.status === "encerrado") return fail("Contrato assinado não se exclui. Encerre ou desfaça a assinatura antes.");
      store(stored().filter((item) => item.id !== id));
      return ok({ ok: true });
    }
    try {
      const { patch, effect, day: signedDay } = changeContract(current, body, todayIso());
      const raw = stored().find((item) => item.id === id)!;
      const next = { ...raw, ...patch, updatedAt: now } as Contract;
      store(stored().map((item) => (item.id === id ? next : item)));
      const projectId = next.projectId!;
      let started: SigningResult | undefined;
      if (effect === "sign") {
        const history = demoHistory(projectId).filter((item) => item.id !== signedMilestone(demoHistory(projectId), next)?.id);
        saveHistory(projectId, [...history, toItem(projectId, signedTimeline(next, signedDay, todayIso()))]);
        check(projectId, signedChecks(next));
        started = { timeline: true, onboarding: true, entries: contractEntries(next).entries.length };
      }
      if (effect === "undo") saveHistory(projectId, demoHistory(projectId).filter((item) => item.id !== signedMilestone(demoHistory(projectId), current)?.id));
      return ok({ contract: demoContracts().find((item) => item.id === id), started });
    } catch (error) {
      if (error instanceof ContractRuleError) return fail(error.message);
      throw error;
    }
  }
  return fail("Não existe na prévia.", 404);
};
