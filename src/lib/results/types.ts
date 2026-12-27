// O relatório de resultados de um cliente.
//
// É um documento de dados, não de layout: quem monta descreve o que aconteceu
// (números, comparações, destaques, imagens) e o gerador de PDF cuida da forma.
// Não existe tela de criação — o relatório é escrito fora do app e gravado
// pronto em project_results. Por isso tudo aqui é opcional o bastante para um
// relatório simples caber, e livre o bastante para um canal novo não exigir
// mudança de código.

export type ResultsTrend = "up" | "down" | "flat";

export type ResultsMetric = {
  label: string;
  /** Já formatado para leitura: "12.480", "R$ 3.210,00", "4,8%". */
  value: string;
  /** O que o número quer dizer, em poucas palavras. */
  detail?: string;
  /** Valor do período de referência, formatado na mesma unidade de value. */
  previous?: string;
  /** Comparação com o período anterior: "+18%", "-3 p.p.". */
  delta?: string;
  /** Se a variação é boa (up), ruim (down) ou neutra. Não é o sinal do número:
   * custo por resultado caindo é "up". */
  trend?: ResultsTrend;
};

export type AdPreview = { key?: string; poster?: string; video?: string; title?: string };
export type AdFunnel = {
  total: { reach:number; visits:number; followers:number; conversations:number };
  buyers: { contacts:number; people:number };
};
export type ResultsSection = {
  funnel?: AdFunnel;
  /** Deitado, cada seção abre uma página. Esta continua na anterior se couber. */
  keepWithPrevious?: boolean;
  /** Canal ou assunto: "Instagram", "Meta Ads", "Site". */
  title: string;
  /** Linha pequena acima do título: "ORGÂNICO", "MÍDIA PAGA". */
  eyebrow?: string;
  /** Leitura dos números, em texto corrido. */
  summary?: string;
  metrics?: ResultsMetric[];
  /** Comparação em barras horizontais: melhores posts, campanhas, públicos.
   * `highlight` marca a barra do cliente quando ele é comparado com outros. */
  bars?: { title?: string; items: { label: string; value: number; display?: string; highlight?: boolean }[] };
  table?: { columns: string[]; rows: string[][]; previews?: (AdPreview | null)[] };
  /** Fluxogramas: cada um é uma linha de etapas ligadas por setas, da
   * esquerda para a direita (anúncio > WhatsApp > consulta). A primeira etapa
   * sai na cor da marca. `tag` vai à direita do título, como a verba
   * ("R$ 25/dia · R$ 750/mês"). Até 5 etapas por linha. */
  flows?: { title?: string; tag?: string; steps: { label: string; detail?: string }[] }[];
  /** Gatilhos de um funil: à esquerda a frase, à direita uma mensagem de
   * exemplo que a contém. Na `message`, o trecho entre ** vira destaque
   * (negrito sublinhado). Aceita emoji. */
  triggers?: { stage: string; phrase: string; message: string }[];
  /** Trechos para ler com atenção ou copiar: a mensagem pronta de um
   * tutorial, uma regra, uma definição. Saem em cartões lilás, no mesmo
   * formato dos alertas. O `title` aceita emoji. */
  callouts?: {
    tag: string; title: string; detail?: string;
    /** Repete o texto num campo digitável do PDF, para quem recebe poder
     * ajustar e devolver. O rótulo padrão do campo é "Sua versão". */
    editable?: boolean; editableLabel?: string;
  }[];
  /** Tópicos. O título padrão é "O que funcionou". */
  highlights?: string[];
  highlightsTitle?: string;
  /** Pontos de atenção: o que deu errado ou precisa de decisão. Saem em
   * cartões vermelhos, com a etiqueta em destaque. */
  alerts?: { tag: string; title: string; detail?: string }[];
  /** Conversas de exemplo desenhadas como no WhatsApp, lado a lado: o
   * atendimento como está e como deveria ser. Dispensa print (e hospedagem de
   * imagem) e permite tirar o que identifica o cliente. `tone` pinta a
   * etiqueta: "bad" em vermelho, "good" em verde. Mensagem com `from: "note"`
   * sai centralizada, como aviso de tempo ("21 dias depois"). */
  conversations?: {
    title: string; tone?: "bad" | "good"; caption?: string;
    messages: { from: "client" | "store" | "note"; text: string }[];
  }[];
  /** Prints e criativos. `url` é um endereço público (https). */
  images?: { url: string; caption?: string }[];
  /** Quantas imagens por linha (padrão 2). */
  imageColumns?: 2 | 3 | 4;
};

export type ResultsReport = {
  /** Como o cliente deve ser chamado no documento, quando difere do nome do
   * cadastro: "Dr. Lourival Lobo". */
  clientName?: string;
  /** Mês ou intervalo, como deve aparecer: "Setembro de 2026". */
  period: string;
  /** Período a que se referem os valores previous. */
  previousPeriod?: string;
  /** Resumo executivo: o que o cliente precisa saber se ler só isto. */
  intro?: string;
  /** Os números do topo. O primeiro ganha destaque. */
  kpis?: ResultsMetric[];
  sections: ResultsSection[];
  nextSteps?: string[];
  /** Título do bloco final. O padrão é "Próximos passos"; num balanço de algo
   * que já terminou, vira "Com o que se preocupar na próxima". */
  nextStepsTitle?: string;
  /** Fonte dos dados e observações de método. */
  notes?: string[];
  /** Rótulos fixos do documento, para quando ele não é um relatório de
   * resultados (um tutorial, um plano). Os padrões são "RESULTADOS",
   * "PERÍODO" e "Sobre este relatório". */
  labels?: { header?: string; period?: string; notes?: string };
  /** "landscape" gera o PDF deitado, para apresentar na tela; cada seção abre
   * uma página. O padrão é em pé. */
  orientation?: "portrait" | "landscape";
};

export type ProjectResult = {
  id: string;
  projectId: string;
  title: string;
  report: ResultsReport;
  createdAt: string;
};
