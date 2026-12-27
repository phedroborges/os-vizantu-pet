import type { ServiceReport } from "@/lib/service/analysis";
import type { ServiceReview } from "@/lib/service/review";

const CARDS = [
  { grade: 7.4, about: "Fecha bem a venda e quase nunca deixa o cliente sem resposta.", points: [[true, "Pergunta de entrega e pagamento logo depois do preço"], [true, "Responde quase sempre em até 5 minutos"], [true, "Cumpre o que prometeu"], [false, "Recomenda sem perguntar a idade e o peso do pet"], [false, "Aceita o “vou ver” sem combinar a volta"], [false, "Não oferece nada além do que foi pedido"]], style: { title: "Vai direto ao fechamento", text: "Passa o preço e já pergunta a entrega, antes de saber para qual pet é.", quote: "Fica R$ 89. Entrego ainda hoje?" } },
  { grade: 6.2, about: "É quem responde mais rápido, mas manda o preço e para por aí.", points: [[true, "A primeira resposta sai em menos de 2 minutos"], [true, "Diz o próprio nome em toda conversa"], [true, "Resolve o que o cliente pediu"], [false, "Não explica por que indica aquela ração"], [false, "Não oferece nada além do que foi pedido"], [false, "Aceita o “não” sem insistir"]], style: { title: "Responde curto", text: "Dá só a informação pedida e espera o cliente continuar.", quote: "Tem sim, 45." } },
  { grade: 8.8, about: "Entende o pet antes de oferecer e explica o motivo de cada indicação.", points: [[true, "Pergunta porte, idade e alergia"], [true, "Explica quanto tempo o saco dura"], [true, "Lembra do pet de quem já é cliente"], [false, "Demora mais para responder no fim da tarde"], [false, "Esquece de combinar a próxima compra"], [false, "Quase não oferece um item a mais"]], style: { title: "Pergunta antes de vender", text: "Começa pelo pet e só depois fala de produto e preço.", quote: "Ele tem quantos anos? E come o quê hoje?" } },
] as const;
const NOBODY = { grade: 5.1, about: "Conversas em que ninguém disse o nome: não dá para saber quem atendeu.", points: [[true, "Resolve o pedido simples sem enrolar"], [true, "Avisa quando o entregador sai"], [true, "Explica o que recomendou"], [false, "O cliente não sabe com quem falou"], [false, "Quase nunca oferece algo a mais"], [false, "Não combina a volta"]], style: null } as const;

/** Leitura inventada, no tamanho dos números de exemplo do mês. Nenhuma frase é de cliente real. */
export function demoReview({ summary, flows, conversations }: ServiceReport): ServiceReview | undefined {
  const all = summary.attendances;
  if (!all) return undefined;
  const part = (share: number) => Math.round(all * share);
  const known = flows.reduce((sum, flow) => ({ cents: sum.cents + flow.cents, priced: sum.priced + flow.priced }), { cents: 0, priced: 0 });
  const ticket = known.priced ? Math.round(known.cents / known.priced) : 0;
  const count = summary.sold;
  const priced = ticket ? Math.round(count * 0.85) : 0;
  const buyers = Math.ceil(count * 0.8);
  const noContext = part(0.09);
  const evaluated = all - noContext;
  const of = (share: number, met: number) => { const total = Math.round(evaluated * share); return { of: total, met: Math.round(total * met) }; };
  const criteria = [
    { label: "Se apresentou pelo nome", ...of(1, 0.74) },
    { label: "Reconheceu quem já é cliente", ...of(0.4, 0.58) },
    { label: "Entendeu o pet antes de oferecer", ...of(0.55, 0.49) },
    { label: "Teve empatia", ...of(0.2, 0.84) },
    { label: "Recomendou e explicou o motivo", ...of(0.5, 0.61) },
    { label: "Contornou o “não”", ...of(0.22, 0.38) },
    { label: "Ofereceu algo a mais", ...of(0.6, 0.27) },
    { label: "Conduziu ao fechamento", ...of(0.7, 0.72) },
    { label: "Combinou a volta", ...of(0.3, 0.19) },
    { label: "Respondeu em até 5 minutos", ...of(1, 0.81) },
    { label: "Resolveu o que o cliente pediu", ...of(0.9, 0.86) },
    { label: "Cumpriu o que prometeu", ...of(0.24, 0.77) },
  ];
  const sellers = summary.sellers.map((seller, index) => {
    const { grade, about, points, style } = seller.name ? CARDS[index % CARDS.length] : NOBODY;
    const talks = Math.round(seller.attendances * 0.91), asked = talks * 6;
    return { name: seller.name, grade, about, points: points.map(([good, text]) => ({ good, text })), conversations: talks, ...(asked ? { done: { met: Math.round((asked * grade) / 10), of: asked } } : {}), ...(style ? { style: [style] } : {}), sales: seller.sold, cents: Math.round(seller.sold * 0.85) * ticket };
  });
  const names = sellers.flatMap((seller) => seller.name ?? []);
  return {
    read: conversations,
    sales: { count, priced, cents: ticket * priced, buyers, again: count - buyers },
    evaluated, noContext, criteria, sellers,
    grade: Math.round((criteria.reduce((sum, item) => sum + item.met, 0) / Math.max(1, criteria.reduce((sum, item) => sum + item.of, 0))) * 100) / 10,
    least: 20,
    praise: [
      { seller: names.at(-1) ?? null, quote: "Ele tem alergia a frango? Então essa de cordeiro é melhor, e o saco dura uns 40 dias para o porte dele.", why: "Perguntou antes, explicou o motivo e já deixou marcada a próxima compra." },
      { seller: names[0] ?? null, quote: "Oi, tudo bem com o Thor? É a mesma ração de sempre?", why: "Lembrou do pet e poupou o cliente de repetir o pedido." },
    ],
    lost: [
      { label: "Produto em falta", count: part(0.07), quote: "Essa de 1 kg acabou, só tenho a de 10.", fix: "Oferecer uma parecida na mesma mensagem e avisar quando chegar." },
      { label: "Ninguém chamou de novo", count: part(0.06), quote: "Vou ver aqui e te falo.", fix: "Chamar no dia seguinte quem recebeu preço e sumiu." },
      { label: "Preço", count: part(0.045), quote: "No outro lugar está mais barato.", fix: "Mostrar quanto a ração custa por dia, não só o preço do saco." },
      { label: "Só pesquisando", count: part(0.03), quote: "Era só para saber o valor mesmo.", fix: "Perguntar quando a ração de casa acaba e combinar a volta." },
      { label: "Demora na resposta", count: part(0.02), quote: "Já comprei em outro lugar, obrigado.", fix: "Dizer “já te respondo” quando a loja estiver cheia." },
      { label: "Taxa de entrega", count: part(0.01) },
    ],
    missing: [{ product: "Ração filhote raça pequena, 1 kg", count: 6 }, { product: "Casinha tamanho 6", count: 4 }, { product: "Coleira H vermelha P", count: 3 }],
    care: {
      unanswered: summary.unanswered, calledBack: Math.round(summary.unanswered * 0.3), forgotten: part(0.04), promises: part(0.18), broken: part(0.045), complaints: 5, solved: 3,
      examples: [{ label: "Prometeu e não voltou", quote: "Vou ver com o veterinário e já te falo." }, { label: "Pergunta sem resposta", quote: "Vocês entregam no Jardim América?" }],
    },
    pet: {
      consults: part(0.06), consultCents: 12000, emergencies: 2, sentToVet: 1,
      examples: [{
        title: "Coceira há uma semana",
        lines: [{ from: "cliente", text: "Ele está se coçando muito, o que eu passo?" }, { from: "loja", text: "Pode dar meio comprimido desse por 5 dias, fica R$ 38." }, { from: "cliente", text: "Manda um então" }],
        end: "O cliente levou o remédio e ninguém ofereceu a consulta.",
      }],
    },
  };
}
