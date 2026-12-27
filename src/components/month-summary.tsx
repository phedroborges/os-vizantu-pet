"use client";

// O Relatório: o mês inteiro em uma página que o cliente entende sozinho.
// O detalhe de cada parte fica em Orgânico, Tráfego e Físico.

import { ArrowRight, Check, CircleAlert, Megaphone, Sprout, Store, Trophy, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ChannelMark } from "@/components/crm-icons";
import { Stars } from "@/components/service-review";
import { stars } from "@/lib/service/review";
import { ORGANIC, type MonthSummary as Summary, type SummaryNumber } from "@/lib/results/summary";
import type { ResultsPath } from "@/lib/results/month";

const ICONS: Record<Summary["path"][number]["id"], LucideIcon> = { organico: Sprout, trafego: Megaphone, fisico: Store };
const number = (value: number) => value.toLocaleString("pt-BR");
const plural = (value: number, one: string, many: string) => `${number(value)} ${value === 1 ? one : many}`;

const Numbers = ({ items }: { items: SummaryNumber[] }) => (
  <dl className="ms-numbers">
    {items.map((item) => (
      <div key={item.label}>
        <dt>{item.label}</dt>
        <dd>{item.value}</dd>
        <dd>{item.detail}</dd>
      </div>
    ))}
  </dl>
);

function Part({ id, title, about, open, children }: { id: Summary["path"][number]["id"]; title: string; about: string; open?: (path: ResultsPath) => void; children?: ReactNode }) {
  const Icon = ICONS[id];
  return (
    <section className="ms-part">
      <header>
        <Icon size={20} />
        <div>
          <h2>{title}</h2>
          <p>{about}</p>
        </div>
        {open && (
          <button type="button" className="rs-detail" onClick={() => open(id)}>
            Ver completo
            <ArrowRight size={16} />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

function Cover({ poster }: { poster?: string }) {
  const [failed, setFailed] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element
  return poster && !failed ? <img src={poster} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : <i><Megaphone size={18} /></i>;
}

const Shares = ({ items, good }: { items: { label: string; share: number }[]; good: boolean }) => (
  <ul className="ms-shares" data-good={good}>
    {items.map((item) => (
      <li key={item.label}>
        <span>
          {good ? <Check size={15} /> : <CircleAlert size={15} />}
          {item.label}
        </span>
        <b>{item.share}%</b>
        <i aria-hidden="true"><i style={{ width: `${item.share}%` }} /></i>
      </li>
    ))}
  </ul>
);

export function MonthSummary({ summary, open }: { summary: Summary; /** Leva à parte completa. */ open?: (path: ResultsPath) => void }) {
  const { traffic, store, team, quality } = summary;
  return (
    <div className="ms">
      <section className="ms-lead">
        <h2>O mês em resumo</h2>
        <p>{summary.headline}</p>
        <ol>
          {summary.path.map((step) => {
            const Icon = ICONS[step.id];
            return (
              <li key={step.id} data-empty={!step.value}>
                <h3><Icon size={17} />{step.name}</h3>
                <p>{step.role}</p>
                {step.value && <strong>{step.value}</strong>}
                <span>{step.label}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <Part id="organico" title="Orgânico" about={ORGANIC}>
        <p className="ms-empty">Instagram, Facebook e TikTok ainda não estão ligados. Os números entram aqui assim que as contas forem conectadas.</p>
      </Part>

      {traffic && (
        <Part id="trafego" title="Tráfego" about={traffic.about} open={open}>
          <Numbers items={traffic.numbers} />
          <div className="ms-pair">
            {traffic.channels.length > 0 && (
              <article>
                <h3>De onde vieram as conversas</h3>
                <ul className="ms-rows">
                  {traffic.channels.map((item) => (
                    <li key={item.id}>
                      <ChannelMark id={item.id} size={30} />
                      <div>
                        <b>{item.name}</b>
                        {item.sales && <span>{item.sales}</span>}
                      </div>
                      <div>
                        <b>{item.share}%</b>
                        <span>{plural(item.conversations, "conversa", "conversas")}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </article>
            )}
            {traffic.ads.length > 0 && (
              <article>
                <h3>Anúncios que mais trouxeram resultado</h3>
                <ul className="ms-rows ms-ads">
                  {traffic.ads.map((ad, index) => (
                    <li key={ad.name + index}>
                      <Cover key={ad.preview?.poster} poster={ad.preview?.poster} />
                      <div>
                        <b>{ad.name}</b>
                        <span>{ad.detail}</span>
                      </div>
                      <b>{ad.result}</b>
                    </li>
                  ))}
                </ul>
              </article>
            )}
          </div>
        </Part>
      )}

      {store && (
        <Part id="fisico" title="Físico" about={store.about} open={open}>
          <Numbers items={store.numbers} />
          <div className="ms-pair">
            {team && (
              <article>
                <h3>A equipe</h3>
                <ul className="ms-rows ms-team">
                  {team.people.map((item) => (
                    <li key={item.name}>
                      <div>
                        <b>{item.name}{item.best && <em><Trophy size={13} />Melhor do mês</em>}</b>
                        {item.good && <span>{item.good}</span>}
                      </div>
                      <div>
                        {item.grade === null ? <span>Poucas conversas para dar nota</span> : <b><Stars grade={item.grade} />{stars(item.grade).toLocaleString("pt-BR", { minimumFractionDigits: 1 })}</b>}
                        <span>{plural(item.sales, "venda", "vendas")}{item.sold !== "–" && ` · ${item.sold}`}</span>
                      </div>
                    </li>
                  ))}
                </ul>
                {team.unnamed && <p>{team.unnamed}</p>}
              </article>
            )}
            {quality && (
              <article>
                <h3>Qualidade do atendimento</h3>
                <div className="ms-grade">
                  <strong>{stars(quality.grade).toLocaleString("pt-BR", { minimumFractionDigits: 1 })}</strong>
                  <Stars grade={quality.grade} />
                  <p>{quality.about}</p>
                </div>
                {quality.good.length > 0 && <><h4>O que a equipe mais faz bem</h4><Shares good items={quality.good} /></>}
                {quality.gaps.length > 0 && <><h4>O que mais falta fazer</h4><Shares good={false} items={quality.gaps} /></>}
              </article>
            )}
            {quality && quality.lost.length > 0 && (
              <article>
                <h3>Por que a venda não saiu</h3>
                <p>Em {plural(quality.lostAll, "atendimento", "atendimentos")}, o cliente queria comprar e não fechou. Os maiores motivos:</p>
                <ol className="ms-lost">
                  {quality.lost.map((item) => (
                    <li key={item.label}><strong>{item.share}%</strong><span><b>{item.label}</b>{plural(item.count, "atendimento", "atendimentos")}</span></li>
                  ))}
                </ol>
                {quality.missing.length > 0 && <p><b>Mais pedidos que não tinha:</b> {quality.missing.join(", ")}.</p>}
              </article>
            )}
            {summary.next.length > 0 && (
              <article className="ms-next">
                <h3>O que fazer agora</h3>
                <ol>{summary.next.map((text) => <li key={text}>{text}</li>)}</ol>
              </article>
            )}
          </div>
        </Part>
      )}

      <footer className="ms-notes">{summary.notes.map((note) => <p key={note}>{note}</p>)}</footer>
    </div>
  );
}
