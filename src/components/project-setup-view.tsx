"use client";

// O projeto novo, em quatro passos: dados, serviço, contrato e projeto. Ele
// passa a existir no primeiro, então dá para parar e continuar outro dia.

import { ArrowLeft, ArrowRight, Check, FileText, ListChecks, Milestone } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { AvatarPicker } from "@/components/avatar-picker";
import { ClientDataField } from "@/components/client-data-field";
import { ContractConditions } from "@/components/contract-conditions";
import { ContractDocument } from "@/components/contract-document";
import { ContractDownload } from "@/components/contract-download";
import { ContractClientData, PendingNotice, useContract } from "@/components/contract-editor";
import { newContract } from "@/components/contract-manager";
import { BusinessChoice, ServiceChoice } from "@/components/contract-services";
import { CompletionMark, InlineNotes } from "@/components/project-controls";
import { TeamDirectory } from "@/components/project-management";
import { Field, Input } from "@/components/vz";
import { clientFieldsFor, type ClientField } from "@/lib/client-fields";
import { contractPending } from "@/lib/contract-client";
import { contractTemplate, isPetTemplate, PET_BUSINESSES, type ContractTemplateId } from "@/lib/contract-templates";
import { setupSteps } from "@/lib/project-setup";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import type { Contract, Member, Project, ProjectProfile, SetupStep } from "@/lib/types";
import { useAutosave } from "@/lib/use-autosave";

type Identity = Pick<Project, "name" | "clientInstagram" | "clientCity" | "avatarUrl" | "avatarColor">;
type Patch = { project?: Partial<Identity>; profile?: Partial<ProjectProfile> };
type Goal = SetupStep | "pronto";

const TITLES: Record<SetupStep, { title: string; detail: string }> = {
  dados: { title: "Dados do cliente", detail: "Só o nome é obrigatório agora. O resto entra no contrato e pode ser preenchido depois." },
  servico: { title: "O que ele contratou", detail: "O valor, o prazo e as entregas já vêm do serviço. No próximo passo você ajusta." },
  contrato: { title: "Contrato", detail: "Já está montado com os dados do cliente. Confira o valor, o vencimento e o início." },
  projeto: { title: "Informações do projeto", detail: "O básico para a equipe começar sem precisar perguntar." },
};
const businessOf = (contract?: Contract) => PET_BUSINESSES.find((item) => item.meta && item.meta === contract?.fields.meta_garantia)?.value || (contract && !contract.fields.meta_garantia ? "hotel" : "servico");

function Forward({ go, busy, children }: { go?: () => void; busy: boolean; children: ReactNode }) {
  return <button type={go ? "button" : "submit"} className="os-new" onClick={go} disabled={busy}>{busy ? "Salvando…" : <>{children} <ArrowRight size={16} /></>}</button>;
}

/** O rodapé de todo passo: se já está salvo, voltar e seguir. */
function StepBar({ created, state, busy, back, children }: { created: boolean; state: string; busy: boolean; back?: () => void; children: ReactNode }) {
  return (
    <footer className="rl-savebar ct-bar">
      <p role="status">{!created ? "O projeto é criado quando você continuar" : state === "saving" ? "Salvando…" : state === "error" ? "Ainda não salvou" : <><Check size={15} /> Salvo. Dá para parar e continuar depois</>}</p>
      <div>
        {back ? <button type="button" className="pc-manage" disabled={busy} onClick={back}><ArrowLeft size={15} /> Voltar</button> : null}
        {children}
      </div>
    </footer>
  );
}

function ContractStep({ contract, request, change, changeClient, footer }: { contract: Contract; request: SendRequest; change: (contract: Contract) => void; changeClient: (patch: Partial<ProjectProfile>) => void; footer: (save: () => Promise<boolean>, state: string) => ReactNode }) {
  const { edit, editClient, flush, state, error } = useContract(contract, request, change, changeClient);
  const [problem, setProblem] = useState("");
  const pending = new Set(contractPending(contract));
  const missingClient = [...pending].some((key) => key.startsWith("contratante_"));
  const [showClient, setShowClient] = useState(missingClient);
  return (
    <>
      {error || problem ? <p role="alert" className="rl-alert"><span>{error || problem}</span>{error ? <button type="button" onClick={() => void flush()}>Tentar de novo</button> : null}</p> : null}
      <div className="ct-layout">
        <div className="ct-side">
          <PendingNotice contract={contract} />
          <section className="mg-paper ct-block">
            <h2>Condições</h2>
            <ContractConditions contract={contract} change={edit} />
          </section>
          {showClient ? (
            <section className="mg-paper ct-block">
              <h2>Dados do cliente</h2>
              <p>São os mesmos do primeiro passo. O que você mudar aqui muda lá também.</p>
              <ContractClientData contract={contract} edit={editClient} />
            </section>
          ) : <button type="button" className="pl-text" onClick={() => setShowClient(true)}>Corrigir dados do cliente</button>}
          <ContractDownload contract={contract} fail={setProblem} />
        </div>
        <ContractDocument contract={contract} />
      </div>
      {footer(flush, state)}
    </>
  );
}

export function ProjectSetupView({ initialProject, initialProfile, initialContract, initialTeam = [], members, canContract, canTeam, base = "", preview = false, request = sendRequest }: {
  initialProject?: Project;
  initialProfile?: Partial<ProjectProfile> | null;
  initialContract?: Contract;
  initialTeam?: string[];
  members: Member[];
  canContract: boolean;
  canTeam: boolean;
  base?: string;
  preview?: boolean;
  request?: SendRequest;
}) {
  const steps = setupSteps(canContract);
  const start = initialProject?.setupStep || "dados";
  const first = steps.some((item) => item.id === start) ? start : "projeto";
  const [step, setStep] = useState<Goal>(first === "contrato" && !initialContract ? "servico" : first);
  const [reached, setReached] = useState(steps.findIndex((item) => item.id === first));
  const [project, setProject] = useState(initialProject);
  const [identity, setIdentity] = useState<Identity>({ name: "", ...initialProject });
  const [profile, setProfile] = useState<Partial<ProjectProfile>>(initialProfile ?? {});
  const [contract, setContract] = useState(initialContract);
  const [template, setTemplate] = useState<ContractTemplateId>((initialContract?.templateId as ContractTemplateId) || "pet_performance");
  const [business, setBusiness] = useState<string>(businessOf(initialContract));
  const [team, setTeam] = useState(initialTeam);
  const [teamState, setTeamState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const top = useRef<HTMLElement>(null);
  const id = project?.id;

  const saver = useAutosave<Patch>(async (patch) => {
    if (!id) return "";
    try {
      const calls = [
        patch.project && request(`/api/projects/${id}`, { ...jsonBody("PATCH", patch.project), keepalive: true }),
        patch.profile && request(`/api/projects/${id}/profile`, { ...jsonBody("PATCH", patch.profile), keepalive: true }),
      ].filter((call) => !!call);
      for (const response of await Promise.all(calls)) if (!response.ok) return await responseError(response, "salvar o projeto");
      return "";
    } catch {
      return networkError("salvar o projeto");
    }
  });
  // O autosave junta por chave, e aqui são dois grupos: cada um leva o que já mudou.
  const dirty = useRef<Patch>({});
  function queue(patch: Patch) {
    if (!id) return;
    dirty.current = { project: { ...dirty.current.project, ...patch.project }, profile: { ...dirty.current.profile, ...patch.profile } };
    // Sem nome, o projeto não se salva: espera a pessoa terminar de digitar.
    const { name, ...rest } = dirty.current.project!;
    saver.push({ project: name === undefined || name.trim() ? dirty.current.project : rest, profile: dirty.current.profile });
  }
  const setMain = (patch: Partial<Identity>) => { setIdentity((current) => ({ ...current, ...patch })); queue({ project: patch }); };
  function setClient(patch: Partial<ProjectProfile>) {
    setProfile((current) => ({ ...current, ...patch }));
    queue({ profile: patch });
  }
  const clientField = (field: ClientField) => <ClientDataField key={field} field={field} value={(profile[field] as string) || ""} change={(value) => setClient({ [field]: value })} />;

  function show(next: Goal) {
    setStep(next);
    setReached((current) => Math.max(current, steps.findIndex((item) => item.id === next)));
    window.scrollTo({ top: 0 });
    window.requestAnimationFrame(() => top.current?.focus({ preventScroll: true }));
  }

  /** Executa uma etapa com o botão travado e o erro à vista. */
  async function run(action: () => Promise<string | void>) {
    setBusy(true);
    setError("");
    try {
      const problem = await action();
      if (problem) setError(problem);
    } catch {
      setError(networkError("salvar o projeto"));
    }
    setBusy(false);
  }
  const fail = (response: Response, what: string) => responseError(response, what);

  /** Cria o projeto na primeira vez. Depois disso, só confirma o que falta gravar. */
  async function saveProject(next: SetupStep): Promise<string> {
    if (!identity.name.trim()) return "Informe o nome do cliente.";
    if (id) {
      if (!(await saver.flush())) return "Ainda não deu para salvar. Confira a conexão e tente de novo.";
      const response = await request(`/api/projects/${id}`, jsonBody("PATCH", { setupStep: next }));
      return response.ok ? "" : fail(response, "salvar o projeto");
    }
    const response = await request("/api/projects", jsonBody("POST", { ...identity, name: identity.name.trim(), client: identity.name.trim(), status: "ativo", setupStep: next }));
    if (!response.ok) return fail(response, "criar o projeto");
    const created = (await response.json()).project as Project;
    setProject(created);
    const url = new URL(window.location.href);
    url.searchParams.set("projeto", created.id);
    window.history.replaceState(null, "", url);
    const saved = await request(`/api/projects/${created.id}/profile`, jsonBody("PATCH", profile));
    return saved.ok ? "" : fail(saved, "salvar os dados do cliente");
  }

  const goTo = (next: SetupStep) => run(async () => {
    const problem = await saveProject(next);
    if (problem) return problem;
    show(next);
  });

  /** Sai de um passo que grava por conta própria: só anda se a gravação deu certo. */
  const leave = async (save: () => Promise<boolean>, next: SetupStep) => {
    if (await save()) await goTo(next);
  };

  const makeContract = () => run(async () => {
    if (!project) return;
    const saved = await saveProject("contrato");
    if (saved) return saved;
    const fresh = newContract(project.id, identity.name.trim(), template, business);
    let next = contract;
    if (contract && contract.templateId === template) {
      // Mesmo serviço: o contrato fica como está, e só a meta acompanha o tipo de negócio.
      if (isPetTemplate(template) && business !== businessOf(contract)) {
        const response = await request(`/api/contracts/${contract.id}`, jsonBody("PATCH", { fields: { ...contract.fields, meta_garantia: fresh.fields.meta_garantia } }));
        if (!response.ok) return fail(response, "salvar o contrato");
        next = (await response.json()).contract;
      }
    } else {
      const response = await request("/api/contracts", jsonBody("POST", fresh));
      if (!response.ok) return fail(response, "montar o contrato");
      next = (await response.json()).contract;
      if (contract) await request(`/api/contracts/${contract.id}`, { method: "DELETE" });
    }
    setContract(next);
    show("contrato");
  });

  const saveTeam = async (memberIds: string[]) => {
    const previous = team;
    setTeam(memberIds);
    setTeamState("saving");
    try {
      const response = await request(`/api/projects/${id}/team`, jsonBody("PUT", { memberIds }));
      if (!response.ok) throw new Error();
      setTeamState("saved");
    } catch {
      setTeam(previous);
      setTeamState("error");
    }
  };

  const finish = () => run(async () => {
    const problem = await saveProject("projeto");
    if (problem) return problem;
    const response = await request(`/api/projects/${id}/start`, { method: "POST" });
    if (!response.ok) return fail(response, "abrir o ambiente do projeto");
    show("pronto");
  });

  const index = steps.findIndex((item) => item.id === step);
  const previous = steps[index - 1]?.id;
  const following = steps[index + 1]?.id;
  const projects = base + "/projetos";
  const home = `${projects}/${id}`;

  if (step === "pronto")
    return (
      <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page ct-page" ref={top} tabIndex={-1}>
        <section className="ct-ready">
          <div>
            <h1>{identity.name} está pronto para começar</h1>
            <p>O ambiente já existe. A equipe encontra tudo dentro do projeto.</p>
            <Link className="os-new" href={home}>Abrir o projeto <ArrowRight size={16} /></Link>
          </div>
        </section>
        <div className="ct-next">
          <Link href={home}><Milestone size={20} /><strong>Linha do tempo</strong><small>O começo do projeto{profile.desejo?.trim() ? " e o objetivo do cliente já estão registrados" : " já está registrado"}.</small></Link>
          <Link href={home + "?aba=onboard"}><ListChecks size={20} /><strong>Onboarding</strong><small>O que o cadastro já respondeu está marcado. Siga daqui.</small></Link>
          {contract ? <Link href={`${base}/contratos?contrato=${contract.id}`}><FileText size={20} /><strong>Contrato</strong><small>{contractPending(contract).length ? "Ainda falta preencher alguns dados." : "Pronto para mandar."} Quando ele voltar assinado, marque lá: as parcelas entram no Financeiro.</small></Link> : canContract ? <Link href={home + "?aba=documentos"}><FileText size={20} /><strong>Contrato</strong><small>Você deixou para depois. Dá para montar dentro do projeto, com os dados que já estão aqui.</small></Link> : null}
        </div>
      </main>
    );

  const bar = { busy, created: !!id, back: previous && (() => void goTo(previous)) };
  const problem = error || saver.error;

  return (
    <main className="admin-page dashboard os-dashboard pc-page pl-page rl-page ct-page" ref={top} tabIndex={-1}>
      <Link className="pc-back" prefetch={false} href={projects}><ArrowLeft size={16} /> Projetos</Link>
      <header className="ct-setup-head">
        <h1>{identity.name.trim() || "Novo projeto"}</h1>
        <ol className="ct-steps">
          {steps.map((item, i) => (
            <li key={item.id}>
              <button type="button" aria-current={item.id === step ? "step" : undefined} disabled={busy || i > reached || (item.id === "contrato" && !contract)} onClick={() => item.id !== step && goTo(item.id)}>
                <CompletionMark done={i < reached && item.id !== step && (item.id !== "contrato" || !!contract)} />
                {item.label}
              </button>
            </li>
          ))}
        </ol>
      </header>
      {problem ? <p role="alert" className="rl-alert"><span>{problem}</span></p> : null}
      <div className="ct-intro"><h2>{TITLES[step].title}</h2><p>{TITLES[step].detail}</p></div>

      {step === "dados" ? (
        <form onSubmit={(e) => { e.preventDefault(); void goTo(following!); }}>
          <section className="mg-paper ct-block">
            <div className="ct-identity">
              <AvatarPicker name={identity.name || "Novo projeto"} imageUrl={identity.avatarUrl} color={identity.avatarColor} preview={preview} onChange={setMain} />
              <div className="ct-cells">
                <Field label="Nome do cliente"><Input autoFocus value={identity.name} placeholder="Como a equipe chama" onChange={(e) => setMain({ name: e.target.value })} /></Field>
                <Field label="Instagram"><Input value={identity.clientInstagram || ""} placeholder="@perfil" autoCapitalize="none" onChange={(e) => setMain({ clientInstagram: e.target.value })} /></Field>
              </div>
            </div>
          </section>
          <section className="mg-paper ct-block">
            <h2>Para o contrato</h2>
            <p>Ficam no cadastro do cliente. Você preenche uma vez só.</p>
            <div className="ct-cells">{clientFieldsFor(profile.documento).map(clientField)}</div>
          </section>
          <StepBar {...bar} state={saver.state}><Forward busy={busy}>Continuar</Forward></StepBar>
        </form>
      ) : null}

      {step === "servico" ? (
        <>
          <section className="mg-paper ct-block">
            <ServiceChoice value={template} choose={setTemplate} disabled={busy} />
          </section>
          {isPetTemplate(template) ? (
            <section className="mg-paper ct-block">
              <h2>Tipo de negócio</h2>
              <p>Define a meta da garantia dos primeiros 30 dias.</p>
              <BusinessChoice value={business} choose={setBusiness} />
            </section>
          ) : null}
          {contract && contract.templateId !== template ? <p className="ct-pending"><FileText size={17} /><span>O contrato de {contractTemplate(contract.templateId)?.label} vai ser trocado por um novo, com os valores deste serviço.</span></p> : null}
          <StepBar {...bar} state={saver.state}>
            {contract ? null : <button type="button" className="pl-text" disabled={busy} onClick={() => goTo("projeto")}>Fazer o contrato depois</button>}
            <Forward busy={busy} go={() => void makeContract()}>{contract && contract.templateId === template ? "Continuar" : "Montar contrato"}</Forward>
          </StepBar>
        </>
      ) : null}

      {step === "contrato" && contract ? (
        <ContractStep key={contract.id} contract={contract} request={request} change={setContract} changeClient={(patch) => {
          // Já foi gravado pelo contrato. Anotar aqui evita mandar o valor antigo depois.
          dirty.current = { ...dirty.current, profile: { ...dirty.current.profile, ...patch } };
          setProfile((current) => ({ ...current, ...patch }));
        }} footer={(save, state) => <StepBar {...bar} state={state} back={() => void leave(save, "servico")}><Forward busy={busy} go={() => void leave(save, "projeto")}>Continuar</Forward></StepBar>} />
      ) : null}

      {step === "projeto" ? (
        <>
          <section className="mg-paper ct-block">
            <h2>O que o cliente busca</h2>
            <p>Escreva com as palavras dele. Vira o objetivo na linha do tempo.</p>
            <div className="mg-field"><InlineNotes className="mg-writing" aria-label="O que o cliente busca" placeholder="Ex.: encher a agenda de banho e tosa de terça a quinta" value={profile.desejo || ""} onChange={(e) => setClient({ desejo: e.target.value })} /></div>
          </section>
          <section className="mg-paper ct-block">
            <h2>Quem fala com a gente</h2>
            <div className="ct-cells">
              {clientField("responsavelNome")}
              {clientField("responsavelTelefone")}
              <Field label="Cidade"><Input value={identity.clientCity || ""} onChange={(e) => setMain({ clientCity: e.target.value })} /></Field>
              {clientField("segmento")}
            </div>
          </section>
          {canTeam ? <TeamDirectory members={members.filter((member) => member.active)} ids={team} save={saveTeam} state={teamState} /> : null}
          <StepBar {...bar} state={saver.state}><Forward busy={busy} go={() => void finish()}>Criar ambiente</Forward></StepBar>
        </>
      ) : null}
    </main>
  );
}
