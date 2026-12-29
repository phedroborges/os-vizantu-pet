"use client";
// Trazer leads de uma planilha e levar para uma. A conferência acontece aqui,
// linha a linha, antes de qualquer coisa ir para o banco.
import { podeVer } from "@/lib/permissions";
import { ArrowLeft, Check, CircleAlert, CircleCheck, ClipboardPaste, Download, FileSpreadsheet, FileUp, Info, Tag, TriangleAlert, UserRound, Waypoints } from "lucide-react";
import { CompletionMark } from "@/components/project-controls";
import { useMemo, useRef, useState } from "react";
import { useCrm } from "@/components/crm-context";
import { Shell } from "@/components/crm-dialogs";
import { ownerFilterOptions, pickDeals, tagOptions, type LeadFilter } from "@/components/crm-filters";
import { doorLabel, StageIcon } from "@/components/crm-icons";
import { ChannelChoice, channelOptions, Field, ManyChoice, OwnerChoice, Picks, StageChoice, stageOptions, stepWhen } from "@/components/crm-parts";
import { plural } from "@/components/finance-month";
import { SingleChoice, TaskDatePicker } from "@/components/task-options";
import { shortDate } from "@/lib/contract-summary";
import { doorOf, heat, inPeriod, nextStep, toCsv } from "@/lib/crm/figures";
import { channelInfo } from "@/lib/crm/origin";
import { showPhone } from "@/lib/crm/phone";
import { checkRows, FIELDS, matchColumns, parseTable, readXlsx, template, type Field as SheetField } from "@/lib/crm/sheet";
import { CRM_FUNNELS, type CrmDeal, type DealStatus } from "@/lib/crm/types";
import { isoDateInSaoPaulo } from "@/lib/dates";
import { addDays } from "@/lib/plan-schedule";

function save(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------- Importar ----------

const STEP = 25;
const MAX_ROWS = 2000;
type Done = { created: number; existed: number; problems: { line: number; text: string }[]; stopped?: string };
export function ImportDialog({ close }: { close: () => void }) {
  const { data, act, members, me, today, reload } = useCrm();
  const [table, setTable] = useState<{ name: string; head: string[]; rows: string[][] } | null>(null);
  const [columns, setColumns] = useState<(SheetField | null)[]>([]);
  const [stageId, setStageId] = useState(data.stages[0]?.id ?? "");
  const [ownerId, setOwnerId] = useState<string | null>(data.settings.defaultOwnerId ?? me);
  const [channel, setChannel] = useState("prospeccao");
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState<number | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [onlyBad, setOnlyBad] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function open(name: string, found: string[][]) {
    if (found.length < 2) return setProblem("Preciso da linha com os nomes das colunas e de pelo menos um lead embaixo.");
    if (found.length - 1 > MAX_ROWS) return setProblem(`São ${found.length - 1} linhas. Divida a planilha em partes de até ${MAX_ROWS}.`);
    const width = Math.max(...found.map((row) => row.length));
    const head = Array.from({ length: width }, (_, index) => found[0][index] ?? "");
    setTable({ name, head, rows: found.slice(1) });
    setColumns(matchColumns(head));
    setProblem("");
  }
  async function take(file: File | undefined) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) return setProblem("O arquivo passa de 8 MB.");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (/\.xls$/i.test(file.name) && bytes[0] !== 0x50) return setProblem("Este é o formato antigo do Excel. Abra e salve como .xlsx ou .csv.");
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) return open(file.name, await readXlsx(bytes));
      // O Excel em português ainda salva CSV no padrão antigo do Windows.
      let text: string;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
      open(file.name, parseTable(text));
    } catch (error) { setProblem(error instanceof Error ? error.message : "Não foi possível abrir este arquivo."); }
  }
  const checked = useMemo(() => (table ? checkRows(table.rows, columns, { stages: data.stages, tags: data.tags, members: members.filter((member) => member.active && podeVer(member.role, "crm")) }, today) : []), [table, columns, data.stages, data.tags, members, today]);
  const good = checked.filter((item) => item.row);
  const bad = checked.length - good.length;
  const warned = good.filter((item) => item.notes.length).length;
  const named = columns.includes("name") || columns.includes("business");
  const shown = (onlyBad ? checked.filter((item) => !item.row || item.notes.length) : checked).slice(0, 100);

  async function submit() {
    if (done) return void close();
    if (!table) return "Escolha a planilha primeiro.";
    if (!named) return "Diga qual coluna é o Nome.";
    if (!good.length) return "Nenhuma linha está pronta para entrar.";
    const total: Done = { created: 0, existed: 0, problems: [] };
    const rows = good.map((item) => ({ ...item.row!, stageId: item.row!.stageId ?? stageId, ownerId: item.row!.ownerId ?? ownerId, channel: item.row!.channel ?? channel }));
    setSent(0);
    for (let at = 0; at < rows.length; at += STEP) {
      const { error, ...part } = await act({ action: "importar", rows: rows.slice(at, at + STEP) });
      if (error) { total.stopped = `Parou na linha ${rows[at].line}: ${error} As de antes já entraram. Pode importar de novo: quem já existe não é repetido.`; break; }
      const step = part as unknown as Done;
      total.created += step.created;
      total.existed += step.existed;
      total.problems.push(...step.problems);
      setSent(Math.min(rows.length, at + STEP));
    }
    setSent(null);
    setDone(total);
    await reload().catch(() => undefined);
  }

  if (done) return (
    <Shell title="Importação terminada" action="Pronto" close={close} submit={submit}>
      <div className="crm-import-done">
        {done.stopped ? <p role="alert">{done.stopped}</p> : null}
        <ul className="crm-tally"><li data-tone="green"><b>{done.created}</b>{done.created === 1 ? "lead novo" : "leads novos"}</li><li data-tone="blue"><b>{done.existed}</b>já existiam e foram completados</li>{done.problems.length ? <li data-tone="red"><b>{done.problems.length}</b>não entraram</li> : null}</ul>
        {done.problems.length ? <ul className="crm-errors">{done.problems.map((item) => <li key={item.line}><b>Linha {item.line}</b>{item.text}</li>)}</ul> : null}
      </div>
    </Shell>
  );
  if (!table) return (
    <Shell title="Importar leads" intro="Traga de planilha, de outro CRM ou direto do Excel. Você confere tudo antes de entrar." action="Continuar" off close={close} submit={submit} size={900}>
      <div className="crm-dropbox" data-over={over} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(event) => { event.preventDefault(); setOver(false); void take(event.dataTransfer.files[0]); }}>
        <span className="crm-mark" data-look="green" style={{ width: 52, height: 52 }}><FileSpreadsheet size={26} /></span>
        {paste ? <textarea className="mg-writing" rows={5} autoFocus aria-label="Cole as linhas da planilha" placeholder="Copie as linhas no Excel ou no Google Planilhas, com o cabeçalho, e cole aqui" onChange={(event) => { if (event.target.value.includes("\n")) open("Colado da planilha", parseTable(event.target.value)); }} /> : <p><strong>Solte a planilha aqui</strong><small>.xlsx ou .csv, até {MAX_ROWS} leads</small></p>}
        <input ref={input} type="file" hidden accept=".csv,.tsv,.txt,.xlsx,.xls" onChange={(event) => { void take(event.target.files?.[0]); event.target.value = ""; }} />
        <div className="pl-actions"><button type="button" className="os-new" onClick={() => input.current?.click()}><FileUp size={16} /> Escolher arquivo</button><button type="button" className="pc-manage" onClick={() => setPaste(!paste)}><ClipboardPaste size={16} /> {paste ? "Prefiro o arquivo" : "Colar linhas"}</button></div>
        {problem ? <p role="alert">{problem}</p> : null}
      </div>
      <section className="crm-format">
        <header><div><h3>O formato da planilha</h3><p>Só o nome é obrigatório. A ordem das colunas não importa, e nomes parecidos são reconhecidos.</p></div><button type="button" className="pc-manage" onClick={() => save("modelo-leads-vizantu.csv", template())}><Download size={16} /> Baixar modelo</button></header>
        <div className="crm-scrollx"><table><thead><tr><th>Coluna</th><th>Como preencher</th><th>Exemplo</th></tr></thead><tbody>{FIELDS.map((field) => <tr key={field.id}><th scope="row">{field.label}{field.required ? <em>obrigatória</em> : null}</th><td>{field.hint}</td><td>{field.example || "–"}</td></tr>)}</tbody></table></div>
      </section>
    </Shell>
  );
  return (
    <Shell title="Conferir antes de importar" intro={table.name} close={close} submit={submit} size={900} busyLabel={sent === null ? "Importando…" : `Importando ${sent} de ${good.length}`} action={`Importar ${plural(good.length, "lead", "leads")}`} off={!good.length || !named} foot={<button type="button" className="pl-text" onClick={() => { setTable(null); setPaste(false); }}><ArrowLeft size={15} /> Trocar planilha</button>}>
      {sent !== null ? <div className="crm-progress" role="progressbar" aria-label="Importação" aria-valuemin={0} aria-valuemax={good.length} aria-valuenow={sent}><i style={{ width: `${(sent / Math.max(1, good.length)) * 100}%` }} /></div> : null}
      <ul className="crm-tally">
        <li data-tone="green"><CircleCheck size={17} /><b>{good.length}</b>{good.length === 1 ? "pronto" : "prontos"}</li>
        {warned ? <li data-tone="amber"><Info size={17} /><b>{warned}</b>com aviso</li> : null}
        {bad ? <li data-tone="red"><CircleAlert size={17} /><b>{bad}</b>{bad === 1 ? "não entra" : "não entram"}</li> : null}
        {bad || warned ? <li><button type="button" className="pl-text" aria-pressed={onlyBad} onClick={() => setOnlyBad(!onlyBad)}>{onlyBad ? "Mostrar todos" : "Ver só os avisos"}</button></li> : null}
      </ul>
      {!named ? <p role="alert">Diga qual coluna é o Nome.</p> : null}
      <div className="crm-scrollx crm-check-table">
        <table>
          <thead><tr><th>Linha</th>{table.head.map((title, index) => (
            <th key={index} data-off={!columns[index]}>
              <SingleChoice title="Esta coluna é" value={columns[index] ?? ""} buttonClass="crm-column" choose={(id) => setColumns(columns.map((field, at) => (at === index ? ((id || null) as SheetField | null) : id && field === id ? null : field)))} options={() => [{ id: "", label: "Não importar" }, ...FIELDS.map((field) => ({ id: field.id, label: field.label, hint: field.hint }))]}><span>{FIELDS.find((field) => field.id === columns[index])?.label ?? "Não importar"}</span></SingleChoice>
              <small>{title || `Coluna ${index + 1}`}</small>
            </th>
          ))}</tr></thead>
          <tbody>{shown.map((item) => {
            const cells = table.rows[item.line - 2];
            const text = [...item.problems, ...item.notes].join(" ");
            return <tr key={item.line} data-tone={item.row ? (item.notes.length ? "amber" : "green") : "red"}><td><span title={text || "Pronto"}>{item.row ? item.notes.length ? <Info size={15} /> : <Check size={15} /> : <TriangleAlert size={15} />}{item.line}</span>{text ? <small>{text}</small> : null}</td>{table.head.map((_, index) => <td key={index} data-off={!columns[index]}>{cells[index]}</td>)}</tr>;
          })}</tbody>
        </table>
      </div>
      {(onlyBad ? bad + warned : checked.length) > shown.length ? <p>Mostrando as primeiras {shown.length} linhas. Todas foram conferidas.</p> : null}
      <div className="ct-cells crm-defaults">
        <Field label="Quem não tem etapa entra em">{() => <StageChoice value={stageId} choose={setStageId} />}</Field>
        <Field label="Quem não tem responsável fica com">{() => <OwnerChoice value={ownerId} choose={setOwnerId} />}</Field>
        <Field label="Quem não tem origem veio de" wide>{() => <ChannelChoice value={channel} choose={setChannel} />}</Field>
      </div>
      <p>Quem já está no CRM é reconhecido pelo WhatsApp ou e-mail: só completa o que falta, sem repetir.</p>
    </Shell>
  );
}

// ---------- Exportar ----------

const STATUS: { id: DealStatus | "todos"; label: string }[] = [{ id: "todos", label: "Todos" }, { id: "aberto", label: "Em aberto" }, { id: "ganho", label: "Vendidos" }, { id: "perdido", label: "Perdidos" }];
const SPANS = [{ id: "tudo", label: "Qualquer data" }, { id: "30", label: "30 dias" }, { id: "90", label: "90 dias" }, { id: "ano", label: "Este ano" }, { id: "datas", label: "Escolher datas" }] as const;
const money = (cents: number) => (cents ? (cents / 100).toFixed(2).replace(".", ",") : "");
const dayOf = (iso: string | null) => (iso ? shortDate(isoDateInSaoPaulo(Date.parse(iso))) : "");
export const STATUS_NAME: Record<DealStatus, string> = { aberto: "Aberto", ganho: "Ganho", perdido: "Perdido" };
type Cell = (deal: CrmDeal) => string;

export function ExportDialog({ filter, chosen, close }: { filter: LeadFilter; chosen: CrmDeal[]; close: () => void }) {
  const { data, members, today, say } = useCrm();
  const [only, setOnly] = useState(chosen.length > 0);
  const [pick, setPick] = useState<LeadFilter>(filter);
  const [span, setSpan] = useState<(typeof SPANS)[number]["id"]>("tudo");
  const [from, setFrom] = useState(addDays(today, -30));
  const [to, setTo] = useState(today);
  const [groups, setGroups] = useState(["lead", "contato", "negocio", "origem"]);
  // As colunas têm o nome que a importação entende: o arquivo que sai daqui pode voltar.
  const columns: { id: string; label: string; hint: string; cells: [string, Cell][] }[] = [
    { id: "lead", label: "Lead", hint: "Nome, WhatsApp, negócio, etapa, situação e responsável", cells: [["Nome", (deal) => deal.contact.name], ["WhatsApp", (deal) => showPhone(deal.contact.phone)], ["Negócio", (deal) => deal.contact.business ?? ""], ["Etapa", (deal) => data.stages.find((stage) => stage.id === deal.stageId)?.name ?? ""], ["Situação", (deal) => STATUS_NAME[deal.status]], ["Responsável", (deal) => members.find((member) => member.id === deal.ownerId)?.name ?? ""], ["Etiquetas", (deal) => data.tags.filter((tag) => deal.tagIds.includes(tag.id)).map((tag) => tag.name).join(", ")], ["Data de entrada", (deal) => dayOf(deal.createdAt)]] },
    { id: "contato", label: "Contato e perfil", hint: "E-mail, Instagram, cidade, equipe, faturamento e problemas", cells: [["E-mail", (deal) => deal.contact.email ?? ""], ["Instagram", (deal) => (deal.contact.instagram ? "@" + deal.contact.instagram : "")], ["Cidade", (deal) => deal.contact.city ?? ""], ["UF", (deal) => deal.contact.uf ?? ""], ["Tipo de negócio", (deal) => deal.contact.businessTypes.join(", ")], ["Equipe", (deal) => deal.contact.team ?? ""], ["Faturamento", (deal) => deal.contact.revenue ?? ""], ["Problemas", (deal) => deal.contact.pains.join(", ")]] },
    { id: "negocio", label: "Valores", hint: "Serviço, valores, contrato, fechamento e motivo de perda", cells: [["Serviço", (deal) => deal.service ?? ""], ["Valor por mês", (deal) => money(deal.monthCents)], ["Valor único", (deal) => money(deal.onceCents)], ["Meses de contrato", (deal) => String(deal.months ?? "")], ["Deve fechar em", (deal) => (deal.expectedOn ? shortDate(deal.expectedOn) : "")], ["Fechado em", (deal) => dayOf(deal.closedAt)], ["Motivo da perda", (deal) => deal.lostReason ?? ""]] },
    { id: "origem", label: "Origem", hint: "Canal, campanha, conjunto, anúncio e porta de entrada", cells: [["Origem", (deal) => channelInfo(deal.channel).label], ["Foi anúncio", (deal) => (deal.paid ? "Sim" : "Não")], ["Porta de entrada", (deal) => doorLabel(doorOf(deal))], ["Campanha", (deal) => deal.origin.utm_campaign ?? ""], ["Conjunto ou palavra", (deal) => deal.origin.utm_term ?? ""], ["Anúncio ou lugar", (deal) => deal.origin.utm_content ?? ""]] },
    { id: "rotina", label: "Acompanhamento", hint: "Temperatura, próximo passo e última mensagem", cells: [["Temperatura", (deal) => (deal.status === "aberto" ? heat(deal).level : "")], ["Próximo passo", (deal) => { const step = nextStep(deal); return step ? `${step.title} (${stepWhen(step, today)})` : ""; }], ["Última mensagem em", (deal) => dayOf(deal.chat?.lastAt ?? null)]] },
  ];
  const period = span === "tudo" ? { from: null, to: null } : span === "ano" ? { from: `${today.slice(0, 4)}-01-01`, to: null } : span === "datas" ? { from, to } : { from: addDays(today, -Number(span)), to: null };
  const list = only ? chosen : pickDeals(data, pick, today).filter((deal) => span === "tudo" || inPeriod(deal.createdAt, period));
  const patch = (next: Partial<LeadFilter>) => setPick({ ...pick, ...next });
  async function submit() {
    if (!list.length) return "Nenhum lead com esse filtro.";
    const cells = columns.filter((group) => groups.includes(group.id)).flatMap((group) => group.cells);
    if (!cells.length) return "Escolha pelo menos um grupo de colunas.";
    save(`leads-vizantu-${today}.csv`, toCsv([cells.map(([label]) => label), ...list.map((deal) => cells.map(([, cell]) => cell(deal)))]));
    say(`${plural(list.length, "lead exportado", "leads exportados")}`);
    close();
  }
  return (
    <Shell title="Exportar leads" intro="Escolha quem sai e o que vai junto. Abre no Excel e no Google Planilhas." action={list.length ? `Baixar ${plural(list.length, "lead", "leads")}` : "Nenhum lead"} off={!list.length} close={close} submit={submit} size={720}>
      {chosen.length ? <Picks label="Quem exportar" value={only ? "sim" : "nao"} choose={(id) => setOnly(id === "sim")} options={[{ id: "sim", label: `Só os ${chosen.length} marcados` }, { id: "nao", label: "Escolher por filtro" }]} /> : null}
      {only ? null : (
        <>
          {pick.query || pick.attention ? <p className="crm-found">{pick.query ? <>Só quem aparece na busca por “{pick.query}”{pick.attention ? " e precisa de você" : ""}</> : "Só quem precisa de você"} <button type="button" className="pl-text" onClick={() => patch({ query: "", attention: false })}>Tirar</button></p> : null}
          <Field label="Funil">{() => <Picks label="Funil" value={pick.funnel} choose={(funnel) => patch({ funnel, stageIds: [] })} options={[{ id: "todos", label: "Todos" }, ...CRM_FUNNELS]} />}</Field>
          <Field label="Situação">{() => <Picks label="Situação" value={pick.status} choose={(status) => patch({ status })} options={STATUS} />}</Field>
          <div className="crm-tools">
            <ManyChoice title="Etapa" all="Etapa" icon={<StageIcon icon="etapa" />} value={pick.stageIds} change={(stageIds) => patch({ stageIds })} options={stageOptions(data.stages, pick.funnel === "todos" ? undefined : pick.funnel)} />
            <ManyChoice title="Origem" all="Origem" icon={<Waypoints size={15} />} value={pick.channels} change={(channels) => patch({ channels })} options={channelOptions([...new Set(data.deals.map((deal) => deal.channel))])} />
            <ManyChoice title="Etiquetas" all="Etiqueta" icon={<Tag size={15} />} value={pick.tagIds} change={(tagIds) => patch({ tagIds })} options={tagOptions(data.tags)} />
            <ManyChoice title="Responsável" all="Responsável" icon={<UserRound size={15} />} value={pick.owners} change={(owners) => patch({ owners })} options={ownerFilterOptions(members)} />
          </div>
          <Field label="Chegou em">{() => <><Picks label="Chegou em" value={span} choose={setSpan} options={SPANS} />{span === "datas" ? <div className="crm-quick"><TaskDatePicker title="De" value={from} onChange={(next) => next && setFrom(next)} className="crm-other">De {shortDate(from)}</TaskDatePicker><TaskDatePicker title="Até" value={to} onChange={(next) => next && setTo(next)} className="crm-other">Até {shortDate(to)}</TaskDatePicker></div> : null}</>}</Field>
        </>
      )}
      <fieldset className="crm-groups"><legend className="vz-label">O que vai na planilha</legend>{columns.map((group) => { const on = groups.includes(group.id); return <button type="button" key={group.id} aria-pressed={on} onClick={() => setGroups(on ? groups.filter((id) => id !== group.id) : [...groups, group.id])}><CompletionMark done={on} filled /><span><b>{group.label}</b><small>{group.hint}</small></span></button>; })}</fieldset>
    </Shell>
  );
}
