"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Download, Search, X } from "lucide-react";
import type { EvidenceCase, EvidenceLine, EvidenceSummary } from "@/lib/service/evidence";
import { normalizeText, topics } from "@/lib/service/evidence";
import { Picker } from "./vz/picker";

type Entry = Omit<EvidenceCase, "lines">;
const titles = {
  team: "A equipe",
  criteria: "O que foi feito e o que não foi",
  loss: "Por que a venda não saiu",
  issues: "Atenção com a equipe",
  missing: "Produtos em falta",
  consult: "Consultas pelo WhatsApp",
  category: "Procura por categoria",
  sales: "Conferência de vendas",
  praise: "Critérios cumpridos",
};
type Topic = keyof typeof titles;
type Filter = { topic: Topic; value?: string; seller?: string };
const Open = createContext<((filter: Filter) => void) | null>(null);
/** De onde as provas são lidas. Na prévia, do computador. */
const LOCAL = "/design-system/os/provas";
const unknown = "Sem apresentação";
export function ProofLink({ topic, value, seller, children }: Filter & { children?: ReactNode }) {
  const show = useContext(Open);
  if (!show) return null;
  return (
    <button
      className="ev-open"
      type="button"
      aria-label={"Ver provas · " + (seller || value || titles[topic])}
      onClick={() => show({ topic, value, seller })}
    >
      {children ?? "Ver provas"}
      <ArrowUpRight size={16} />
    </button>
  );
}

export function EvidenceProvider({ summary, source = LOCAL, children }: { summary?: EvidenceSummary; source?: string; children: ReactNode }) {
  const [filter, setFilter] = useState<Filter>();
  return (
    <Open.Provider value={summary ? setFilter : null}>
      {children}
      {filter && summary && <EvidenceDialog initial={filter} summary={summary} source={source} close={() => setFilter(undefined)} />}
    </Open.Provider>
  );
}

const offered = "Pagamento sem venda identificada";
const divergent = "Venda sem marca no Tintim";
function tags(c: Entry, topic: Topic) {
  switch (topic) {
    case "team":
      return Object.keys(c.criteria).length ? [c.seller ?? unknown] : [];
    case "criteria":
      return Object.entries(c.criteria).map(([label, done]) => (done ? "Feito · " : "Faltou · ") + label);
    case "loss":
      return c.lost ? [c.lost] : [];
    case "issues":
      return c.issues;
    case "missing":
      return c.missing;
    case "consult":
      return c.consult ? ["Orientação no WhatsApp"] : [];
    case "category":
      return c.categories;
    case "sales":
      return c.sold ? [c.marked ? "Venda com marca no Tintim" : divergent] : c.payment ? [offered] : [];
    case "praise":
      return Object.entries(c.criteria)
        .filter(([, ok]) => ok)
        .map(([label]) => label);
  }
}
const date = (at: string) => at.slice(8, 10) + "/" + at.slice(5, 7) + " · " + at.slice(11);
const headers = { "x-vizantu": "provas" };
function useLocal<T>(url: string) {
  const [state, set] = useState<{ url: string; data?: T; error?: boolean }>();
  const [retry, again] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(url, { signal: ctl.signal, headers, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!ctl.signal.aborted) set({ url, data });
      })
      .catch(() => {
        if (!ctl.signal.aborted) set({ url, error: true });
      });
    return () => ctl.abort();
  }, [url, retry]);
  return {
    data: state?.url === url ? state.data : undefined,
    waiting:
      state?.url === url && state.error ? (
        <p role="alert">
          Não foi possível abrir as provas.{" "}
          <button
            onClick={() => {
              set(undefined);
              again(retry + 1);
            }}
          >
            Tentar novamente
          </button>
        </p>
      ) : (
        <p role="status">Carregando conversas…</p>
      ),
  };
}
function Messages({ url, category, payment }: { url: string; category?: string; payment?: boolean }) {
  const { data, waiting } = useLocal<EvidenceLine[]>(url);
  const focus = data?.findIndex((l) =>
    category ? !l.store && topics(l.text).includes(category) : payment && l.payment,
  );
  const scroll = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = scroll.current;
    if (!list) return;
    const el = list.querySelector<HTMLElement>("[data-signal=true]");
    list.scrollTop = el ? Math.max(0, el.offsetTop - list.clientHeight * 0.42) : 0;
  }, [focus]);
  return data ? (
    <ol ref={scroll} className="ev-chat">
      {data.map((line, i) => (
        <li key={i} data-signal={i === focus} data-store={line.store}>
          <small>
            {line.store ? "Loja" : "Cliente"} · {date(line.at)}
          </small>
          <div>{line.text}</div>
        </li>
      ))}
    </ol>
  ) : (
    waiting
  );
}
type Decision = "separar" | "descartar";
type Review = Record<string, Decision>;
function EvidenceDialog({ initial, summary, source, close }: { initial: Filter; summary: EvidenceSummary; source: string; close: () => void }) {
  const { topic } = initial;
  const sales = topic === "sales";
  const ref = useRef<HTMLDialogElement>(null);
  const base = source + "?" + new URLSearchParams({ mes: summary.month, leitura: summary.readAt });
  const { data, waiting } = useLocal<Entry[]>(base);
  const [selected, select] = useState(initial.value ?? "");
  const [seller, choose] = useState(initial.seller ?? "");
  const [search, query] = useState("");
  const [at, move] = useState(0);
  const key = "vizantu:revisao:" + base;
  const [decisions, setDecisions] = useState<Review>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "{}") ?? {};
    } catch {
      return {};
    }
  });
  const [error, setError] = useState("");
  const [status, filterStatus] = useState("");
  useEffect(() => {
    const el = ref.current!;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow = was;
    };
  }, []);
  const entries = (data ?? [])
    .map((item) => ({ item, labels: tags(item, topic) }))
    .filter((x) => x.labels.length)
    .sort((a, b) => b.item.at.localeCompare(a.item.at));
  const options = (values: string[], placeholder: string) => [
    { value: "", label: placeholder },
    ...Array.from(new Set(values))
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .map((value) => ({ value, label: value })),
  ];
  const matches = entries.filter(
    ({ item: c, labels }) =>
      (!selected || labels.includes(selected)) &&
      (!seller || (c.seller ?? unknown) === seller) &&
      (!status || (decisions[c.id] ?? (c.marked ? "marcado" : "pendente")) === status) &&
      normalizeText([c.contact, date(c.at), c.seller, ...labels, ...c.categories, c.payment].join(" ")).includes(
        normalizeText(search.trim()),
      ),
  );
  const index = Math.max(0, Math.min(at, matches.length - 1));
  const active = matches[index];
  const c = active?.item;
  const page = Math.floor(index / 20) * 20;
  const available = entries.filter(({ item }) => decisions[item.id] === "separar" && !item.marked);
  function mark(id: string, action: Decision) {
    const next = { ...decisions };
    if (next[id] === action) delete next[id];
    else next[id] = action;
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setDecisions(next);
      setError("");
    } catch {
      setError("Não foi possível salvar a revisão neste computador.");
    }
  }
  async function exportList() {
    try {
      const r = await fetch(base, {
        method: "POST",
        headers,
        body: JSON.stringify(available.map(({ item }) => item.id)),
      });
      if (!r.ok) throw Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = "conferencia-tintim-" + summary.month + ".csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setError("");
    } catch {
      setError("Não foi possível gerar o arquivo. Tente novamente.");
    }
  }
  return (
    <dialog
      ref={ref}
      className="ev-dialog"
      aria-labelledby="ev-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="ev-layout">
        <header>
          <div>
            <small>PROVAS · {summary.month.split("-").reverse().join("/")}</small>
            <h2 id="ev-title">{titles[topic]}</h2>
          </div>
          <button onClick={close} aria-label="Fechar provas">
            <X size={21} />
          </button>
        </header>
        {!data ? (
          waiting
        ) : (
          <>
            <div className="ev-filters">
              <label>
                <Search size={16} />
                <input
                  type="search"
                  aria-label="Buscar nas provas"
                  placeholder="Buscar data, pessoa ou assunto"
                  value={search}
                  onChange={(e) => {
                    query(e.target.value);
                    move(0);
                  }}
                />
              </label>
              {topic !== "team" && topic !== "consult" && (
                <Picker
                  value={selected}
                  options={options(
                    entries.flatMap((e) => e.labels),
                    "Todos os assuntos",
                  )}
                  onChange={(v) => {
                    select(v);
                    move(0);
                  }}
                />
              )}
              <Picker
                value={seller}
                options={options(
                  entries.map((e) => e.item.seller ?? unknown),
                  "Toda a equipe",
                )}
                onChange={(v) => {
                  choose(v);
                  move(0);
                }}
              />
              {sales && (
                <Picker
                  value={status}
                  options={[
                    { value: "", label: "Todas as revisões" },
                    { value: "pendente", label: "Pendentes" },
                    { value: "separar", label: "Separadas" },
                    { value: "descartar", label: "Descartadas" },
                  ]}
                  onChange={(v) => {
                    filterStatus(v);
                    move(0);
                  }}
                />
              )}
            </div>
            <div className="ev-strip">
              <span>
                {new Set(matches.map((m) => m.item.contact)).size} conversas · {matches.length} atendimentos com
                registro vinculado
              </span>
              {sales && (
                <button className="ev-open" disabled={!available.length} onClick={exportList}>
                  <Download size={15} />
                  Baixar seleção ({available.length})
                </button>
              )}
            </div>
            {error && <p role="alert">{error}</p>}
            {c ? (
              <div className="ev-columns">
                <aside>
                  <div key={page + ":" + search + ":" + selected + ":" + seller}>
                    {matches.slice(page, page + 20).map(({ item, labels }, i) => (
                      <button key={item.id} aria-current={index === page + i} onClick={() => move(page + i)}>
                        <small>
                          {date(item.at)} · {item.contact.toUpperCase()}
                        </small>
                        <strong>{item.seller ?? "Atendente não identificado"}</strong>
                        <span>
                          {topic === "team"
                            ? item.sold
                              ? "Com venda"
                              : "Sem venda identificada"
                            : selected || labels[0]}
                        </span>
                        {sales && decisions[item.id] && (
                          <b>{decisions[item.id] === "separar" ? "Separada" : "Descartada"}</b>
                        )}
                      </button>
                    ))}
                  </div>
                  <footer>
                    <button aria-label="Página anterior" disabled={!page} onClick={() => move(page - 20)}>
                      <ChevronLeft />
                    </button>
                    {page + 1}–{Math.min(page + 20, matches.length)} de {matches.length}
                    <button
                      aria-label="Próxima página"
                      disabled={page + 20 >= matches.length}
                      onClick={() => move(page + 20)}
                    >
                      <ChevronRight />
                    </button>
                  </footer>
                </aside>
                <section className="ev-reading">
                  <div className="ev-meta">
                    <strong>{c.seller ? "Atendente · " + c.seller : "Atendente não identificado"}</strong>
                    <span>
                      {date(c.at)} · {c.contact.toUpperCase()}
                    </span>
                    <p>
                      {c.sold ? "Venda identificada" : "Sem venda identificada"} ·{" "}
                      {c.marked ? "Contato marcado no Tintim" : "Contato sem marca de compra"}
                      {c.payment ? " · " + c.payment : ""}
                    </p>
                    {topic !== "team" && <b>{selected || active.labels.join(" · ")}</b>}
                    {topic === "team" && (
                      <details>
                        <summary>Critérios avaliados</summary>
                        {Object.entries(c.criteria).map(([k, v]) => (
                          <p key={k}>
                            {v ? "Feito" : "Faltou"} · {k}
                          </p>
                        ))}
                      </details>
                    )}
                  </div>
                  <Messages
                    category={topic === "category" ? selected : undefined}
                    payment={sales}
                    key={c.id}
                    url={base + "&caso=" + encodeURIComponent(c.id)}
                  />
                  {sales && (
                    <div className="ev-decide">
                      {!c.marked ? (
                        <button aria-pressed={decisions[c.id] === "separar"} onClick={() => mark(c.id, "separar")}>
                          Separar para conferência
                        </button>
                      ) : (
                        <span>Já marcado no Tintim. Fora da exportação.</span>
                      )}
                      <button aria-pressed={decisions[c.id] === "descartar"} onClick={() => mark(c.id, "descartar")}>
                        Descartar
                      </button>
                    </div>
                  )}
                </section>
              </div>
            ) : (
              <p>Nenhum registro vinculado a esses filtros. Experimente outro assunto ou atendente.</p>
            )}
            <small>
              {sales
                ? "Revisão salva neste navegador. A seleção gera um CSV por contato e não muda o Tintim nem o faturamento."
                : "Trechos da leitura local com ocultação automática de dados. Confira antes de apresentar. A lista inclui apenas casos vinculados à análise."}
            </small>
          </>
        )}
      </div>
    </dialog>
  );
}

export function EvidenceOverview({ summary: s }: { summary: EvidenceSummary }) {
  return (
    <div className="ev-overview">
      <article>
        <header>
          <h3>O que os clientes procuram</h3>
          <ProofLink topic="category" />
        </header>
        <p>
          Em {s.identified} de {s.conversations} conversas identificamos ao menos um tema. Cada conversa conta uma vez
          por categoria.
        </p>
        <ul className="rv-key ev-key">
          <li data-done="true">Compraram</li>
          <li>Só procuraram</li>
        </ul>
        {s.categories.map(({ label, count, sold = 0 }) => (
          <div className="ev-category" key={label}>
            <ProofLink topic="category" value={label}>
              {label}
            </ProofLink>
            <span>
              <i data-sold="true" style={{ width: (100 * sold) / Math.max(1, s.categories[0].count) + "%" }} />
              <i style={{ width: (100 * (count - sold)) / Math.max(1, s.categories[0].count) + "%" }} />
            </span>
            <b>
              {sold} de {count}
              <small>{count ? Math.round((100 * sold) / count) : 0}% compraram</small>
            </b>
          </div>
        ))}
        <small>
          A compra é do mesmo atendimento em que o tema apareceu, e quem levou de duas categorias conta nas duas.
          Indícios no texto do cliente e consultas sinalizadas na avaliação. Áudios e fotos sem transcrição ficam fora.{" "}
          {s.conversations - s.identified} sem tema reconhecido.
        </small>
      </article>
      <article>
        <header>
          <h3>Conferência com o Tintim</h3>
          <ProofLink topic="sales" />
        </header>
        <p>
          O Tintim marca o contato. Uma pessoa pode ter feito vários pedidos. Os números abaixo refletem o dia da
          leitura.
        </p>
        <div className="ev-check">
          <strong>{s.unmarked}</strong>
          <div>
            <b>Vendas em {s.leads} contatos sem marca de compra</b>
            <ProofLink topic="sales" value={divergent}>
              Conferir vendas
            </ProofLink>
          </div>
        </div>
        <div className="ev-check">
          <strong>{s.payments}</strong>
          <div>
            <b>Atendimentos com sinal de pagamento sem venda identificada</b>
            <ProofLink topic="sales" value={offered}>
              Revisar pagamentos
            </ProofLink>
          </div>
        </div>
        <small>
          Pagamento enviado conta como venda. Aqui ficam só os casos em que o cliente desistiu, pagou conta antiga ou a
          venda já aparece em outra conversa. O CSV reúne apenas os contatos selecionados sem marca de compra.
        </small>
      </article>
    </div>
  );
}
