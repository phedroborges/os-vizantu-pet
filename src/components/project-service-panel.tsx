"use client";

// Atendimento do cliente: o que as conversas do WhatsApp dizem sobre a loja.
// As contas ficam em src/lib/service/analysis.ts; aqui é só leitura.

import { MessagesSquare } from "lucide-react";
import { Card, EmptyState } from "@/components/vz";
import { formatDateTime } from "@/lib/dates";
import { formatWait } from "@/lib/service/analysis";
import type { ServiceState } from "@/lib/service/tintim";

const FEW = 10;
const number = (value: number) => value.toLocaleString("pt-BR");
const plural = (value: number, one: string, many: string) => `${number(value)} ${value === 1 ? one : many}`;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0) + "%";

export function ProjectServicePanel({ report, updatedAt, problem }: ServiceState) {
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
  const { summary, origins, clients, weeks } = report;
  const slowest = Math.max(...summary.speed.map((step) => step.typical ?? 0), 0.01);
  const total = origins.items.reduce((sum, item) => sum + item.conversations, 0);
  const known = clients.active + clients.quiet;
  const read = `${report.period} · ${plural(report.conversations, "conversa lida", "conversas lidas")}`;
  const metrics = [
    { label: "1ª resposta", value: formatWait(summary.firstReply), detail: `Mais lenta: ${formatWait(summary.speed[0].slowest)}` },
    { label: "Mensagens", value: number(summary.messages), detail: `${number(summary.clientMessages)} do cliente, ${number(summary.messages - summary.clientMessages)} da equipe` },
    { label: "Atendimentos", value: number(summary.attendances), detail: `${summary.introduced} com o vendedor se apresentando` },
    { label: report.sale === "conversa" ? "Vendas na conversa" : "Compras marcadas", value: number(summary.sold), detail: `${percent(summary.sold, summary.attendances)} dos atendimentos` },
  ];
  const pending = [
    summary.unanswered && `${plural(summary.unanswered, "cliente falou por último e pode ter ficado", "clientes falaram por último e podem ter ficado")} sem resposta`,
    summary.unmarkedSales && `${plural(summary.unmarkedSales, "venda foi feita", "vendas foram feitas")} para contatos que não estão como compra no Tintim`,
  ].filter(Boolean).join(" · ");
  return (
    <section className="pc-report pc-service">
      <header className="pc-line">
        <h2>Atendimento no WhatsApp</h2>
        <span className="pc-muted">{read}{updatedAt ? ` · atualizado em ${formatDateTime(updatedAt)}` : ""}</span>
      </header>
      <div className="pc-metrics">
        {metrics.map((item) => (
          <div key={item.label}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
            <small>{item.detail}</small>
          </div>
        ))}
      </div>
      <div className="pc-sections">
        {weeks.length > 0 && (
          <article className="pc-wide">
            <h3>O atendimento, semana a semana</h3>
            <table>
              <thead>
                <tr>{["Semana", "Atendimentos", "1ª resposta", "Em até 5 min", "Demais respostas", "Se apresentou", "Vendeu", "Sem resposta"].map((label) => <th key={label}>{label}</th>)}</tr>
              </thead>
              <tbody>
                {weeks.map(({ label, service }) => (
                  <tr key={label}>
                    <td>{label}</td>
                    <td data-label="Atendimentos">{number(service.attendances)}</td>
                    <td data-label="1ª resposta">{formatWait(service.firstReply)}</td>
                    <td data-label="Em até 5 min">{service.quick === null ? "–" : percent(service.quick, 1)}</td>
                    <td data-label="Demais respostas">{formatWait(service.laterReplies)}</td>
                    <td data-label="Se apresentou">{percent(service.introduced, service.attendances)}</td>
                    <td data-label="Vendeu">{service.sold}</td>
                    <td data-label="Sem resposta">{service.unanswered}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <small className="pc-when">{read}</small>
            <h3>As conversas novas, semana a semana</h3>
            <table>
              <thead>
                <tr>{["Semana", "Conversas novas", "De anúncio", "Compra marcada no Tintim"].map((label) => <th key={label}>{label}</th>)}</tr>
              </thead>
              <tbody>
                {weeks.map((week) => (
                  <tr key={week.label}>
                    <td>{week.label}</td>
                    <td data-label="Conversas novas">{number(week.conversations)}</td>
                    <td data-label="De anúncio">{number(week.ads)}</td>
                    <td data-label="Compra marcada no Tintim">{number(week.sold)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <small className="pc-when">Todas as conversas da conta, pela data da primeira mensagem.</small>
          </article>
        )}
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
        <article>
          <h3>De onde vêm as conversas</h3>
          {origins.items.map((item, index) => (
            <div className="pc-bar" key={item.label}>
              <div className="pc-line">
                <span>{item.label}</span>
                <span><b>{number(item.conversations)}</b> <small>{percent(item.conversations, total)}, {item.sold} com compra marcada</small></span>
              </div>
              <i data-highlight={!index} style={{ width: (item.conversations / Math.max(total, 1)) * 100 + "%" }} />
            </div>
          ))}
          <small className="pc-when">{origins.period}</small>
          <h3>Quem voltou e quem sumiu</h3>
          <div className="pc-bar">
            <div className="pc-line"><span>Continua falando com a equipe</span><b>{number(clients.active)}</b></div>
            <i data-highlight style={{ width: (clients.active / Math.max(known, 1)) * 100 + "%" }} />
          </div>
          <div className="pc-bar">
            <div className="pc-line">
              <span>Sem falar há {clients.quietDays} dias ou mais</span>
              <span><b>{number(clients.quiet)}</b> <small>{clients.quietBuyers} já compraram</small></span>
            </div>
            <i style={{ width: (clients.quiet / Math.max(known, 1)) * 100 + "%" }} />
          </div>
          <small className="pc-when">{clients.since}</small>
        </article>
        <article className="pc-wide">
          <h3>Vendedores</h3>
          <table>
            <thead>
              <tr>{["Vendedor", "Atendimentos", "1ª resposta", "Demais respostas", "Puxou a venda", "Vendeu", "Sem resposta"].map((label) => <th key={label}>{label}</th>)}</tr>
            </thead>
            <tbody>
              {summary.sellers.map((seller) => (
                <tr key={seller.name ?? ""} data-unknown={!seller.name}>
                  <td>{seller.name ?? "Não se apresentou"}</td>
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
        <p>O tempo conta só no horário de atendimento ({report.open}) e mostra o valor do meio, para um caso isolado não distorcer. A resposta automática fica fora.</p>
        <p>O vendedor é quem escreve o próprio nome na conversa (“Meu nome é…”). Sem isso, o atendimento cai em “Não se apresentou”.</p>
        <p>“Puxou a venda” é quem ofereceu outra opção ou perguntou de entrega, retirada ou pagamento. {report.sale === "conversa" ? "“Vendeu” é o atendimento em que a equipe separou ou mandou o pedido, ou agradeceu a preferência." : "“Vendeu” é o contato marcado como compra no Tintim. Venda que ninguém marcou não aparece."}</p>
        <p>Ficam fora dos atendimentos: {report.others > 0 && <>{plural(report.others, "contato que não é cliente", "contatos que não são clientes")} (entregador, fornecedor, golpe), </>}{plural(summary.reactions, "reação a status", "reações a status")} e {plural(summary.outbound, "conversa que a equipe puxou", "conversas que a equipe puxou")}. Áudio e foto contam no tempo, mas o conteúdo não é lido.</p>
      </details>
    </section>
  );
}
