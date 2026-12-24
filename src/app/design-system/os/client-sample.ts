import type { ProjectResult } from "@/lib/results/types";
import type { TimelineItem } from "@/lib/timeline/model";
// Apresentação deitada, para mostrar em reunião: cada seção abre uma página.
function funnelPresentation(id: string): ProjectResult {
  return {
    id: "funil",
    projectId: id,
    title: "Funil de atendimento",
    createdAt: "2026-10-15",
    report: {
      period: "Dezembro de 2026",
      orientation: "landscape",
      labels: { header: "Apresentação" },
      intro: "Quatro momentos da conversa e a frase que leva a família ao próximo passo.",
      sections: [
        {
          eyebrow: "WhatsApp e recepção",
          title: "O caminho até a consulta",
          flows: [
            {
              steps: [
                { label: "Primeiro contato", detail: "Entender o pet" },
                { label: "Interesse", detail: "Explicar a consulta" },
                { label: "Agendamento", detail: "Oferecer dois horários" },
                { label: "Confirmação", detail: "Lembrar na véspera" },
              ],
            },
          ],
        },
        {
          eyebrow: "Frases-gatilho",
          title: "O que dizer em cada etapa",
          triggers: [
            {
              stage: "Primeiro contato",
              phrase: "Me conta do seu pet",
              message: "Oi! Que bom falar com você 🐾 **Me conta do seu pet**: qual o nome e a idade dele?",
            },
            {
              stage: "Interesse",
              phrase: "O que está incluído",
              message:
                "A consulta fica em R$ 180. **O que está incluído**: avaliação completa, pesagem e revisão da carteirinha de vacinas.",
            },
            {
              stage: "Agendamento",
              phrase: "Qual horário é melhor?",
              message: "Amanhã temos 9h ou 15h com a veterinária. **Qual horário é melhor?**",
            },
            {
              stage: "Confirmação",
              phrase: "Posso confirmar?",
              message: "Sua consulta é amanhã às 15h ✅ **Posso confirmar?** Traga a carteirinha de vacinação.",
            },
          ],
        },
      ],
    },
  };
}
export function reports(id: string): ProjectResult[] {
  return [...monthlyReports(id), funnelPresentation(id)];
}
export function monthlyReports(id: string): ProjectResult[] {
  return ["Novembro", "Outubro"].map((month, i) => ({
    id: "mes-" + i,
    projectId: id,
    title: "Aquisição e agendamentos",
    createdAt: i ? "2026-11-01" : "2026-12-01",
    report: {
      period: month + " de 2026",
      previousPeriod: (i ? "Setembro" : "Outubro") + " de 2026",
      intro: i
        ? "A clínica marcou 42 primeiras consultas. O Google trouxe 20 delas e teve o menor custo por agendamento."
        : "A clínica marcou dez primeiras consultas a mais. O custo por conversa caiu 15%, mas a recepção ainda perde oportunidades depois de enviar o orçamento.",
      kpis: [
        {
          label: "Agendamentos",
          value: i ? "42" : "52",
          previous: i ? "40" : "42",
          delta: i ? "+5%" : "+24%",
          trend: "up",
        },
        {
          label: "Conversas",
          value: i ? "240" : "306",
          previous: i ? "200" : "240",
          delta: i ? "+20%" : "+27,5%",
          trend: "up",
        },
        {
          label: "Custo por conversa",
          value: i ? "R$ 8,00" : "R$ 6,80",
          previous: i ? "R$ 8,40" : "R$ 8,00",
          delta: i ? "−4,8%" : "−15%",
          trend: "up",
        },
        {
          label: "Pessoas alcançadas",
          value: i ? "18.500" : "22.200",
          previous: i ? "19.200" : "18.500",
          delta: i ? "−3,6%" : "+20%",
          trend: i ? "down" : "up",
        },
      ],
      sections: [
        {
          eyebrow: "Mídia paga",
          title: "Origem das conversas",
          bars: {
            items: [
              { label: "Instagram", value: i ? 132 : 168, highlight: true },
              { label: "Google Ads", value: i ? 82 : 104 },
              { label: "Facebook", value: i ? 26 : 34 },
            ],
          },
          summary: "O Instagram respondeu por mais da metade das conversas.",
        },
        {
          eyebrow: "Atendimento",
          title: "Do anúncio à agenda",
          flows: [
            {
              steps: [
                { label: "Conversas", detail: i ? "240" : "306" },
                { label: "Orçamentos", detail: i ? "90" : "124" },
                { label: "Agendamentos", detail: i ? "42" : "52" },
              ],
            },
          ],
          highlights: ["O Google trouxe mais agendamentos por conversa do que a Meta."],
        },
        {
          eyebrow: "Investimento",
          title: "Quanto custou uma primeira consulta agendada?",
          metrics: [
            {
              label: "Verba de mídia",
              value: i ? "R$ 1.920" : "R$ 2.080,80",
              previous: i ? "R$ 1.680" : "R$ 1.920",
              delta: i ? "+14,3%" : "+8,4%",
              trend: "flat",
            },
            {
              label: "Custo por agendamento",
              value: i ? "R$ 45,71" : "R$ 40,02",
              previous: i ? "R$ 42,00" : "R$ 45,71",
              delta: i ? "+8,8%" : "−12,5%",
              trend: i ? "down" : "up",
            },
            {
              label: "Conversa até agenda",
              value: i ? "17,5%" : "17,0%",
              previous: i ? "20,0%" : "17,5%",
              delta: i ? "−2,5 p.p." : "−0,5 p.p.",
              trend: "down",
            },
            {
              label: "Consultas realizadas",
              value: i ? "36" : "47",
              previous: i ? "34" : "36",
              delta: i ? "+5,9%" : "+30,6%",
              trend: "up",
            },
          ],
          table: {
            columns: ["Origem", "Investimento", "Conversas", "Agendas", "Custo por agenda"],
            rows: i
              ? [
                  ["Meta Ads", "R$ 1.185,00", "158", "22", "R$ 53,86"],
                  ["Google Ads", "R$ 735,00", "82", "20", "R$ 36,75"],
                ]
              : [
                  ["Meta Ads", "R$ 1.292,80", "202", "28", "R$ 46,17"],
                  ["Google Ads", "R$ 788,00", "104", "24", "R$ 32,83"],
                ],
          },
          summary: i
            ? "O Google gerou quase metade dos agendamentos com 38% da verba. O custo total por agendamento subiu porque menos conversas viraram consultas marcadas."
            : "A verba cresceu 8,4% e os agendamentos subiram 24%. O Google trouxe as consultas de menor custo. A Meta gerou o maior volume.",
        },
        {
          eyebrow: "Meta Ads",
          title: "Instagram e Facebook",
          bars: {
            title: "Conversas por campanha",
            items: [
              { label: "Primeira consulta", value: i ? 78 : 108, highlight: true },
              { label: "Vacinação de filhotes", value: i ? 51 : 64 },
              { label: "Retorno ao WhatsApp", value: i ? 29 : 30 },
            ],
          },
          summary: i
            ? "A primeira consulta gerou 49% das conversas na Meta. A equipe vai testar uma abertura em vídeo com a veterinária."
            : "O vídeo com a veterinária levou a campanha de primeira consulta de 78 para 108 conversas.",
        },
        {
          eyebrow: "Google Ads",
          title: "Busca local",
          bars: {
            title: "Conversas por intenção",
            items: [
              { label: "Veterinário perto de mim", value: i ? 42 : 58, highlight: true },
              { label: "Vacina para filhotes", value: i ? 25 : 30 },
              { label: "Consulta veterinária", value: i ? 15 : 16 },
            ],
          },
          summary: i
            ? "A busca por proximidade trouxe 42 contatos. Vale separar a verba por bairro para identificar as melhores regiões."
            : "As buscas por proximidade trouxeram 58 contatos. Setor Bueno e Marista concentraram 14 das 24 consultas marcadas pelo Google.",
        },
        {
          eyebrow: "Instagram orgânico",
          title: "O que as famílias salvaram e compartilharam",
          metrics: [
            {
              label: "Publicações",
              value: i ? "10" : "12",
              previous: i ? "9" : "10",
              delta: i ? "+11%" : "+20%",
              trend: "up",
            },
            {
              label: "Visitas ao perfil",
              value: i ? "1.240" : "1.612",
              previous: i ? "1.100" : "1.240",
              delta: i ? "+12,7%" : "+30%",
              trend: "up",
            },
            {
              label: "Salvamentos",
              value: i ? "260" : "364",
              previous: i ? "238" : "260",
              delta: i ? "+9,2%" : "+40%",
              trend: "up",
            },
            {
              label: "Compartilhamentos",
              value: i ? "164" : "213",
              previous: i ? "151" : "164",
              delta: i ? "+8,6%" : "+29,9%",
              trend: "up",
            },
          ],
          table: {
            columns: ["Conteúdo", "Formato", "Alcance", "Salvos", "Envios"],
            rows: i
              ? [
                  ["Quando vacinar o filhote?", "Carrossel", "4.620", "84", "31"],
                  ["Conheça a equipe", "Reels", "6.410", "51", "42"],
                  ["Um dia na clínica", "Reels", "4.980", "36", "25"],
                ]
              : [
                  ["A primeira consulta do filhote", "Carrossel", "5.820", "126", "52"],
                  ["Como pesar um gato sem estresse", "Reels", "8.640", "88", "71"],
                  ["O que levar na consulta", "Carrossel", "4.230", "62", "34"],
                ],
          },
          summary: i
            ? "O guia de vacinação liderou em salvamentos. Os vídeos com a equipe chegaram a mais pessoas."
            : "O guia da primeira consulta concentrou 35% dos salvamentos do mês. O vídeo sobre gatos foi o conteúdo mais enviado a outras pessoas.",
        },
        {
          eyebrow: "WhatsApp e recepção",
          title: "Onde o atendimento perdeu agendamentos",
          flows: [
            {
              title: "Da conversa à consulta",
              steps: [
                { label: "Conversas", detail: i ? "240" : "306" },
                { label: "Orçamentos", detail: i ? "90" : "124" },
                { label: "Agendamentos", detail: i ? "42" : "52" },
                { label: "Consultas", detail: i ? "36" : "47" },
              ],
            },
          ],
          alerts: [
            {
              tag: "Ponto de atenção",
              title: i ? "48 orçamentos ficaram sem horário marcado" : "72 orçamentos ficaram sem horário marcado",
              detail: i
                ? "Em 21 dessas conversas, a equipe enviou apenas o preço. Vamos testar uma resposta com dois horários disponíveis."
                : "A conversão de orçamento em agenda caiu de 46,7% para 41,9%. Em 31 conversas, a família pediu horários e aguardou mais de uma hora.",
            },
          ],
          conversations: [
            {
              title: "Resposta sem próximo passo",
              tone: "bad",
              messages: [
                { from: "client", text: "Quanto custa a primeira consulta do meu filhote?" },
                { from: "store", text: "Oi! A consulta fica em R$ 180." },
                { from: "note", text: "Sem novo contato" },
              ],
            },
            {
              title: "Resposta com convite",
              tone: "good",
              messages: [
                { from: "client", text: "Quanto custa a primeira consulta do meu filhote?" },
                {
                  from: "store",
                  text: "Oi! Fica em R$ 180 e inclui a avaliação da carteirinha. Amanhã temos 9h ou 15h. Qual é melhor?",
                },
                { from: "client", text: "Pode reservar às 15h!" },
              ],
            },
          ],
        },
        {
          eyebrow: "Plano de ação",
          title: i ? "Prioridades para novembro" : "Prioridades para dezembro",
          callouts: [
            {
              tag: "Meta do próximo mês",
              title: i
                ? "Chegar a 50 agendamentos com até R$ 42 por agenda"
                : "Chegar a 60 agendamentos com até R$ 40 por agenda",
              detail: i
                ? "Com a verba de R$ 2.100, acompanhar o custo por canal toda sexta-feira."
                : "Reservar até R$ 2.400 para mídia e revisar a distribuição entre Meta e Google após a primeira semana.",
            },
          ],
          highlightsTitle: "O que acompanhar toda semana",
          highlights: [
            "Tempo até a primeira resposta durante o expediente e quantidade de orçamentos sem retorno.",
            "Consultas agendadas por canal, custo por agenda e comparecimento registrado na recepção.",
          ],
        },
      ],
      nextSteps: [
        i
          ? "Criação · Gravar o vídeo de apresentação da veterinária até 05/11."
          : "Criação · Publicar o guia de cuidados nas viagens até 05/12.",
        i
          ? "Tráfego · Separar as buscas por bairro e revisar o custo em 12/11."
          : "Tráfego · Reforçar as buscas no Setor Bueno e no Marista até 08/12.",
        i
          ? "Recepção · Testar a oferta de dois horários na primeira resposta."
          : "Recepção · Retomar os orçamentos em aberto no mesmo dia e medir quantos viram agendamentos.",
      ],
      notes: [
        "Exemplo fictício com indicadores de Meta Ads, Google Ads, Instagram, WhatsApp e agenda da clínica. As conversas são simulações.",
        "Cada agendamento é atribuído ao último anúncio antes do contato. A verba inclui apenas mídia. O alcance de posts pode incluir as mesmas pessoas.",
      ],
    },
  }));
}
export function historySample(projectId: string): TimelineItem[] {
  const entry = (date: string, title: string, detail: string, kind: TimelineItem["kind"] = "marco"): TimelineItem => ({
    id: date,
    projectId,
    title,
    detail,
    kind,
    startsOn: kind === "sonho" ? undefined : date,
    saidOn: date,
    status: kind === "marco" ? "alcancado" : "vigente",
    createdAt: date,
    updatedAt: date,
    sourceLabel: "Reunião de alinhamento",
  });
  return [
    entry(
      "2023-06-02",
      "Início da parceria",
      "A prioridade era apresentar a clínica e a equipe às famílias do bairro.",
    ),
    entry("2024-02-13", "Primeiras campanhas de busca", "O WhatsApp passou a concentrar os pedidos de consulta."),
    entry(
      "2025-08-07",
      "Ampliação do atendimento",
      "A clínica abriu novos horários aos sábados e passou a medir as consultas agendadas.",
    ),
    entry(
      "2026-08-01",
      "Atrair mais famílias para a primeira consulta",
      "Priorizar os bairros próximos à clínica.",
      "objetivo",
    ),
    entry(
      "2026-09-01",
      "Chegar a 60 agendamentos por mês pelo WhatsApp.",
      "Conferir os agendamentos no CRM ao fechar cada mês.",
      "meta",
    ),
    entry(
      "2026-11-01",
      "Ser a primeira escolha das famílias da região",
      "Crescer sem perder a proximidade com os tutores.",
      "sonho",
    ),
  ];
}

import type { Project, Survey, ProjectCredential } from "@/lib/types";
export function managementSamples(project: Project) {
  const meta = { projectId: project.id, createdAt: project.createdAt, updatedAt: project.updatedAt };
  const accounts: ProjectCredential[] = (["instagram", "meta", "google"] as const).map((kind, i) => ({
    ...meta,
    id: "demo-account-" + kind,
    kind,
    label: ["Instagram", "Meta Business", "Google Ads"][i],
    username: i ? "equipe@example.invalid" : project.clientInstagram,
    hasSecret: i !== 1,
    notes: ["Perfil da clínica", "Acesso por convite da empresa", "Conta de anúncios"][i],
  }));
  const surveys: Survey[] = [
    {
      ...meta,
      id: "demo-survey",
      token: "",
      status: "published",
      title: "Diagnóstico inicial",
      description: "Primeira conversa sobre os objetivos e o atendimento da clínica.",
      questions: [
        "Qual é a prioridade da clínica?",
        "Por onde chegam os pedidos de consulta?",
        "O que os tutores mais perguntam?",
      ].map((title, i) => ({ id: String(i), title, type: "long_text", required: false, section: "Atendimento" })),
      responses: [
        {
          id: "first",
          respondentName: "Marina Prado",
          createdAt: project.createdAt,
          answers: [
            "Aumentar o número de primeiras consultas.",
            "WhatsApp e busca local no Google.",
            "Horários de vacinação e atendimento aos sábados.",
          ].map((value, i) => ({ value, questionId: String(i) })),
        },
      ],
    },
  ];
  return { accounts, surveys };
}
