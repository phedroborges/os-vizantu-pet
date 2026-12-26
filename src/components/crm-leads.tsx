"use client";
// Todos os leads e clientes em uma lista, com ações para vários de uma vez.
import { ArrowDown, ArrowUp, ContactRound, Download, FileUp, Flag, Tag, ThumbsDown, Trash2, UserRound, X } from "lucide-react";
import { CompletionMark } from "@/components/project-controls";
import { useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { useCrm } from "@/components/crm-context";
import { EMPTY_FILTER, FilterBar, Found, pickDeals, type LeadFilter } from "@/components/crm-filters";
import { ChannelTag, StageIcon, StagePill, WhatsappGlyph } from "@/components/crm-icons";
import { ago, dealWorth, DealOwner, HeatDot, LeadPhoto, ManyChoice, OwnerChoice, Owner, place, StageChoice, stageOptions, StepLine, TagChips, TagMenu } from "@/components/crm-parts";
import { ExportDialog, ImportDialog } from "@/components/crm-sheets";
import { plural } from "@/components/finance-month";
import { SingleChoice } from "@/components/task-options";
import { attention, contactTitle, funnelLabel, heat, invitesAhead, nextStep } from "@/lib/crm/figures";
import { showPhone } from "@/lib/crm/phone";
import type { CrmDeal, CrmFunnel, DealStatus } from "@/lib/crm/types";

const STATUS: { id: DealStatus | "todos"; label: string }[] = [{ id: "aberto", label: "Em aberto" }, { id: "ganho", label: "Vendas" }, { id: "perdido", label: "Perdidos" }, { id: "todos", label: "Todos" }];
const FUNNEL_OPTS: { id: CrmFunnel | "todos"; label: string }[] = [{ id: "todos", label: "Todos os funis" }, { id: "aquisicao", label: "Aquisição" }, { id: "recorrencia", label: "Recorrência" }];
type Sort = "nome" | "etapa" | "valor" | "passo" | "chegou";
const PAGE = 60;
const HEAT = { quente: 0, morno: 1, frio: 2 };

export function CrmLeads({ filter, setFilter, current }: { filter: LeadFilter; setFilter: (filter: LeadFilter) => void; current: string }) {
  const { data, today, act, peek, talkTo, say, register, full } = useCrm();
  const [sort, setSort] = useState<{ by: Sort; down: boolean }>({ by: "chegou", down: true });
  const [chosen, setChosen] = useState<string[]>([]);
  const [limit, setLimit] = useState(PAGE);
  const [sheet, setSheet] = useState<"" | "importar" | "exportar">("");
  const [busy, setBusy] = useState(false);
  const { confirm, ConfirmDialog } = useConfirm();
  const stageOf = new Map(data.stages.map((stage) => [stage.id, stage]));
  const key = (deal: CrmDeal): string | number => sort.by === "nome" ? contactTitle(deal.contact).toLowerCase() : sort.by === "etapa" ? (deal.status === "aberto" ? 0 : 100) + (stageOf.get(deal.stageId)?.position ?? 0) : sort.by === "valor" ? deal.monthCents * (deal.months ?? 1) + deal.onceCents : sort.by === "passo" ? nextStep(deal)?.dueOn ?? `9${HEAT[heat(deal).level]}` : deal.createdAt;
  const list = pickDeals(data, filter, today).sort((a, b) => { const [x, y] = [key(a), key(b)]; return (typeof x === "number" ? x - (y as number) : x.localeCompare(y as string, "pt-BR")) * (sort.down ? -1 : 1); });
  const shown = list.slice(0, limit);
  // Só vale o que está à vista: filtrar não deixa ninguém marcado escondido.
  const marked = list.filter((deal) => chosen.includes(deal.id));
  const all = shown.length > 0 && shown.every((deal) => chosen.includes(deal.id));
  const mark = (id: string) => setChosen(chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id]);
  const invites = (deals: CrmDeal[]) => deals.reduce((sum, deal) => sum + invitesAhead(deal, today).length, 0);
  const cancels = (count: number) => (count === 1 ? "A reunião marcada é cancelada e os convidados recebem o aviso." : `As ${count} reuniões marcadas são canceladas e os convidados recebem o aviso.`);
  async function lose(reason: string) {
    // Venda feita não vira perda: só os que estão em aberto mudam.
    const open = marked.filter((deal) => deal.status === "aberto"), count = invites(open);
    if (count && !(await confirm({ title: `Marcar ${plural(open.length, "lead", "leads")} como não fechou?`, message: cancels(count), confirmLabel: "Não fechou", danger: true }))) return;
    await bulk({ action: "perder", reason }, "Marcados como perdidos");
  }
  async function bulk(each: Record<string, unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    const ids = marked.map((deal) => deal.id);
    let skipped = 0;
    let problem = "", warning = "";
    for (let at = 0; at < ids.length && !problem; at += 50) { const result = await act({ action: "lote", dealIds: ids.slice(at, at + 50), each }); if (result.error) problem = result.error; else { skipped += Number(result.skipped) || 0; if (result.warning) warning = String(result.warning); } }
    setBusy(false);
    if (!problem) setChosen([]);
    say(problem || `${done}${skipped ? `. ${plural(skipped, "ficou como estava", "ficaram como estavam")}` : ""}${warning ? `. ${warning}` : ""}`);
  }
  const head = (by: Sort, label: string) => <th aria-sort={sort.by === by ? (sort.down ? "descending" : "ascending") : undefined}><button type="button" onClick={() => setSort({ by, down: sort.by === by ? !sort.down : by === "chegou" || by === "valor" })}>{label}{sort.by === by ? sort.down ? <ArrowDown size={13} /> : <ArrowUp size={13} /> : null}</button></th>;
  const reasons = data.settings.lostReasons;

  return (
    <section className="pl-surface crm-work crm-leads">
      <div className="crm-leadsbar">
        <div className="crm-leadsgroup">
          <div className="os-segment" role="group" aria-label="Situação">{STATUS.map((item) => <button type="button" key={item.id} aria-pressed={filter.status === item.id} onClick={() => { setFilter({ ...filter, status: item.id, attention: false }); setLimit(PAGE); }}>{item.label} <small>{item.id === "todos" ? data.deals.filter((deal) => filter.funnel === "todos" || deal.funnel === filter.funnel).length : data.deals.filter((deal) => deal.status === item.id && (filter.funnel === "todos" || deal.funnel === filter.funnel)).length}</small></button>)}</div>
          <div className="os-segment" role="group" aria-label="Funil">{FUNNEL_OPTS.map((item) => <button type="button" key={item.id} aria-pressed={filter.funnel === item.id} onClick={() => { setFilter({ ...filter, funnel: item.id, stageIds: [] }); setLimit(PAGE); }}>{item.label}</button>)}</div>
        </div>
        <div>{full ? <button type="button" className="pc-manage" onClick={() => setSheet("importar")}><FileUp size={16} /> Importar</button> : null}<button type="button" className="pc-manage" disabled={!data.deals.length} onClick={() => setSheet("exportar")}><Download size={16} /> Exportar</button></div>
      </div>
      <FilterBar filter={filter} setFilter={setFilter} before={<ManyChoice title="Etapa" all="Etapa" icon={<Flag size={15} />} value={filter.stageIds} change={(stageIds) => setFilter({ ...filter, stageIds })} options={stageOptions(data.stages, filter.funnel === "todos" ? undefined : filter.funnel)} />} />
      <Found filter={filter} count={list.length} clear={() => setFilter({ ...EMPTY_FILTER, status: filter.status })} />

      {list.length ? (
        <div className="crm-leadtable" role="region" aria-label="Lista de leads" tabIndex={0}>
          <table>
            <thead><tr>
              <th><button type="button" className="crm-tick" role="checkbox" aria-checked={all} aria-label="Marcar todos" onClick={() => setChosen(all ? [] : [...new Set([...chosen, ...shown.map((deal) => deal.id)])])}><CompletionMark done={all} filled /></button></th>
              {head("nome", "Lead")}<th>Responsável</th>{head("etapa", "Etapa")}<th>Etiquetas</th>{head("chegou", "Chegou")}{head("valor", "Valor")}{head("passo", "Próximo passo")}<th><span className="sr-only">Conversa</span></th>
            </tr></thead>
            <tbody>
              {shown.map((deal) => {
                const on = chosen.includes(deal.id);
                const why = attention(deal, stageOf.get(deal.stageId), today);
                const stage = stageOf.get(deal.stageId);
                return (
                  <tr key={deal.id} data-on={on} data-current={current === deal.id} data-new={why === "novo"} onClick={(event) => { if (!(event.target as HTMLElement).closest("button, a, input")) peek(deal.id); }}>
                    <td><button type="button" className="crm-tick" role="checkbox" aria-checked={on} aria-label={`Marcar ${contactTitle(deal.contact)}`} onClick={() => mark(deal.id)}><CompletionMark done={on} filled /></button></td>
                    <th scope="row"><button type="button" className="crm-who" onClick={() => peek(deal.id)}><LeadPhoto deal={deal} size={36} /><span><strong>{contactTitle(deal.contact)}{deal.status === "aberto" ? <HeatDot deal={deal} /> : null}</strong><small>{[deal.contact.business ? deal.contact.name : showPhone(deal.contact.phone), place(deal)].filter(Boolean).join(" · ")}</small></span></button></th>
                    <td data-label="Responsável"><DealOwner deal={deal} buttonClass="crm-ownerbutton"><Owner id={deal.ownerId} size={28} /></DealOwner></td>
                    <td data-label="Etapa">{deal.status === "aberto" && stage ? <StageChoice funnel={deal.funnel} value={deal.stageId} buttonClass="crm-pillchoice" choose={async (stageId) => { const { error } = await act({ action: "mover", dealId: deal.id, stageId }); say(error ?? `${contactTitle(deal.contact)} mudou de etapa`); }}><StagePill stage={stage} /></StageChoice> : <span className="crm-pill" data-look={deal.status === "ganho" ? "green" : "red"}><span>{deal.status === "ganho" ? "Vendido" : deal.lostReason || (deal.funnel === "recorrencia" ? "Saiu" : "Perdido")}</span></span>}{filter.funnel === "todos" ? <small style={{ display: "block", marginTop: 2, opacity: 0.7 }}>{funnelLabel(deal.funnel)}</small> : null}</td>
                    <td data-label="Etiquetas"><span className="crm-tags"><TagChips ids={deal.tagIds} tags={data.tags} max={2} /></span></td>
                    <td data-label="Chegou"><ChannelTag id={deal.channel} /><small>{ago(deal.createdAt)}</small></td>
                    <td data-label="Valor" data-empty={!dealWorth(deal) && !deal.service}><b>{dealWorth(deal) || "–"}</b>{deal.service ? <small>{deal.service}</small> : null}</td>
                    <td data-label="Próximo passo">{deal.status === "aberto" ? <StepLine deal={deal} why={why} today={today} /> : <small>{ago(deal.closedAt ?? deal.touchedAt)}</small>}</td>
                    <td><span className="crm-rowacts">{deal.contact.phone ? <button type="button" className="crm-icon" data-unread={Boolean(deal.chat?.unread)} aria-label={`Conversar com ${deal.contact.name}`} title="Conversar" onClick={() => talkTo(deal)}><WhatsappGlyph size={16} />{deal.chat?.unread ? <b>{deal.chat.unread}</b> : null}</button> : null}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {list.length > limit ? <button type="button" className="pl-text crm-morerows" onClick={() => setLimit(limit + PAGE)}>Mostrar mais {Math.min(PAGE, list.length - limit)}</button> : null}
        </div>
      ) : data.deals.length ? <div className="rl-empty"><ContactRound size={28} /><h2>{filter.status === "ganho" ? "Nenhum cliente aqui ainda" : "Nenhum lead aqui"}</h2><p>Mude a situação ou limpe o filtro.</p></div>
        : <div className="rl-empty"><ContactRound size={30} /><h2>{full ? "Comece pela lista que você já tem" : "Nenhum lead com você ainda"}</h2><p>{full ? "Importe uma planilha ou cadastre o primeiro lead. Quem preencher o formulário do site entra sozinho." : "Aqui aparecem os leads em que você é responsável."}</p><div className="pl-actions">{full ? <button type="button" className="os-new" onClick={() => setSheet("importar")}><FileUp size={16} /> Importar planilha</button> : null}<button type="button" className="pc-manage" onClick={() => register()}>Cadastrar lead</button></div></div>}

      {marked.length ? (
        <div className="crm-bulk" role="toolbar" aria-label="Ações para os marcados">
          <strong>{plural(marked.length, "marcado", "marcados")}</strong>
          <StageChoice funnel={marked.every((deal) => deal.funnel === marked[0].funnel) ? marked[0].funnel : undefined} value="" buttonClass="crm-bulkitem" choose={(stageId) => void bulk({ action: "mover", stageId }, "Etapa mudada")}><StageIcon icon="etapa" size={16} /><span>Etapa</span></StageChoice>
          {full ? <OwnerChoice value={null} buttonClass="crm-bulkitem" choose={(ownerId) => void bulk({ action: "responsavel", ownerId }, "Responsável definido")}><UserRound size={16} /><span>Responsável</span></OwnerChoice> : null}
          <TagMenu className="crm-bulkitem" selected={data.tags.filter((tag) => marked.every((deal) => deal.tagIds.includes(tag.id))).map((tag) => tag.id)} toggle={async (tagId, on) => { const { error } = await act({ action: "lote", dealIds: marked.slice(0, 200).map((deal) => deal.id), each: { action: "etiquetar", tagId, on } }); if (error) say(error); }}><Tag size={16} /><span>Etiqueta</span></TagMenu>
          <button type="button" className="crm-bulkitem" onClick={() => setSheet("exportar")}><Download size={16} /><span>Exportar</span></button>
          {marked.some((deal) => deal.status === "aberto") && reasons.length ? <SingleChoice title="Por que não fecharam" value="" buttonClass="crm-bulkitem" options={() => reasons.map((item) => ({ id: item, label: item }))} choose={(reason) => void lose(reason)}><ThumbsDown size={16} /><span>Não fechou</span></SingleChoice> : null}
          {full ? <button type="button" className="crm-bulkitem" data-danger disabled={busy} onClick={async () => { if (await confirm({ title: `Apagar ${plural(marked.length, "lead", "leads")}?`, message: `${invites(marked) ? `${cancels(invites(marked))} ` : ""}Somem as fichas, as anotações e os próximos passos. As conversas do WhatsApp e os registros de autorização continuam guardados.`, confirmLabel: "Apagar", danger: true })) await bulk({ action: "apagar" }, "Leads apagados"); }}><Trash2 size={16} /><span>Apagar</span></button> : null}
          <button type="button" className="crm-icon" aria-label="Desmarcar todos" onClick={() => setChosen([])}><X size={17} /></button>
        </div>
      ) : null}
      {sheet === "importar" ? <ImportDialog close={() => setSheet("")} /> : null}
      {sheet === "exportar" ? <ExportDialog filter={filter} chosen={marked} close={() => setSheet("")} /> : null}
      {ConfirmDialog}
    </section>
  );
}
