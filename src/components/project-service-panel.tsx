"use client";

// Atendimento do cliente: o que as conversas do WhatsApp dizem sobre a loja.
// As contas ficam em src/lib/service/analysis.ts; aqui é só leitura.

import { Clock, MessagesSquare, Trophy, UserRoundCheck, UserRoundX } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DashboardControls } from "@/components/os-controls";
import { FlowMap, Legend, type FlowEnd } from "@/components/flow-map";
import { ServiceChart } from "@/components/service-chart";
import { Info } from "@/components/info";
import { Card, EmptyState } from "@/components/vz";
import { formatDateTime } from "@/lib/dates";
import { responseError } from "@/lib/request-error";
import { formatWait, type OpeningHours } from "@/lib/service/analysis";
import { describeHours } from "@/lib/service/hours";
import type { ServiceState } from "@/lib/service/tintim";

const ServiceHours = dynamic(() => import("@/components/service-hours"));
const ENDS: FlowEnd[] = [
  { id: "ganho", label: "Compraram", Icon: Trophy, look: "green" },
  { id: "aberto", label: "Em conversa", Icon: MessagesSquare, look: "gray" },
  { id: "perdido", label: "Sem resposta", Icon: UserRoundX, look: "red" },
];
const FEW = 10;
const number = (value: number) => value.toLocaleString("pt-BR");
const plural = (value: number, one: string, many: string) => `${number(value)} ${value === 1 ? one : many}`;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0) + "%";

export function ProjectServicePanel({ projectId, report, period, updatedAt, problem, previewHours }: ServiceState & { projectId: string; /** Na prévia, o horário fica só no navegador. */ previewHours?: (hours: OpeningHours) => void }) {
  const router = useRouter();
  const [adjusting, setAdjusting] = useState(false);
  const [focus, setFocus] = useState("");
  if (!report)
    return (
      <Card>
        <EmptyState
          icon={<MessagesSquare />}
          title={problem ? "O atendimento não pôde ser lido" : "Lendo as conversas do Tintim"}
          description={problem ?? "A primeira leitura leva alguns minutos. Depois ela se atualiza sozinha a cada meia hora."}
        />
      </Card>
    );
  const { summary, flows, clients, sale } = report;
  const slowest = Math.max(...summary.speed.map((step) => step.typical ?? 0), 0.01);
  const named = summary.sellers.filter((seller) => seller.name);
  const unnamed = summary.sellers.find((seller) => !seller.name);
  async function saveHours(hours: OpeningHours) {
    if (previewHours) return void previewHours(hours);
    try {
      const response = await fetch(`/api/projects/${projectId}/service`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hours }) });
      if (!response.ok) return await responseError(response, "salvar o horário de atendimento");
      router.refresh();
    } catch {
      return "Não foi possível salvar o horário. Confira a conexão e tente novamente.";
    }
  }
  const known = clients.active + clients.quiet;
  const read = `${report.period} · ${plural(report.conversations, "conversa incluída", "conversas incluídas")}`;
  const metrics = [
    { label: "1ª resposta", value: formatWait(summary.firstReply), detail: `Mais lenta: ${formatWait(summary.speed[0].slowest)}`, how: { text: "Espera do cliente até a primeira resposta, só com a loja aberta. É o valor do meio: metade esperou menos e metade esperou mais." } },
    { label: "Mensagens", value: number(summary.messages), detail: `${number(summary.clientMessages)} do cliente, ${number(summary.messages - summary.clientMessages)} da equipe`, how: { text: "Todas as mensagens dos atendimentos do período. A resposta automática fica fora.", sum: `${number(summary.clientMessages)} + ${number(summary.messages - summary.clientMessages)} = ${number(summary.messages)}` } },
    { label: "Atendimentos", value: number(summary.attendances), detail: `${summary.introduced} com o vendedor se apresentando`, how: { text: "Cada vez que o cliente chama conta um atendimento. Se ele volta outro dia, conta de novo.", sum: `${number(summary.introduced)} ÷ ${number(summary.attendances)} = ${percent(summary.introduced, summary.attendances)} com nome` } },
    { label: sale === "conversa" ? "Vendas na conversa" : "Compras marcadas", value: number(summary.sold), detail: `${percent(summary.sold, summary.attendances)} dos atendimentos`, how: { text: sale === "conversa" ? "Atendimentos em que a loja separou ou mandou o pedido, agradeceu a preferência ou enviou a forma de pagamento sem o cliente desistir." : "Contatos marcados como compra no Tintim. Venda que ninguém marcou não aparece.", sum: `${number(summary.sold)} ÷ ${number(summary.attendances)} = ${percent(summary.sold, summary.attendances)}` } },
  ];
  const pending = [
    summary.unanswered && `${plural(summary.unanswered, "cliente falou por último e pode ter ficado", "clientes falaram por último e podem ter ficado")} sem resposta`,
    summary.unmarkedSales && `${plural(summary.unmarkedSales, "venda foi feita", "vendas foram feitas")} para contatos que não estão como compra no Tintim`,
  ].filter(Boolean).join(" · ");
  return (
    <section className="pc-report pc-service">
      <header className="pc-line">
        <h2>Atendimento no WhatsApp</h2>
        {period && <DashboardControls projects={[]} period={period} />}
      </header>
      <p className="pc-muted pc-span">{read}{report.others > 0 && <> · {report.others} contatos excluídos da análise</>}{updatedAt ? ` · atualizado em ${formatDateTime(updatedAt)}` : ""}</p>
      {report.reading > 0 && <p className="pc-span pc-reading-on" role="status">Ainda lendo {plural(report.reading, "conversa", "conversas")} deste período no Tintim. Os números se completam sozinhos em alguns minutos.</p>}
      <div className="pc-open">
        <Clock size={17} />
        <p><b>Horário de atendimento</b> {describeHours(report.hours)}</p>
        <button type="button" className="pc-manage" onClick={() => setAdjusting(true)}>Ajustar horário</button>
      </div>
      {adjusting && <ServiceHours hours={report.hours} close={() => setAdjusting(false)} save={saveHours} />}
      <div className="pc-metrics">
        {metrics.map((item) => (
          <div key={item.label}>
            <span>{item.label}<Info label={item.label} how={item.how} /></span>
            <strong>{item.value}</strong>
            <small>{item.detail}</small>
          </div>
        ))}
      </div>
      <div className="pc-sections">
        <ServiceChart report={report} />
        <article className="pc-wide pc-origin">
          <header className="pc-line">
            <h3>De onde vêm as conversas</h3>
            <Legend items={[["pago", "Anúncio"], ["livre", "Sem anúncio"]]} />
          </header>
          {flows.length ? <FlowMap list={flows} focus={focus} setFocus={setFocus} ends={ENDS} unit={["conversa", "conversas"]} /> : <p>Nenhuma conversa nova no período.</p>}
          <small className="pc-when">Conversas novas, de {report.period}. “Sem origem” é quem chegou sem passar por um link ou anúncio que o Tintim reconhece.</small>
        </article>
        <article>
          <h3>Tempo de cada resposta</h3>
          {summary.speed.map((step) => (
            <div className="pc-bar" key={step.label}>
              <div className="pc-line">
                <span>{step.label}</span>
                <span><b>{formatWait(step.typical)}</b> <small>mais lenta {formatWait(step.slowest)}</small></span>
              </div>
              <i data-highlight={step === summary.speed[0]} style={{ width: ((step.typical ?? 0) / slowest) * 100 + "%" }} />
            </div>
          ))}
          <p>Do primeiro oi até a última mensagem da equipe: <b>{formatWait(summary.duration)}</b></p>
          <small className="pc-when">{read}</small>
        </article>
        <article className="pc-back-gone">
          <h3>Quem voltou e quem sumiu</h3>
          <div className="pc-return">
            <div data-good="true"><UserRoundCheck size={20} /><strong>{number(clients.active)}</strong><span>voltaram a falar nos últimos {clients.quietDays} dias</span></div>
            <div data-good="false"><UserRoundX size={20} /><strong>{number(clients.quiet)}</strong><span>sumiram há {clients.quietDays} dias ou mais</span></div>
          </div>
          <div className="pc-split" role="img" aria-label={`${percent(clients.active, known)} voltaram, ${percent(clients.quiet, known)} sumiram`}>
            <i data-good="true" style={{ flexGrow: clients.active }} /><i data-good="false" style={{ flexGrow: clients.quiet }} />
          </div>
          {clients.quietBuyers > 0 && <p className="pc-lost"><b>{plural(clients.quietBuyers, "cliente que já comprou sumiu", "clientes que já compraram sumiram")}.</b> São os primeiros para a equipe chamar de volta.</p>}
          <small className="pc-when">{clients.since}. É a situação de hoje, não muda com o período.</small>
        </article>
        <article className="pc-wide">
          <h3>Vendedores</h3>
          {unnamed && (
            <div className="pc-named">
              <p><b data-good={summary.introduced * 2 >= summary.attendances}>{percent(unnamed.attendances, summary.attendances)} dos atendimentos sem apresentação.</b> {named.length ? `${named.map((seller) => seller.name).join(", ").replace(/, ([^,]*)$/, " e $1")} ${named.length === 1 ? "se apresenta" : "se apresentam"}. O resto não diz o nome para o cliente.` : "Ninguém da equipe diz o nome para o cliente."}</p>
              <div className="pc-split" role="img" aria-label={`${summary.introduced} com apresentação, ${unnamed.attendances} sem`}><i data-good="true" style={{ flexGrow: summary.introduced }} /><i data-good="false" style={{ flexGrow: unnamed.attendances }} /></div>
            </div>
          )}
          {!summary.attendances && <p>Nenhum atendimento no período.</p>}
          <table hidden={!summary.attendances}>
            <thead>
              <tr>{["Vendedor", "Atendimentos", "1ª resposta", "Demais respostas", "Puxou a venda", "Vendeu", "Sem resposta"].map((label) => <th key={label}>{label}</th>)}</tr>
            </thead>
            <tbody>
              {summary.sellers.map((seller) => (
                <tr key={seller.name ?? ""} data-unknown={!seller.name}>
                  <td>{seller.name ?? <><UserRoundX size={16} /> Sem apresentação</>}</td>
                  <td data-label="Atendimentos">{seller.attendances}</td>
                  <td data-label="1ª resposta">{formatWait(seller.firstReply)}</td>
                  <td data-label="Demais respostas">{formatWait(seller.laterReplies)}</td>
                  <td data-label="Puxou a venda">{seller.led}</td>
                  <td data-label="Vendeu">{seller.sold}</td>
                  <td data-label="Sem resposta">{seller.unanswered}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pending && <aside className="pc-danger">{pending}</aside>}
          {summary.sellers.some((seller) => seller.name && seller.attendances < FEW) && (
            <p>Tem vendedor com menos de {FEW} atendimentos. Use como pista, ainda não como nota.</p>
          )}
          <small className="pc-when">{read}</small>
        </article>
      </div>
      <details>
        <summary>Como a conta é feita</summary>
        <p>O tempo conta só no horário de atendimento ({describeHours(report.hours)}) e mostra o valor do meio, para um caso isolado não distorcer. Fica fora o que a equipe respondeu com a loja fechada, e também a resposta automática.</p>
        <p>O vendedor é quem escreve o próprio nome na conversa (“Meu nome é…”). Sem isso, o atendimento cai em “Sem apresentação”.</p>
        <p>“Puxou a venda” é quem ofereceu outra opção ou perguntou de entrega, retirada ou pagamento. {sale === "conversa" ? "“Vendeu” é o atendimento em que a equipe separou ou mandou o pedido, agradeceu a preferência ou enviou a forma de pagamento sem o cliente desistir." : "“Vendeu” é o contato marcado como compra no Tintim. Venda que ninguém marcou não aparece."}</p>
        <p>A conversão e o ticket médio olham só as conversas novas do período. No mapa de canais, comprou quem está marcado como compra no Tintim{sale === "conversa" ? " ou fechou na conversa" : ""}. “Em conversa” é quem foi atendido e ainda não comprou.</p>
        <p>Ficam fora dos atendimentos: {report.others > 0 && <>{plural(report.others, "contato que não é cliente", "contatos que não são clientes")} (entregador, fornecedor, golpe), </>}{plural(summary.reactions, "reação a status", "reações a status")} e {plural(summary.outbound, "conversa que a equipe puxou", "conversas que a equipe puxou")}. Áudio e foto contam no tempo, mas o conteúdo não é lido.</p>
      </details>
    </section>
  );
}
