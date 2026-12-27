"use client";

// O fechamento do mês do atendimento: o que vendeu, como cada pessoa atendeu e o
// que a IA achou lendo as conversas.

import {
  Check,
  CircleAlert,
  HeartPulse,
  Lightbulb,
  MessageSquareQuote,
  PackageX,
  Sparkles,
  Star,
  Trophy,
  UsersRound,
} from "lucide-react";
import { EvidenceProvider, EvidenceOverview, ProofLink } from "./service-evidence";
import { Info, type How } from "@/components/info";
import { rates } from "@/components/flow-map";
import { reais } from "@/components/finance-month";
import { formatDateTime } from "@/lib/dates";
import { formatWait, type ServiceReport } from "@/lib/service/analysis";
import { bestSeller, stars, type SellerCard, type ServiceReview } from "@/lib/service/review";

const NOBODY = "Sem apresentação";
/** Produtos que aparecem antes do “ver os outros”. */
const FIRST = 5;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const score = (grade: number) => stars(grade).toLocaleString("pt-BR", { minimumFractionDigits: 1 });
const decimal = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const number = (value: number) => value.toLocaleString("pt-BR");
const plural = (value: number, one: string, many: string) => `${number(value)} ${value === 1 ? one : many}`;

function Stars({ grade }: { grade: number }) {
  const value = stars(grade);
  return (
    <span className="rv-stars" role="img" aria-label={`${number(value)} de 5 estrelas`}>
      {[0, 1, 2, 3, 4].map((index) => (
        <span key={index}>
          <Star />
          {value > index && (
            <i style={{ width: `${Math.min(1, value - index) * 100}%` }}>
              <Star />
            </i>
          )}
        </span>
      ))}
    </span>
  );
}

export function ServiceMonth({
  report,
  review,
  short,
  proofs,
}: {
  report: ServiceReport;
  review?: ServiceReview;
  /** De onde vêm as conversas que provam os números. */
  proofs?: string;
  /** No Relatório vão só os números principais. O detalhe fica no Físico. */
  short?: boolean;
}) {
  // O que depende da leitura fica só no Físico. O Relatório traz os números que já existem.
  if (!short && !review)
    return (
      <section className="pc-report pc-service rv-month">
        <article className="rv-waiting">
          <Sparkles size={22} />
          <div>
            <h3>As conversas deste mês ainda não foram lidas</h3>
            <p>
              Depois da leitura, aparecem aqui o valor vendido, a nota de cada pessoa da equipe, por que as vendas não saíram
              e os produtos que faltaram.
            </p>
          </div>
        </article>
      </section>
    );
  const { summary, flows } = report;
  const fresh = rates(flows);
  const sales = review?.sales;
  const metrics: { label: string; value: string; detail: string; grade?: number; how?: How }[] = sales
    ? [
        {
          label: "Vendido no WhatsApp",
          value: reais(sales.cents),
          detail: `Valor de ${number(sales.priced)} das ${plural(sales.count, "venda", "vendas")}`,
          how: {
            text: `Soma dos valores que apareceram nas conversas. ${number(sales.count - sales.priced)} vendas ficaram sem valor escrito e não entram na soma. A taxa de entrega fica fora.`,
          },
        },
        {
          label: "Vendas",
          value: number(sales.count),
          detail: `Para ${plural(sales.buyers, "cliente", "clientes")}`,
          how: {
            text: "Atendimentos em que a loja separou ou mandou o pedido, agradeceu a preferência ou enviou a forma de pagamento sem o cliente desistir. Pagamento de conta antiga não conta.",
          },
        },
        {
          label: "Ticket médio",
          value: sales.priced ? reais(Math.round(sales.cents / sales.priced)) : "–",
          detail: "Só das vendas com valor na conversa",
          how: {
            text: "Valor vendido dividido pelas vendas que têm valor escrito.",
            sum: sales.priced
              ? `${reais(sales.cents)} ÷ ${number(sales.priced)} = ${reais(Math.round(sales.cents / sales.priced))}`
              : undefined,
          },
        },
        {
          label: "Compraram de novo",
          value: number(sales.again),
          detail: `${percent(sales.again, sales.buyers)}% de quem comprou, mais de uma vez no mês`,
          how: {
            text: "Clientes que compraram em dois dias diferentes ou mais, dentro do mês.",
            sum: `${number(sales.again)} ÷ ${number(sales.buyers)} = ${percent(sales.again, sales.buyers)}%`,
          },
        },
        {
          label: "Atendimento",
          value: score(review.grade),
          detail: `Média de ${plural(review.evaluated, "atendimento avaliado", "atendimentos avaliados")}`,
          grade: review.grade,
          how: {
            text: "De tudo o que cabia fazer em cada conversa, quanto a equipe fez, em uma escala de 5 estrelas. Dizer o nome fica fora.",
            sum: `${decimal(review.grade)} de 10 ÷ 2 = ${score(review.grade)}`,
          },
        },
      ]
    : [
        { label: "Vendas no WhatsApp", value: number(summary.sold), detail: "Fechadas no período" },
        { label: "Conversas novas", value: number(fresh.arrived), detail: `${number(report.total.ads)} de anúncio` },
        {
          label: "Conversão",
          value: `${percent(fresh.sales, fresh.arrived)}%`,
          detail: `${fresh.sales} de ${fresh.arrived} conversas novas compraram`,
          how: {
            text: "Conversas novas que viraram compra, divididas por todas as conversas novas.",
            sum: `${fresh.sales} ÷ ${fresh.arrived} = ${percent(fresh.sales, fresh.arrived)}%`,
          },
        },
        { label: "1ª resposta", value: formatWait(summary.firstReply), detail: `${summary.unanswered} sem resposta` },
      ];
  return (
    <section className="pc-report pc-service rv-month">
      <header className="pc-line">
        <h2>{short ? "Atendimento do mês" : "Vendas e qualidade do atendimento"}</h2>
        {!short && review && (
          <a className="ev-open" href="#equipe-mes">
            Ir para a equipe ↓
          </a>
        )}
      </header>
      <p className="pc-muted pc-span">
        {review?.evidence ? `Leitura de ${formatDateTime(review.evidence.readAt)}` : report.period} · {plural(review?.read ?? report.conversations, "conversa lida", "conversas lidas")}
      </p>
      <div className="pc-metrics" data-count={metrics.length}>
        {metrics.map((item) => (
          <div key={item.label}>
            <span>
              {item.label}
              <Info label={item.label} how={item.how} />
            </span>
            <strong>
              {item.value}
              {item.grade !== undefined && <Stars grade={item.grade} />}
            </strong>
            <small>{item.detail}</small>
          </div>
        ))}
      </div>
      {!short && review ? (
        <EvidenceProvider summary={review.evidence} source={proofs}>
          {review.evidence && (
            <>
              <div className="ev-summary">
                <div>
                  <strong>{review.evidence.conversations}</strong>
                  <b>conversas incluídas</b>
                  <span>
                    {review.read} lidas, {review.read - review.evidence.conversations} fora dos critérios
                  </span>
                </div>
                <div>
                  <strong>{summary.attendances}</strong>
                  <b>atendimentos</b>
                  <span>Uma pessoa pode voltar em outro dia</span>
                </div>
                <div>
                  <strong>{summary.attendances - summary.sold}</strong>
                  <b>sem venda identificada</b>
                  <span>{summary.sold} com pedido identificado na conversa</span>
                </div>
                <div>
                  <strong>{review.evaluated}</strong>
                  <b>avaliações de qualidade</b>
                  <span>{review.noContext} casos sem contexto para dar nota</span>
                </div>
              </div>
              <p className="ev-note">
                Todas as conversas foram lidas, não só as que venderam. Nas que não venderam, a leitura achou{" "}
                {number(review.lost.reduce((sum, item) => sum + item.count, 0))} motivos de venda perdida,{" "}
                {number(review.missing.reduce((sum, item) => sum + item.count, 0))} pedidos de produto em falta,{" "}
                {number(review.care.unanswered)} clientes sem resposta
                {review.pet ? ` e ${number(review.pet.consults)} consultas feitas pelo WhatsApp` : ""}. Pedido combinado pelo WhatsApp conta como venda na análise. A confirmação do caixa é separada. Só somamos os
                valores que apareceram nas mensagens.
              </p>
              <EvidenceOverview summary={review.evidence} />
            </>
          )}
          <Findings review={review} />
        </EvidenceProvider>
      ) : null}
    </section>
  );
}

function Findings({ review }: { review: ServiceReview }) {
  const { care, pet, sellers, praise, noContext } = review;
  const criteria = [...review.criteria].sort((a, b) => b.of - b.met - (a.of - a.met));
  const lost = review.lost.filter((item) => item.count > 0).sort((a, b) => b.count - a.count);
  const lostAll = lost.reduce((sum, item) => sum + item.count, 0);
  const { missing } = review;
  const cares: { label: string; text: string; bad: boolean; all: number }[] = [
    {
      label: "Ficaram sem resposta",
      text: `${number(care.unanswered)}, e ${plural(care.calledBack, "foi chamado", "foram chamados")} depois`,
      bad: care.unanswered > care.calledBack,
      all: care.unanswered,
    },
    { label: "Esquecidos no meio da conversa", text: number(care.forgotten), bad: true, all: care.forgotten },
    { label: "Promessas sem cumprir", text: `${care.broken} de ${care.promises}`, bad: care.broken > 0, all: care.promises },
    {
      label: "Reclamações resolvidas",
      text: `${care.solved} de ${care.complaints}`,
      bad: care.complaints > care.solved,
      all: care.complaints,
    },
    ...(pet
      ? [
          {
            label: "Urgências mandadas na hora para o veterinário",
            text: `${pet.sentToVet} de ${pet.emergencies}`,
            bad: pet.emergencies > pet.sentToVet,
            all: pet.emergencies,
          },
        ]
      : []),
  ].filter((item) => item.all > 0);
  const team = cares.length + care.examples.length > 0;
  return (
    <>
      {noContext > 0 && !review.evidence && (
        <p className="rv-nocontext">
          {plural(noContext, "conversa ficou", "conversas ficaram")} sem avaliar por falta de contexto.
        </p>
      )}
      <div className="pc-sections">
        {sellers.length > 0 && <Team review={review} />}
        {criteria.some((item) => item.of > 0) && (
          <article className="pc-wide">
            <header className="pc-line">
              <h3>O que foi feito e o que não foi</h3>
              <ProofLink topic="criteria" />
            </header>
            <ul className="rv-key">
              <li data-done="true">
                <Check size={13} />
                Feito
              </li>
              <li>
                <CircleAlert size={13} />
                Não feito
              </li>
            </ul>
            <p>Começa pelo que mais faltou. Cada item conta só nos atendimentos em que ele cabia.</p>
            <ul className="rv-done">
              {criteria.map(({ label, met, of }) => (
                <li key={label}>
                  <div className="pc-line">
                    <span>{label}</span>
                    <b>{of ? `${percent(met, of)}%` : "–"}</b>
                  </div>
                  <div className="rv-split" aria-hidden="true">
                    {met > 0 && <i data-done="true" style={{ flexGrow: met }} />}
                    {of > met && <i style={{ flexGrow: of - met }} />}
                  </div>
                  <small hidden={!of}>
                    <span>
                      Feito em {number(met)}{" "}
                      {met > 0 && (
                        <ProofLink topic="criteria" value={"Feito · " + label}>
                          <span className="sr-only">Ver</span>
                        </ProofLink>
                      )}
                    </span>
                    <span>
                      Não feito em {number(of - met)}{" "}
                      {of > met && (
                        <ProofLink topic="criteria" value={"Faltou · " + label}>
                          <span className="sr-only">Ver</span>
                        </ProofLink>
                      )}
                    </span>
                  </small>
                </li>
              ))}
            </ul>
          </article>
        )}
        {lostAll > 0 && (
          <article className="pc-wide">
            <header className="pc-line">
              <h3>Por que a venda não saiu</h3>
              <ProofLink topic="loss" />
            </header>
            <div className="rv-losthead">
              <strong>{number(lostAll)}</strong>
              <p>
                {lostAll === 1 ? "atendimento de quem queria comprar terminou" : "atendimentos de quem queria comprar terminaram"}{" "}
                sem venda. <b>{lost[0].label}</b> é o maior motivo: {percent(lost[0].count, lostAll)}% deles.
              </p>
            </div>
            <div className="rv-strip" aria-hidden="true">
              {lost.map((item, index) => (
                <i key={item.label} style={{ flexGrow: item.count, opacity: shade(index, lost.length) }}>
                  {item.count / lostAll >= 0.07 && shade(index, lost.length) > 0.75 && `${percent(item.count, lostAll)}%`}
                </i>
              ))}
            </div>
            <ol className="rv-lost">
              {lost.map((item, index) => (
                <li key={item.label}>
                  <div className="rv-reason">
                    <i style={{ opacity: shade(index, lost.length) }} />
                    <strong>{number(item.count)}</strong>
                    <small>{percent(item.count, lostAll)}%</small>
                  </div>
                  <div>
                    <h4>
                      {item.label}{" "}
                      {review.evidence && (
                        <ProofLink topic="loss" value={item.label.replace(/ de R\$.*/, "")}>
                          <span className="sr-only">Ver</span>
                        </ProofLink>
                      )}
                    </h4>
                    {item.quote && <q>{item.quote}</q>}
                  </div>
                  {item.fix && (
                    <p>
                      <Lightbulb size={15} />
                      <span>
                        <b>O que fazer:</b> {item.fix}
                      </span>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </article>
        )}
        {team && (
          <article className={missing.length ? undefined : "pc-wide"}>
            <header className="pc-line">
              <h3 className="rv-title">
                <UsersRound size={18} />
                Atenção com a equipe
              </h3>
              <ProofLink topic="issues" />
            </header>
            {cares.length > 0 && (
              <ul className="rv-list">
                {cares.map((item) => (
                  <li key={item.label} data-bad={item.bad}>
                    <span>{item.label}</span>
                    <b>{item.text}</b>
                  </li>
                ))}
              </ul>
            )}
            {care.examples.length > 0 && (
              <ul className="rv-cases">
                {care.examples.map((item) => (
                  <li key={item.quote}>
                    <b>{item.label}</b>
                    <q>{item.quote}</q>
                  </li>
                ))}
              </ul>
            )}
          </article>
        )}
        {missing.length > 0 && (
          <article className={team ? undefined : "pc-wide"}>
            <header className="pc-line">
              <h3 className="rv-title">
                <PackageX size={18} />
                Produtos que o cliente pediu e não tinha
              </h3>
              <ProofLink topic="missing" />
            </header>
            <Products items={missing.slice(0, FIRST)} />
            {missing.length > FIRST && (
              <details className="rv-more">
                <summary>
                  Ver {missing.length === FIRST + 1 ? "mais 1 produto" : `os outros ${missing.length - FIRST} produtos`}
                </summary>
                <Products items={missing.slice(FIRST)} />
              </details>
            )}
            <small className="pc-when">Produto em falta não tira estrela de quem atendeu.</small>
          </article>
        )}
        {pet && pet.consults > 0 && (
          <article className="pc-wide">
            <div className="rv-consult">
              <HeartPulse size={26} />
              <div>
                <header className="pc-line">
                  <h3>Consultas feitas pelo WhatsApp</h3>
                  <ProofLink topic="consult" />
                </header>
                <p>
                  Em {plural(pet.consults, "caso", "casos")} a equipe orientou sintoma, indicou remédio ou passou dose sem levar o
                  pet ao consultório.
                </p>
              </div>
              <div>
                <strong>{reais(pet.consults * pet.consultCents)}</strong>
                <small>
                  É o que poderia ter entrado: {pet.consults} × {reais(pet.consultCents)} a consulta. Nem todo mundo pagaria.
                </small>
              </div>
            </div>
            {pet.examples.length > 0 && (
              <div className="rv-talks">
                {pet.examples.map((talk) => (
                  <section key={talk.title}>
                    <h4>{talk.title}</h4>
                    <ul>
                      {talk.lines.map((line, index) => (
                        <li key={index} data-from={line.from}>
                          <small>{line.from === "loja" ? "Loja" : "Cliente"}</small>
                          {line.text}
                        </li>
                      ))}
                    </ul>
                    {talk.end && <p>{talk.end}</p>}
                  </section>
                ))}
              </div>
            )}
          </article>
        )}
        {praise.length > 0 && (
          <article className="pc-wide">
            <header className="pc-line">
              <h3>Para elogiar e usar de modelo</h3>
              <ProofLink topic="praise" />
            </header>
            <ul className="rv-praise">
              {praise.map((item) => {
                const card = item.seller ? sellers.find((seller) => seller.name === item.seller) : undefined;
                return (
                  <li key={item.quote}>
                    <MessageSquareQuote size={18} />
                    <div>
                      <q>{item.quote}</q>
                      <p>{item.why}</p>
                      <footer>
                        <b>{item.seller ?? NOBODY}</b>
                        {card && <Stars grade={card.grade} />}
                      </footer>
                    </div>
                  </li>
                );
              })}
            </ul>
          </article>
        )}
      </div>
    </>
  );
}

/** Do motivo maior, mais forte, ao menor, mais claro. */
const shade = (index: number, all: number) => 1 - (index / Math.max(1, all)) * 0.65;

const Products = ({ items }: { items: ServiceReview["missing"] }) => (
  <ul className="rv-list">
    {items.map((item) => (
      <li key={item.product}>
        <span>{item.product}</span>
        <b>{plural(item.count, "pedido", "pedidos")}</b>
      </li>
    ))}
  </ul>
);

function Team({ review }: { review: ServiceReview }) {
  const { least } = review;
  const best = bestSeller(review);
  const rank = (seller: SellerCard) => (!seller.name ? 2 : seller === best ? 0 : 1);
  const sellers = [...review.sellers].sort((a, b) => rank(a) - rank(b) || b.grade - a.grade || b.conversations - a.conversations);
  return (
    <article id="equipe-mes" className="pc-wide">
      <header className="pc-line">
        <h3>A equipe</h3>
        <ProofLink topic="team" />
      </header>
      <div className="rv-rule">
        <h4>Como a nota é feita</h4>
        <ol>
          <li>Cada conversa é conferida nos {review.criteria.length} pontos do quadro “O que foi feito e o que não foi”.</li>
          <li>Só conta o ponto que cabia. Quem não teve um “não” do cliente, por exemplo, não perde por não contornar.</li>
          <li>A nota é a parte que a pessoa fez: tudo dá 5 estrelas, metade dá 2,5. Todos os pontos valem igual.</li>
          <li>Não tiram estrela: produto em falta, loja fechada e dizer o nome, porque quem aparece aqui já disse.</li>
          <li>O melhor do mês é a maior nota entre quem tem {least} conversas avaliadas ou mais.</li>
        </ol>
      </div>
      <ul className="rv-team">
        {sellers.map((seller) => (
          <li key={seller.name ?? NOBODY} data-best={seller === best} data-nobody={!seller.name}>
            {seller === best && (
              <span className="rv-badge">
                <Trophy size={14} />
                Melhor do mês
              </span>
            )}
            <header>
              <h4>{seller.name ?? NOBODY}</h4>
              <span>
                <Stars grade={seller.grade} />
                <b aria-hidden="true">{score(seller.grade)}</b>
                {seller.done && (
                  <Info
                    label={`nota de ${seller.name ?? NOBODY}`}
                    how={{
                      text: `Em ${plural(seller.conversations, "conversa avaliada", "conversas avaliadas")} cabiam ${number(seller.done.of)} pontos, e ${number(seller.done.met)} foram feitos.`,
                      sum: `${number(seller.done.met)} ÷ ${number(seller.done.of)} = ${decimal(seller.grade)} de 10, e ${decimal(seller.grade)} ÷ 2 = ${score(seller.grade)}`,
                    }}
                  />
                )}
              </span>
            </header>
            <ProofLink topic="team" seller={seller.name ?? NOBODY}>
              Ver atendimentos
            </ProofLink>
            <p>{seller.about}</p>
            <ul>
              {seller.points.map((point) => (
                <li key={point.text} data-good={point.good}>
                  {point.good ? <Check size={15} /> : <CircleAlert size={15} />}
                  <span>
                    <span className="sr-only">{point.good ? "Faz bem: " : "Falta: "}</span>
                    {point.text}
                  </span>
                </li>
              ))}
            </ul>
            {!!seller.style?.length && (
              <div className="rv-style">
                <h5>Jeito de conversar</h5>
                {seller.style.map((trait) => (
                  <p key={trait.title}>
                    <b>{trait.title}.</b> {trait.text} {trait.quote && <q>{trait.quote}</q>}
                  </p>
                ))}
              </div>
            )}
            <dl>
              <div>
                <dt>Avaliações</dt>
                <dd>{number(seller.conversations)}</dd>
              </div>
              <div>
                <dt>Vendas</dt>
                <dd>{number(seller.sales)}</dd>
              </div>
              <div>
                <dt>Vendido</dt>
                <dd>{seller.cents ? reais(seller.cents) : "–"}</dd>
              </div>
            </dl>
            {seller.name && seller.conversations < least && <small>Ainda não concorre: tem menos de {least} conversas. O jeito de conversar aqui é pista, não padrão.</small>}
          </li>
        ))}
      </ul>
    </article>
  );
}
