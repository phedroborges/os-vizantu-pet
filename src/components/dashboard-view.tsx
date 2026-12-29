"use client";

import {
  CalendarClock,
  Clock3,
  Gauge,
  FileWarning,
  Hourglass,
  Info,
  RefreshCcw,
  Target,
  TrendingUp,
} from "lucide-react";
import { useRef, createContext, useContext, useEffect, useState } from "react";
import type { DashboardComparison, DashboardMetrics } from "@/lib/dashboard-metrics";
import { useCurrentTab } from "@/lib/use-current-tab";
import { Insights } from "./os-insights";
import { useSearchParams } from "next/navigation";
import { DashboardControls, type ClientOption } from "./os-controls";
import { Overview } from "./os-overview";
import { PeriodDelta } from "@/components/period-bar";
import { type DashboardPeriod } from "@/lib/dashboard-period";
import { formatDuration, formatDueDate } from "@/lib/dates";
import { TASK_STATUSES } from "@/lib/types";

/** Sem `period` a tela mostra o histórico inteiro, sem filtro nem comparação. */
type DashboardViewProps = {
  preview?: boolean;
  projects?: ClientOption[];
  projectId?: string;
  metrics: DashboardMetrics;
  comparison?: DashboardComparison;
  period?: DashboardPeriod;
};

// O que cada métrica quer dizer e a conta por trás dela. Aparece no ícone de
// informação de cada indicador e de cada gráfico.
const INFO = {
  periodo: {
    what: "O período vale para a tela inteira e cada indicador é comparado com a mesma quantidade de dias imediatamente antes.",
    how: "Tempo em cada etapa: conta só a parte que caiu dentro do período. Entregas, ciclos fechados, prazos, comentários e respostas de clientes: entram os que aconteceram no período. Carga aberta, atrasos e bloqueios: a situação no fim do período. Comparação: se o filtro tem 7 dias, o período anterior são os 7 dias antes dele.",
  },
  kpiCiclo: {
    what: "Quanto tempo, em média, o time leva para criar uma demanda, sem contar a espera pela aprovação do cliente.",
    how: "O relógio liga quando a tarefa entra em “Pronto para criação” e corre enquanto ela está com o time. Em “Para aprovação” ele pausa, porque quem demora ali é o cliente. Se ela volta para “Ajuste”, liga de novo e soma. Se volta para uma etapa anterior (texto, captação), pausa. O ciclo fecha em “Aprovado” ou “Finalizado”. Média = soma dos ciclos fechados ÷ número de tarefas com ciclo fechado.",
  },
  kpiEficiencia: {
    what: "Parcela do tempo da equipe dedicada à produção.",
    how: "Tempo produzindo (Em criação + Revisão + Ajuste) ÷ (tempo produzindo + tempo esperando). Esperando = Rascunho, Aguardando informação, Aguardando captação e Pronto para criação. A espera pelo cliente (Aprovação de texto e Para aprovação) fica fora da conta, assim como Aprovado, Finalizado e Problema.",
  },
  kpiPontualidade: {
    what: "Quantas entregas fecharam até a primeira data combinada, antes de qualquer remarcação.",
    how: "Tarefas finalizadas até a data original ÷ tarefas finalizadas que tinham prazo. A data original é a que existia antes da primeira mudança de prazo registrada.",
  },
  kpiP85: {
    what: "O prazo que dá para prometer com segurança: 85% das tarefas já finalizadas fecharam dentro dele.",
    how: "Para cada tarefa finalizada: momento em que entrou em “Finalizado” − momento da criação. Ordena do menor para o maior e pega o valor na posição dos 85%.",
  },
  kpiRetrabalho: {
    what: "De cada 100 demandas que entraram na criação, quantas precisaram voltar para ajuste.",
    how: "Tarefas que passaram por “Ajuste” pelo menos uma vez ÷ tarefas que chegaram a entrar em criação (Pronto para criação em diante).",
  },
  kpiAtrasos: {
    what: "Quantas demandas abertas já passaram do prazo hoje.",
    how: "Conta as tarefas com prazo anterior a hoje que ainda não foram enviadas para aprovação. Para aprovação, Aprovado, Finalizado e Problema não contam como atraso. Em um período que já terminou, vale a situação do último dia dele.",
  },
  kpiBloqueios: {
    what: "Tarefas abertas sem uma informação obrigatória para avançar.",
    how: "Conta os avisos críticos (por exemplo, aprovação sem link do material). O total de inconsistências inclui também falta de responsável, prazo, tipo de peça e canal.",
  },
  kpiPeriodo: {
    what: "O que entrou e o que saiu no período escolhido.",
    how: "Entregas = tarefas que entraram em “Finalizado” dentro do período. Criadas = tarefas com data de criação dentro do período.",
  },
  fluxo: {
    what: "Onde as demandas estavam no fim de cada coluna do gráfico: na fila, em produção ou entregues.",
    how: "Cada coluna é um dia, uma semana ou um mês, conforme o tamanho do período. Para cada uma, olha o status que cada tarefa tinha no fim dela e conta por grupo. Na fila = antes de Pronto para criação. Em produção = Pronto, Criação, Revisão e Ajuste. Entregue = Para aprovação, Aprovado e Finalizado. Tarefas em Problema ficam de fora.",
  },
  eficiencia: {
    what: "Quanto do tempo das demandas é trabalho de verdade e quanto é fila ou espera.",
    how: "Produzindo = Em criação + Revisão + Ajuste. Esperando = as etapas de fila e de aguardo que dependem do time. Percentual = produzindo ÷ (produzindo + esperando). Aguardando o cliente = Aprovação de texto + Para aprovação; aparece ao lado e não entra no percentual. Os tempos são a média por tarefa.",
  },
  entrada: {
    what: "Se o time está fechando no mesmo ritmo em que recebe demanda.",
    how: "Cada ponto é um dia, uma semana ou um mês, conforme o tamanho do período. Criadas = tarefas criadas ali. Finalizadas = tarefas que entraram em “Finalizado” ali. O saldo mostra a diferença entre criações e finalizações.",
  },
  atraso: {
    what: "Há quantos dias as tarefas atrasadas estão vencidas.",
    how: "Para cada tarefa aberta e vencida: hoje − prazo, em dias de calendário. Depois agrupa em faixas de 1, 2–3, 4–7 e 8 ou mais dias.",
  },
  gargalos: {
    what: "Em qual etapa as demandas de cada pessoa costumam ficar paradas. As etapas são ordenadas pela maior média.",
    how: "Cada célula é a média por tarefa: tempo que as tarefas ficaram naquele status enquanto estavam com a pessoa ÷ número de tarefas. Se a tarefa troca de responsável, o tempo é dividido no momento da troca. Voltas ao mesmo status somam. Finalizado e Problema não contam tempo. As etapas marcadas como cliente (Aprovação de texto e Para aprovação) mostram a espera, mas não entram na “Média/tarefa” da pessoa. ",
  },
  velocidade: {
    what: "Quanto tempo, em média, cada pessoa leva para criar uma entrega, e quanto essa entrega ainda esperou pelo cliente.",
    how: "Na criação, entram os diretores criativos. Faixa roxa: o relógio corre de “Pronto para criação” até o envio para aprovação, religa se a tarefa volta para “Ajuste” e pausa se ela volta para texto ou captação. Só conta o período em que a tarefa estava atribuída à pessoa. Faixa lilás: tempo em “Para aprovação”, que é do cliente e não entra na média. Média = soma ÷ número de entregas com ciclo fechado.",
  },
  estrategia: {
    what: "Quanto tempo, em média, uma demanda fica com cada pessoa da estratégia, e quanto ela esperou o cliente aprovar o texto.",
    how: "Faixa roxa: tempo com a pessoa em Rascunho, Aguardando informação e Aguardando captação (antes da criação) e em Aprovado (entrega e postagem). Faixa lilás: tempo em “Aprovação de texto”, que é do cliente e não entra na média. Média = soma ÷ tarefas que passaram por essas etapas com a pessoa. Na estratégia, entram dono, gestor e social media.",
  },
  rankTexto: {
    what: "Os clientes que mais demoram para aprovar o texto do plano.",
    how: "Para cada cliente: tempo somado em “Aprovação de texto” ÷ tarefas que passaram por ela, incluindo as que estão esperando agora. Ordenado da maior média para a menor.",
  },
  rankCriativo: {
    what: "Os clientes que mais demoram para aprovar a peça pronta.",
    how: "Para cada cliente: tempo somado em “Para aprovação” ÷ tarefas que passaram por ela, incluindo as que estão esperando agora. Ordenado da maior média para a menor.",
  },
  adocao_cliente: {
    what: "Quanto cada cliente usa o link de aprovação.",
    how: "Respostas = aprovações + pedidos de ajuste + recusas registradas pelo link do cliente. Entram todos os clientes que têm link, inclusive os que nunca responderam. O último acesso é a última vez que o link foi aberto.",
  },
  aprovadores: {
    what: "As pessoas dos clientes que mais respondem pelo link.",
    how: "Conta as respostas de cada pessoa pelo nome que ela informou ao aprovar: aprovações, pedidos de ajuste e recusas. O mesmo nome em clientes diferentes conta como pessoas diferentes.",
  },
  cliente: {
    what: "Quanto os clientes demoram, no geral, para aprovar o texto do plano e a peça pronta.",
    how: "Texto = tempo em “Aprovação de texto” (fase estratégica). Peça = tempo em “Para aprovação” (fase criativa). Média = tempo somado ÷ tarefas que passaram pela aprovação, incluindo as que estão esperando agora. Idas = quantas vezes cada tarefa foi enviada. Peso no ciclo criativo = espera pela peça ÷ (tempo de criação + espera), nas entregas com ciclo fechado.",
  },
  fases: {
    what: "Quanto tempo uma demanda passa em cada fase e quanto disso é espera do cliente.",
    how: "Estratégia, antes da criação = Rascunho, Aguardando informação, Aprovação de texto e Aguardando captação. Criação = de Pronto para criação até Para aprovação. Estratégia, entrega e postagem = Aprovado, até finalizar. Cada barra é a média por tarefa que passou pela fase. A faixa lilás é a espera pelo cliente.",
  },
  participacao: {
    what: "Como se distribuem a carteira e a atividade da equipe.",
    how: "Abertas são as tarefas sob responsabilidade da pessoa no fim do período. Ações somam criações, mudanças de campos e comentários no período. As cores representam essas três parcelas, na ordem das colunas.",
  },
  tempos: {
    what: "A primeira faixa mede o tempo com a pessoa e a segunda mede a espera pelo cliente.",
    how: "Na estratégia, a média por tarefa inclui rascunho, espera por informações e captação, além da entrega após aprovação. Na criação, a média por entrega inclui produção, revisão e ajustes até enviar a peça para aprovação. A espera pelo cliente fica fora das duas médias.",
  },
  capacidade: {
    what: "Quem abre demanda e quem está com a carteira mais cheia.",
    how: "Criadas = tarefas que a pessoa cadastrou. Responsabilidades abertas = tarefas atribuídas a ela que ainda não estão em Finalizado nem em Problema.",
  },
  previsibilidade: {
    what: "Em quanto tempo as tarefas costumam fechar, da criação à finalização.",
    how: "Para cada tarefa finalizada: entrada em “Finalizado” − criação. As barras contam quantas caíram em cada faixa. Mediana = metade fecha em até esse tempo. P85 = 85% fecham em até esse tempo.",
  },
  promessa: {
    what: "Se as entregas acontecem na data combinada ou só depois de remarcar.",
    how: "Prazo original = finalizadas até a data original ÷ finalizadas com prazo. Prazo atual = finalizadas até a data atual (já remarcada) ÷ finalizadas com prazo. A diferença entre as duas é o quanto o prazo precisou ser empurrado.",
  },
  retrabalho: {
    what: "As demandas que mais tempo passaram em ajuste.",
    how: "Soma a duração de todas as passagens da tarefa pelo status “Ajuste”, incluindo a que estiver aberta agora. Ordenado do maior tempo para o menor.",
  },
  colaboracao: {
    what: "As demandas que mais geraram conversa.",
    how: "Conta os comentários escritos por pessoas em cada tarefa. Registros automáticos de alteração não entram.",
  },
  qualidade: {
    what: "Tarefas abertas que não conseguem avançar por falta de informação.",
    how: "Para cada tarefa aberta, verifica responsável, prazo, tipo de peça, canal e link do material. Vermelho = crítico (aprovação sem material).",
  },
  planejamento: {
    what: "Quais prazos foram mudados e quanto foram empurrados.",
    how: "Impacto = data atual − data original, em dias. Original é o prazo antes da primeira mudança registrada. Ordenado pelo maior deslocamento.",
  },
  adocao: {
    what: "Quanto cada pessoa usa o sistema.",
    how: "Ações = tarefas criadas + alterações de campos + comentários escritos.",
  },
  carteira: {
    what: "A situação das demandas de cada cliente.",
    how: "Progresso = finalizadas ÷ total. Atrasadas = abertas com prazo vencido. Retrabalho = tarefas que passaram por Ajuste. Avisos = inconsistências de informação. Prazo médio = média do tempo entre criação e finalização.",
  },
} satisfies Record<string, { what: string; how: string }>;

type Tip = { content: React.ReactNode; x: number; y: number };

const TipContext = createContext<(tip: Tip | null) => void>(() => {});

/** Liga um elemento ao balão de detalhes da tela. No mouse o balão segue o
 * cursor; no toque ele abre no dedo e fica até a pessoa tocar fora ou rolar. */
function useTip() {
  const setTip = useContext(TipContext);
  return (content: React.ReactNode) => ({
    "data-dash-tip": "",
    onPointerEnter: (event: React.PointerEvent) => setTip({ content, x: event.clientX, y: event.clientY }),
    onPointerMove: (event: React.PointerEvent) => {
      if (event.pointerType !== "touch") setTip({ content, x: event.clientX, y: event.clientY });
    },
    onPointerLeave: (event: React.PointerEvent) => {
      if (event.pointerType !== "touch") setTip(null);
    },
    onFocus: (event: React.FocusEvent) => {
      const box = event.currentTarget.getBoundingClientRect();
      setTip({ content, x: box.left + box.width / 2, y: box.top });
    },
    onBlur: () => setTip(null),
  });
}

function TipLayer({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  const x = Math.min(Math.max(tip.x, 156), Math.max(156, window.innerWidth - 156));
  return (
    <div className={`dash-tip${tip.y < 190 ? " is-below" : ""}`} role="tooltip" style={{ left: x, top: tip.y }}>
      {tip.content}
    </div>
  );
}

function InfoButton({ label, info }: { label: string; info: { what: string; how: string } }) {
  const tip = useTip();
  return (
    <button
      type="button"
      className="dash-info"
      aria-label={`${label === info.what ? "" : label + ". "}${info.what} Como é calculado: ${info.how}`}
      {...tip(
        <>
          <strong>O que mostra</strong>
          <p>{info.what}</p>
          <strong>Como é calculado</strong>
          <p>{info.how}</p>
        </>,
      )}
    >
      <Info size={14} />
    </button>
  );
}

function KpiCard({
  icon,
  tone,
  label,
  value,
  detail,
  info,
  delta,
}: {
  icon: React.ReactNode;
  tone: string;
  label: string;
  value: string | number;
  detail: string;
  info: { what: string; how: string };
  delta?: React.ReactNode;
}) {
  return (
    <article className={`dash-kpi dash-kpi--${tone}`}>
      <span className="dash-kpi__icon">{icon}</span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
        {delta}
      </div>
      <InfoButton label={label} info={info} />
    </article>
  );
}

export type MetricKey = keyof typeof INFO;
const SECTIONS = [
  { id: "visao", label: "Visão geral", detail: "Os números que resumem a operação no período escolhido." },
  { id: "fluxo", label: "Fluxo e prazos", detail: "Quanto entra, quanto sai e se as datas combinadas se sustentam." },
  {
    id: "producao",
    label: "Produção",
    detail: "O tempo de cada fase e de cada pessoa, medido pela fase em que ela trabalha.",
  },
  {
    id: "clientes",
    label: "Clientes",
    detail: "Quem demora para aprovar, quem usa o link de aprovação e a situação de cada carteira.",
  },
  {
    id: "equipe",
    label: "Equipe",
    detail: "Onde as demandas param com cada pessoa, a carga aberta e o uso do sistema.",
  },
  {
    id: "qualidade",
    label: "Qualidade",
    detail: "O que trava as tarefas, o que mais gerou conversa e os prazos que mudaram.",
  },
] as const;

export function DashboardView({ metrics, comparison, period, projects = [], projectId, preview }: DashboardViewProps) {
  const params = useSearchParams();
  const tab = SECTIONS.find((section) => section.id === params.get("aba"))?.id ?? "visao";
  const tabs = useCurrentTab(tab);
  function navigate(id: typeof tab) {
    const url = new URL(window.location.href);
    if (id === "visao") url.searchParams.delete("aba");
    else url.searchParams.set("aba", id);
    window.history.pushState(null, "", url);
    setTip(null);
    window.scrollTo(0, 0);
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const [demoTask, setDemoTask] = useState({ id: "", name: "" });
  const pending = metrics.pending.find((t) => t.id === demoTask.id);
  function previewLink(event: React.MouseEvent) {
    const link = (event.target as Element).closest("a");
    if (!link) return;
    event.preventDefault();
    const [, area, id] = link.pathname.split("/");
    if (area === "projetos" && id) {
      const url = new URL(window.location.href);
      url.searchParams.set("projeto", id);
      url.searchParams.delete("aba");
      window.location.assign(url);
    } else if (area === "tarefas") {
      window.location.assign("/design-system/os/tarefas" + (id ? "?tarefa=" + encodeURIComponent(id) : ""));
    } else if (!id) {
      window.location.assign("/" + area);
    } else {
      setDemoTask({ id, name: link.querySelector("strong")?.textContent ?? link.innerText });
      dialog.current?.showModal();
    }
  }
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    // No toque não existe "sair" do elemento: o balão fecha quando a pessoa
    // toca em outro lugar ou rola a tela.
    const dismiss = (event: Event) => {
      if (!(event.target instanceof Element) || !event.target.closest("[data-dash-tip]")) setTip(null);
    };
    const close = () => setTip(null);
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("scroll", close, true);
    };
  }, []);
  const flow = metrics.flowEfficiency;
  const percent = (value: number) => `${value}%`;
  return (
    <TipContext.Provider value={setTip}>
      <main
        className="admin-page dashboard dashboard-intelligence os-dashboard"
        onClickCapture={preview ? previewLink : undefined}
      >
        <header className="os-title">
          <h1>
            Dashboard<span>.</span>
          </h1>
          <DashboardControls projects={projects} projectId={projectId} period={period}>
            <InfoButton label="Período das métricas" info={INFO.periodo} />
          </DashboardControls>
        </header>
        <nav ref={tabs} className="os-tabs" aria-label="Seções do dashboard">
          {SECTIONS.map((s) => (
            <button key={s.id} aria-current={tab === s.id ? "page" : undefined} onClick={() => navigate(s.id)}>
              {s.label}
            </button>
          ))}
        </nav>
        {period && (period.endsInPast || period.preset === "personalizado") && (
          <p className="os-period-note">
            {formatDueDate(period.range?.from)} a {formatDueDate(period.range?.to)} · Pendências no fim do período
          </p>
        )}
        {tab === "visao" && (
          <>
            <Overview
              key={JSON.stringify([period?.range, projectId])}
              metrics={metrics}
              comparison={comparison}
              projects={projects}
              period={period}
              navigate={navigate}
              preview={preview}
            />
            <h2 className="os-subtitle">Indicadores da operação</h2>
            <section className="dash-kpi-grid" aria-label="Indicadores principais">
              <KpiCard
                icon={<Clock3 size={19} />}
                tone="violet"
                label="Ciclo criativo médio"
                value={metrics.averageCreativeMs === undefined ? "Sem base" : formatDuration(metrics.averageCreativeMs)}
                detail={
                  metrics.averageCreativeClientMs === undefined
                    ? `${metrics.creativeDeliveries} entregas com ciclo completo`
                    : `${metrics.creativeDeliveries} entregas · mais ${formatDuration(metrics.averageCreativeClientMs)} aguardando o cliente`
                }
                info={INFO.kpiCiclo}
                delta={
                  comparison ? (
                    <PeriodDelta
                      current={metrics.averageCreativeMs}
                      previous={comparison.averageCreativeMs}
                      mode="percent"
                      format={formatDuration}
                      lowerIsBetter
                    />
                  ) : undefined
                }
              />
              <KpiCard
                icon={<Gauge size={19} />}
                tone="blue"
                label="Eficiência de fluxo"
                value={flow.workingMs + flow.waitingMs ? `${flow.ratio}%` : "—"}
                detail={`${formatDuration(flow.tasks ? flow.waitingMs / flow.tasks : 0)} de espera do time por tarefa, em média`}
                info={INFO.kpiEficiencia}
                delta={
                  comparison ? (
                    <PeriodDelta
                      current={flow.workingMs + flow.waitingMs ? flow.ratio : undefined}
                      previous={comparison.flowRatio}
                      mode="points"
                      format={percent}
                    />
                  ) : undefined
                }
              />
              <KpiCard
                icon={<Target size={19} />}
                tone="green"
                label="Entrega na data prometida"
                value={metrics.punctuality.delivered ? `${metrics.punctuality.originalRate}%` : "—"}
                detail={`${metrics.punctuality.keptOriginal} de ${metrics.punctuality.delivered} entregas fecharam no prazo original`}
                info={INFO.kpiPontualidade}
                delta={
                  comparison ? (
                    <PeriodDelta
                      current={metrics.punctuality.delivered ? metrics.punctuality.originalRate : undefined}
                      previous={comparison.punctualityRate}
                      mode="points"
                      format={percent}
                    />
                  ) : undefined
                }
              />
              <KpiCard
                icon={<Hourglass size={19} />}
                tone="violet"
                label="Prazo confiável (P85)"
                value={metrics.leadTime.p85Ms === undefined ? "Sem base" : formatDuration(metrics.leadTime.p85Ms)}
                detail={`85% das ${metrics.leadTime.samples} tarefas medidas fecham até aí`}
                info={INFO.kpiP85}
                delta={
                  comparison ? (
                    <PeriodDelta
                      current={metrics.leadTime.p85Ms}
                      previous={comparison.p85Ms}
                      mode="percent"
                      format={formatDuration}
                      lowerIsBetter
                    />
                  ) : undefined
                }
              />
              <KpiCard
                icon={<RefreshCcw size={19} />}
                tone="amber"
                label="Taxa de retrabalho"
                value={metrics.creativeTasks ? `${metrics.reworkRate}%` : "—"}
                detail={`${metrics.reworkedTasks} de ${metrics.creativeTasks} tarefas que estiveram em criação passaram por ajuste`}
                info={INFO.kpiRetrabalho}
                delta={
                  comparison ? (
                    <PeriodDelta
                      current={metrics.creativeTasks ? metrics.reworkRate : undefined}
                      previous={comparison.reworkRate}
                      mode="points"
                      format={percent}
                      lowerIsBetter
                    />
                  ) : undefined
                }
              />
              <KpiCard
                icon={<CalendarClock size={19} />}
                tone="red"
                label="Atrasos ativos"
                value={metrics.overdueTasks}
                detail={`de ${metrics.activeTasks} responsabilidades abertas`}
                info={INFO.kpiAtrasos}
                delta={
                  comparison ? (
                    <PeriodDelta
                      current={metrics.overdueTasks}
                      previous={comparison.overdueTasks}
                      mode="count"
                      format={String}
                      lowerIsBetter
                    />
                  ) : undefined
                }
              />
              <KpiCard
                icon={<FileWarning size={19} />}
                tone="blue"
                label="Bloqueios de informação"
                value={metrics.criticalAlerts}
                detail={`${metrics.alerts.length} inconsistências no total`}
                info={INFO.kpiBloqueios}
              />
              <KpiCard
                icon={<TrendingUp size={19} />}
                tone="green"
                label="Entregas no período"
                value={metrics.periodTotals.completed}
                detail={`${metrics.periodTotals.created} tarefas criadas no mesmo período`}
                info={INFO.kpiPeriodo}
                delta={
                  comparison ? (
                    <PeriodDelta
                      current={metrics.periodTotals.completed}
                      previous={comparison.completed}
                      mode="percent"
                      format={String}
                    />
                  ) : undefined
                }
              />
            </section>
          </>
        )}
        {tab !== "visao" && (
          <Insights
            tab={tab}
            m={metrics}
            projects={projects}
            period={period}
            info={(key) => <InfoButton label={INFO[key].what} info={INFO[key]} />}
          />
        )}
        {preview && (
          <dialog ref={dialog} className="os-dialog">
            <form method="dialog">
              <button>Fechar</button>
            </form>
            <small>Prévia local · Dados simulados</small>
            <h2>{pending?.name ?? demoTask.name}</h2>
            {pending && (
              <>
                <p>
                  {pending.projectName} · {TASK_STATUSES.find((s) => s.value === pending.status)?.label}
                </p>
                <p>
                  {metrics.members.find((m) => m.memberId === pending.assigneeId)?.name} ·{" "}
                  {formatDueDate(pending.dueDate)}
                </p>
                {pending.blocked && <p>Falta o link do material.</p>}
              </>
            )}
            <p>A edição da tarefa fica disponível no sistema autenticado.</p>
          </dialog>
        )}
        <TipLayer tip={tip} />
      </main>
    </TipContext.Provider>
  );
}
