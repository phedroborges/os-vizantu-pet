"use client";
// Como o funil é montado: cada etapa é um cartão que se arrasta, com cor,
// símbolo, chance e prazo escolhidos em um clique.
import { ChevronDown, GripVertical, Hourglass, Plus, Target, ThumbsDown, Trash2, UserRound, X } from "lucide-react";
import { useState } from "react";
import { useCrm } from "@/components/crm-context";
import { Shell } from "@/components/crm-dialogs";
import { StageIcon } from "@/components/crm-icons";
import { ColorPick, Field, IconPick, MoneyInput, moneyText, OwnerChoice, Picks } from "@/components/crm-parts";
import { plural } from "@/components/finance-month";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { centsFrom, funnelStages } from "@/lib/crm/figures";
import { STAGE_ICONS, type LookColor, type StageIconId } from "@/lib/crm/looks";
import { CRM_FUNNELS, type CrmFunnel } from "@/lib/crm/types";

type Draft = { key: string; id?: string; name: string; chance: number; stale: number | null; color: LookColor; icon: StageIconId };
const CHANCES = [10, 25, 50, 70, 90];
const STALES: [number | null, string][] = [[1, "1 dia"], [2, "2 dias"], [3, "3 dias"], [5, "5 dias"], [7, "7 dias"], [15, "15 dias"], [null, "Nunca"]];
/** Etapas prontas que ainda não estão no funil. */
const READY: Record<CrmFunnel, Omit<Draft, "key" | "id">[]> = {
  aquisicao: [
    { name: "Reativação", chance: 20, stale: 5, color: "orange", icon: "espera" },
    { name: "Primeira ligação", chance: 20, stale: 2, color: "teal", icon: "ligacao" },
    { name: "Diagnóstico", chance: 50, stale: 5, color: "blue", icon: "diagnostico" },
    { name: "Negociação", chance: 80, stale: 3, color: "orange", icon: "negociacao" },
    { name: "Aguardando pagamento", chance: 95, stale: 2, color: "green", icon: "pagamento" },
    { name: "Falar depois", chance: 10, stale: 15, color: "gray", icon: "espera" },
  ],
  recorrencia: [
    { name: "Pós-venda", chance: 30, stale: 7, color: "green", icon: "foguete" },
    { name: "Relacionamento", chance: 45, stale: 15, color: "teal", icon: "conversa" },
    { name: "Oferta de novos produtos", chance: 65, stale: 7, color: "violet", icon: "proposta" },
    { name: "Possível recompra", chance: 85, stale: 5, color: "amber", icon: "negociacao" },
    { name: "Renovação", chance: 90, stale: 5, color: "blue", icon: "contrato" },
    { name: "Em risco", chance: 15, stale: 3, color: "red", icon: "espera" },
  ],
};
const REASONS = ["Achou caro", "Parou de responder", "Fechou com outra agência", "Não é o momento", "Não é do nosso perfil", "Vai fazer por conta própria", "Fechou a loja"];

export function FunnelDialog({ initialFunnel = "aquisicao", close }: { initialFunnel?: CrmFunnel; close: () => void }) {
  const { data, act, say } = useCrm();
  const toDrafts = (target: CrmFunnel): Draft[] => funnelStages(data.stages, target).map((stage) => ({ key: stage.id, id: stage.id, name: stage.name, chance: stage.chance, stale: stage.staleDays, color: stage.color, icon: stage.icon }));
  const [funnel, setFunnel] = useState<CrmFunnel>(initialFunnel);
  const [stages, setStages] = useState<Draft[]>(() => toDrafts(initialFunnel));
  const [reasons, setReasons] = useState(data.settings.lostReasons);
  const [reason, setReason] = useState("");
  const [goal, setGoal] = useState(moneyText(data.settings.goalCents));
  const [owner, setOwner] = useState(data.settings.defaultOwnerId);
  const [open, setOpen] = useState("");
  const [drag, setDrag] = useState("");
  const [grip, setGrip] = useState("");
  const switchTo = (next: CrmFunnel) => { setFunnel(next); setStages(toDrafts(next)); setOpen(""); };
  const patch = (key: string, next: Partial<Draft>) => setStages((current) => current.map((item) => (item.key === key ? { ...item, ...next } : item)));
  const move = (key: string, to: number) => setStages((current) => { const from = current.findIndex((item) => item.key === key); if (from < 0 || to < 0 || to >= current.length || from === to) return current; const next = [...current]; next.splice(to, 0, ...next.splice(from, 1)); return next; });
  const add = (stage: Omit<Draft, "key" | "id">) => { const key = crypto.randomUUID(); setStages((current) => { const at = current.findIndex((item) => item.chance > stage.chance); const next = [...current]; next.splice(at < 0 ? next.length : at, 0, { ...stage, key }); return next; }); if (!stage.name) setOpen(key); };
  const leads = (id?: string) => (id ? data.deals.filter((deal) => deal.stageId === id && deal.status === "aberto").length : 0);
  const currentStages = funnelStages(data.stages, funnel);
  const gone = currentStages.filter((stage) => !stages.some((item) => item.id === stage.id) && leads(stage.id));
  const ready = READY[funnel].filter((item) => !stages.some((stage) => stage.name.trim().toLowerCase() === item.name.toLowerCase()));
  const addReason = (text: string) => { const next = text.trim().slice(0, 60); if (next && !reasons.includes(next)) setReasons([...reasons, next]); setReason(""); };
  async function submit() {
    const goalCents = centsFrom(goal);
    if (goalCents === null) return "Confira a meta do mês.";
    if (stages.some((stage) => !stage.name.trim())) return "Toda etapa precisa de um nome.";
    const result = await act({ action: "funil", funnel, stages: stages.map((item) => ({ id: item.id, name: item.name.trim(), chance: item.chance, staleDays: item.stale, color: item.color, icon: item.icon })), lostReasons: reasons, goalCents, defaultOwnerId: owner });
    if (result.error) return result.error;
    say(`Funil de ${funnel === "recorrencia" ? "Recorrência" : "Aquisição"} atualizado`);
    close();
  }
  return (
    <Shell title="Seus funis" intro="Escolha o funil, arraste para mudar a ordem e clique na etapa para mudar cor, chance e prazo." action={`Salvar ${funnel === "recorrencia" ? "Recorrência" : "Aquisição"}`} close={close} submit={submit} size={900}>
      <div className="os-segment" role="group" aria-label="Escolher funil para editar">
        {CRM_FUNNELS.map((item) => <button type="button" key={item.id} aria-pressed={funnel === item.id} onClick={() => switchTo(item.id)}>{item.label}</button>)}
      </div>
      <div className="crm-preview" aria-hidden="true">{stages.map((stage) => <span key={stage.key} data-look={stage.color}><StageIcon icon={stage.icon} size={14} /><b>{stage.name || "Nova etapa"}</b></span>)}</div>
      <ol className="crm-stagelist">
        {stages.map((stage, index) => (
          <li key={stage.key} data-look={stage.color} data-open={open === stage.key} data-drag={drag === stage.key} draggable={grip === stage.key}
            onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", stage.key); setDrag(stage.key); }} onDragEnd={() => { setDrag(""); setGrip(""); }}
            onDragOver={(event) => { if (!drag) return; event.preventDefault(); if (drag !== stage.key) move(drag, index); }} onDrop={(event) => event.preventDefault()}>
            <div className="crm-stagerow">
              <button type="button" className="crm-grip" aria-label={`Posição ${index + 1} de ${stages.length}: ${stage.name}. Use as setas para mover`} title="Arraste para mudar a ordem" onPointerDown={() => setGrip(stage.key)} onPointerUp={() => setGrip("")} onKeyDown={(event) => { const way = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0; if (way) { event.preventDefault(); move(stage.key, index + way); } }}><GripVertical size={16} /></button>
              <LookButton stage={stage} change={(next) => patch(stage.key, next)} />
              <input className="crm-stagename" aria-label={`Nome da etapa ${index + 1}`} placeholder="Nome da etapa" maxLength={40} autoFocus={!stage.name && open === stage.key} value={stage.name} onChange={(event) => patch(stage.key, { name: event.target.value })} />
              <button type="button" className="crm-stageinfo" aria-expanded={open === stage.key} onClick={() => setOpen(open === stage.key ? "" : stage.key)}>
                {stage.id && leads(stage.id) ? <span className="crm-count">{plural(leads(stage.id), "lead", "leads")}</span> : null}
                <span><i style={{ "--part": `${stage.chance}%` } as React.CSSProperties} />{stage.chance}%</span><span><Hourglass size={13} />{stage.stale ? plural(stage.stale, "dia", "dias") : "Nunca"}</span><ChevronDown size={16} />
              </button>
            </div>
            {open === stage.key ? (
              <div className="crm-stagemore">
                <Field label="Chance de fechar quem está aqui" hint="Entra na conta da previsão de vendas.">{(id) => <div className="crm-quick"><Picks label="Chance" value={String(stage.chance)} choose={(next) => patch(stage.key, { chance: Number(next) })} options={CHANCES.map((item) => ({ id: String(item), label: `${item}%` }))} /><input id={id} type="range" min={0} max={100} step={5} value={stage.chance} onChange={(event) => patch(stage.key, { chance: Number(event.target.value) })} aria-valuetext={`${stage.chance}%`} /></div>}</Field>
                <Field label="Avisar que está parado depois de">{() => <Picks label="Parado depois de" value={String(stage.stale)} choose={(next) => patch(stage.key, { stale: next === "null" ? null : Number(next) })} options={[...STALES, ...(STALES.some(([days]) => days === stage.stale) ? [] : [[stage.stale, `${stage.stale} dias`] as [number, string]])].map(([days, label]) => ({ id: String(days), label }))} />}</Field>
                <button type="button" className="pl-text" data-danger disabled={stages.length <= 2} onClick={() => setStages((current) => current.filter((item) => item.key !== stage.key))}><Trash2 size={15} /> Tirar esta etapa</button>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      {stages.length < 12 ? <div className="crm-ready"><button type="button" className="pc-manage" onClick={() => add({ name: "", chance: 50, stale: 5, color: "teal", icon: "etapa" })}><Plus size={15} /> Nova etapa</button>{ready.length ? <small>ou uma pronta:</small> : null}{ready.map((item) => <button type="button" key={item.name} className="crm-pill" data-look={item.color} onClick={() => add(item)}><StageIcon icon={item.icon} size={13} /><span>{item.name}</span></button>)}</div> : null}
      {gone.length ? <p>{gone.map((stage) => stage.name).join(" e ")}: os leads que estão ali vão para a etapa que ficar no lugar.</p> : null}

      <div className="crm-rules">
        <section><h3><UserRound size={16} /> Quem cuida do lead novo</h3><OwnerChoice value={owner} choose={setOwner} /><small>Vale para quem chega pelo site e pelo anúncio.</small></section>
        <section><h3><Target size={16} /> Meta de vendas novas no mês</h3><MoneyInput id="crm-goal" value={goal} change={setGoal} /><small>Soma o valor mensal e o avulso do que fechar.</small></section>
        <section data-wide>
          <h3><ThumbsDown size={16} /> Motivos de não fechar</h3>
          <div className="crm-reasonlist">
            {reasons.map((item) => <span key={item}>{item}<button type="button" aria-label={`Tirar ${item}`} onClick={() => setReasons(reasons.filter((other) => other !== item))}><X size={13} /></button></span>)}
            <input aria-label="Novo motivo" placeholder="Escreva e tecle Enter" maxLength={60} value={reason} onChange={(event) => setReason(event.target.value)} onBlur={() => addReason(reason)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addReason(reason); } }} />
          </div>
          {REASONS.some((item) => !reasons.includes(item)) ? <div className="crm-ready"><small>Sugestões:</small>{REASONS.filter((item) => !reasons.includes(item)).slice(0, 4).map((item) => <button type="button" key={item} className="crm-pill" data-look="gray" onClick={() => addReason(item)}><Plus size={12} /><span>{item}</span></button>)}</div> : null}
        </section>
      </div>
    </Shell>
  );
}

function LookButton({ stage, change }: { stage: Draft; change: (next: Partial<Draft>) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="crm-mark crm-lookbutton" data-look={stage.color} aria-label={`Cor e símbolo de ${stage.name || "nova etapa"}`} title="Mudar cor e símbolo"><StageIcon icon={stage.icon} size={17} /></PopoverTrigger>
      <PopoverContent align="start" sideOffset={7} className="choice-popup crm-lookpop !p-0 !gap-0">
        <ColorPick value={stage.color} choose={(color) => change({ color })} />
        <IconPick value={stage.icon} options={STAGE_ICONS} color={stage.color} choose={(icon) => change({ icon })} draw={(icon) => <StageIcon icon={icon} size={17} />} />
      </PopoverContent>
    </Popover>
  );
}
