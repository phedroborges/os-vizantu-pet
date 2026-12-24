"use client";

// Linha do tempo do cliente, na vertical e em ordem: do ano em que ele entrou,
// passando pelo hoje, até o futuro, com o sonho no fim como destino. Cada ano
// aparece com animação conforme a pessoa rola. A regra de ordem mora em
// lib/timeline/model.ts (caminhoPorAno); aqui só desenha e edita.
//
// Mudança de rumo se registra com "Mudou", que cria o item novo e deixa o
// antigo como substituído — a tela mostra os dois, e a mudança fica visível.

import { SingleChoice, TaskDatePicker } from "./task-options";
import { InlineNotes } from "./project-controls";
import { useConfirm } from "./confirm-dialog";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";
import { Ellipsis, Check, Flag, Milestone, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, EmptyState, Tag, type Tone } from "@/components/vz";
import { VzLoading } from "@/components/vz/loading";
import { responseError } from "@/lib/request-error";
import {
  caminhoPorAno,
  dataNoCaminho,
  periodoEmTexto,
  parseTimelineInput,
  type TimelineInput,
  rotuloDaSituacao,
  rotuloDoTipo,
  TIMELINE_KINDS,
  type TimelineItem,
  type TimelineKind,
} from "@/lib/timeline/model";

type Dados = { hoje: string; itens: TimelineItem[] };

const TOM_DO_TIPO: Record<TimelineKind, Tone> = { sonho: "violet", objetivo: "blue", meta: "green", marco: "amber" };

const NOMES_DOS_MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** Une no mesmo card tudo o que começa no mesmo mês. Só a tela agrupa: cada item continua separado no banco. */
function porMes(itens: TimelineItem[]): { chave: string; itens: TimelineItem[] }[] {
  const meses: { chave: string; itens: TimelineItem[] }[] = [];
  for (const item of itens) {
    const chave = dataNoCaminho(item).slice(0, 7);
    const ultimo = meses[meses.length - 1];
    if (ultimo?.chave === chave) ultimo.itens.push(item);
    else meses.push({ chave, itens: [item] });
  }
  return meses;
}

const mesChave = (item: TimelineItem) => dataNoCaminho(item).slice(0, 7);
const dataBr = (data?: string) => (data ? `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}` : "");

export function ProjectTimelinePanel({
  projectId,
  projectName,
  canEdit,
  canDelete,
  initial,
  preview,
  overview,
}: {
  initial?: Dados;
  preview?: boolean;
  overview?: (data: Dados) => React.ReactNode;
  projectId: string;
  projectName: string;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [dados, setDados] = useState<Dados | null>(initial ?? null);
  const [mensagem, setMensagem] = useState("");
  const [draft, setDraft] = useState<TimelineItem | null>(null);

  const focusAfter = useRef("");
  const store = useRef(initial);

  const caminhoRef = useRef<HTMLDivElement>(null);

  const buscar = useCallback(async (): Promise<Dados | string> => {
    try {
      const response = await fetch(`/api/projects/${projectId}/timeline`);
      if (!response.ok) return await responseError(response, "carregar a linha do tempo");
      return await response.json();
    } catch {
      return "Não foi possível carregar a linha do tempo. Confira a conexão e recarregue.";
    }
  }, [projectId]);

  useEffect(() => {
    if (initial) return;
    let vivo = true;
    void buscar().then((resultado) => {
      if (!vivo) return;
      if (typeof resultado === "string") setMensagem(resultado);
      else {
        store.current = resultado;
        setDados(resultado);
      }
    });
    return () => {
      vivo = false;
    };
  }, [buscar, initial]);

  // Cada ano entra na tela conforme a pessoa rola até ele.
  useEffect(() => {
    const raiz = caminhoRef.current;
    if (!raiz) return;
    const blocos = Array.from(raiz.querySelectorAll<HTMLElement>(".timeline-reveal"));
    if (!("IntersectionObserver" in window)) {
      blocos.forEach((b) => b.classList.add("is-visible"));
      return;
    }
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const entrada of entradas)
          if (entrada.isIntersecting) {
            entrada.target.classList.add("is-visible");
            observador.unobserve(entrada.target);
          }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    blocos.forEach((b) => observador.observe(b));
    return () => observador.disconnect();
  }, [dados, draft]);

  useEffect(() => {
    const id = focusAfter.current;
    if (!id) return;
    const row = document.getElementById("hist-" + id);
    if (!row) return;
    focusAfter.current = "";
    row.closest(".timeline-reveal")?.classList.add("is-visible");
    row.scrollIntoView?.({ block: "nearest" });
    if (id === "draft") row.querySelector("textarea")?.focus({ preventScroll: true });
  }, [dados, draft]);

  function start(previous?: TimelineItem) {
    if (!dados) return;
    if (draft) {
      const el = document.getElementById("hist-draft");
      el?.scrollIntoView?.({ block: "nearest" });
      el?.querySelector("textarea")?.focus({ preventScroll: true });
      return;
    }
    focusAfter.current = "draft";
    setDraft({
      id: "draft",
      projectId,
      kind: previous?.kind ?? "marco",
      title: "",
      detail: "",
      status: "vigente",
      startsOn: previous ? previous.startsOn : dados.hoje,
      endsOn: previous?.endsOn,
      saidOn: dados.hoje,
      createdAt: dados.hoje,
      updatedAt: dados.hoje,
      replacedById: previous?.id,
    });
  }

  async function write(item: TimelineItem, patch: Partial<TimelineInput> | null) {
    const creating = item.id === "draft";
    const replaces = creating ? item.replacedById : undefined;
    const method = !patch ? "DELETE" : creating ? "POST" : "PATCH";
    const payload = patch ? parseTimelineInput(patch, !creating) : undefined;
    let saved: TimelineItem | undefined;
    if (preview) {
      if (payload) {
        const source = store.current?.itens.find((row) => row.id === item.id) ?? item;
        const changed = Object.fromEntries(Object.entries(payload).map(([key, value]) => [key, value ?? undefined]));
        saved = {
          ...source,
          ...changed,
          id: creating ? crypto.randomUUID() : item.id,
          updatedAt: new Date().toISOString(),
        };
        if (creating || payload.status === "vigente") delete saved.replacedById;
      }
    } else {
      const url =
        "/api/projects/" + projectId + "/timeline" + (creating ? "" : "?itemId=" + encodeURIComponent(item.id));
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: payload ? JSON.stringify({ ...payload, substitui: replaces }) : undefined,
      });
      if (!response.ok) throw new Error(await responseError(response, "salvar o registro"));
      if (payload) saved = { ...(await response.json()).item, createdByName: item.createdByName };
    }
    const current = store.current;
    if (!current) return;
    const itens = current.itens
      .filter((row) => patch || row.id !== item.id)
      .map((row) => {
        if (row.id === replaces && saved) return { ...row, status: "substituido" as const, replacedById: saved.id };
        return row.id === item.id && saved ? saved : row;
      });
    if (creating && saved) itens.push(saved);
    if (preview) sessionStorage.setItem("demo-history-" + projectId, JSON.stringify(itens));
    if (saved && (creating || mesChave(item) !== mesChave(saved))) focusAfter.current = saved.id;
    store.current = { ...current, itens };
    setDados(store.current);
    if (creating) setDraft(null);
    setMensagem("");
  }

  if (!dados)
    return (
      <Card>
        {mensagem ? (
          <p className="form-message" role="status">
            {mensagem}
          </p>
        ) : (
          <VzLoading label="Carregando a linha do tempo…" />
        )}
      </Card>
    );

  const porId = new Map(dados.itens.map((item) => [item.id, item]));
  const { anos, destino } = caminhoPorAno(
    draft && !draft.replacedById ? [...dados.itens, draft] : dados.itens,
    dados.hoje,
  );
  const vigentes = dados.itens.filter((item) => item.status === "vigente").length;

  const cartao = (item: TimelineItem) => {
    const creating = item.id === "draft";
    const previous = creating && item.replacedById ? porId.get(item.replacedById) : undefined;
    const replacement = !creating && item.replacedById ? porId.get(item.replacedById) : undefined;
    return (
      <TimelineEntry
        key={item.id}
        item={item}
        canEdit={canEdit}
        previous={previous}
        replacement={replacement}
        write={write}
        cancel={() => setDraft(null)}
        start={start}
        canDelete={canDelete && draft?.replacedById !== item.id}
      />
    );
  };
  const row = (item: TimelineItem) =>
    draft && draft.replacedById === item.id ? [cartao(item), cartao(draft)] : cartao(item);
  const mesDoAno = (mes: { chave: string; itens: TimelineItem[] }) => (
    <div className="timeline-month" key={mes.chave + (dataNoCaminho(mes.itens[0]) > dados.hoje ? "-future" : "")}>
      <h4 className="timeline-month__label">{NOMES_DOS_MESES[Number(mes.chave.slice(5, 7)) - 1]}</h4>
      {mes.itens.map(row)}
    </div>
  );

  return (
    <>
      {overview?.(dados)}
      <div className="timeline" id="historia">
        <Card className="timeline-head">
          <div className="project-section-head">
            <div>
              <h2>
                <Milestone size={14} /> Linha do tempo
              </h2>
              <p>
                {projectName} · {vigentes} {vigentes === 1 ? "registro vigente" : "registros vigentes"}
              </p>
            </div>
            {canEdit ? (
              <Button variant="primary" size="sm" onClick={() => start()}>
                <Plus size={14} /> Novo registro
              </Button>
            ) : null}
          </div>

          {mensagem ? (
            <p className="form-message" role="status">
              {mensagem}
            </p>
          ) : null}
        </Card>

        {anos.length > 1 && (
          <nav className="pc-years" aria-label="Ir para o ano">
            {anos.map((a) => (
              <a key={a.ano} data-current={a.temHoje} href={"#ano-" + a.ano}>
                {a.ano}
              </a>
            ))}
            {destino.length > 0 && <a href="#destino">Aonde quer chegar</a>}
          </nav>
        )}
        {!dados.itens.length && !draft ? (
          <Card>
            <EmptyState
              icon={<Milestone size={24} />}
              title="A linha do tempo ainda está vazia"
              description="Registre o sonho do cliente, o objetivo de agora e o que ele quer para os próximos meses. O Totó também preenche a partir das reuniões."
            />
          </Card>
        ) : null}

        {anos.length || destino.length ? (
          <div className="timeline-road" ref={caminhoRef}>
            {anos.map((ano) => (
              <section
                id={"ano-" + ano.ano}
                className={
                  ano.temHoje
                    ? "timeline-year is-current timeline-reveal"
                    : ano.ano > Number(dados.hoje.slice(0, 4))
                      ? "timeline-year is-future timeline-reveal"
                      : "timeline-year timeline-reveal"
                }
                key={ano.ano}
                aria-label={String(ano.ano)}
              >
                <h3 className="timeline-year__label">{ano.ano}</h3>
                <div className="timeline-year__items">
                  {porMes(ano.antesDeHoje).map(mesDoAno)}
                  {ano.temHoje ? (
                    <div className="timeline-today" role="separator" aria-label="Hoje">
                      <span>Hoje · {dataBr(dados.hoje)}</span>
                    </div>
                  ) : null}
                  {porMes(ano.depoisDeHoje).map(mesDoAno)}
                  {!ano.antesDeHoje.length && !ano.depoisDeHoje.length && !ano.temHoje ? (
                    <p className="timeline-year__empty">Nada registrado neste ano.</p>
                  ) : null}
                </div>
              </section>
            ))}
            {destino.length ? (
              <section id="destino" className="timeline-year is-destiny timeline-reveal" aria-label="Aonde quer chegar">
                <h3 className="timeline-year__label">
                  <Flag size={16} aria-hidden /> Aonde quer chegar
                </h3>
                <div className="timeline-year__items">
                  <div className="timeline-month">{destino.map(row)}</div>
                </div>
              </section>
            ) : null}
          </div>
        ) : null}

        {vigentes ? (
          <p className="dash-footnote">
            {vigentes} {vigentes === 1 ? "item valendo" : "itens valendo"}. Os agentes leem esta mesma linha do tempo.
          </p>
        ) : null}
      </div>
    </>
  );
}

type Patch = Partial<TimelineInput>;
type EntryProps = {
  item: TimelineItem;
  canEdit: boolean;
  previous?: TimelineItem;
  replacement?: TimelineItem;
  write: (item: TimelineItem, patch: Patch | null) => Promise<void>;
  cancel: () => void;
  start: (item: TimelineItem) => void;
  canDelete: boolean;
};
function TimelineEntry({ item, canEdit, previous, replacement, write, cancel, start, canDelete }: EntryProps) {
  const { confirm, ConfirmDialog } = useConfirm();
  const [action, setAction] = useState<string | null>(null);
  const creating = item.id === "draft";
  const [draft, edit] = useState(() => ({
    kind: item.kind,
    title: item.title,
    detail: item.detail,
    sourceLabel: item.sourceLabel ?? "",
    startsOn: item.startsOn ?? "",
    endsOn: item.endsOn ?? "",
    saidOn: item.saidOn ?? "",
  }));
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [saveFailed, setFailed] = useState(false);
  const changes = useRef<Patch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chain = useRef(Promise.resolve());
  const version = useRef(0);
  const busy = status === "saving";
  const disabled = creating && busy;
  function save(patch: Patch | null = {}) {
    clearTimeout(timer.current);
    if (patch) Object.assign(changes.current, patch);
    const data = creating ? draft : changes.current;
    if (patch && !Object.keys(data).length) return;
    if (patch && data.title !== undefined && !data.title.trim()) {
      setError("Dê um título ao registro.");
      setStatus("idle");
      return;
    }
    const revision = ++version.current;
    const update = patch ? { ...data } : null;
    changes.current = {};
    setStatus("saving");
    setError("");
    setFailed(false);
    chain.current = chain.current.then(async () => {
      try {
        await write(item, update);
        if (revision === version.current) setStatus("saved");
      } catch (err) {
        if (update) changes.current = { ...update, ...changes.current };
        setFailed(true);
        setStatus("idle");
        setError(err instanceof Error ? err.message : "Não foi possível salvar. Tente novamente.");
      }
    });
  }
  function change<K extends keyof typeof draft>(key: K, value: (typeof draft)[K], immediate = false) {
    const next = { ...draft, [key]: value };
    if (next.startsOn && next.endsOn && next.endsOn < next.startsOn) {
      setError("Escolha um término a partir da data de início.");
      return;
    }
    edit(next);
    setError("");
    if (creating) return;
    changes.current[key] = value;
    clearTimeout(timer.current);
    if (immediate) save();
    else {
      setStatus("idle");
      timer.current = setTimeout(() => save(), 700);
    }
  }
  function textField(key: "title" | "detail" | "sourceLabel", label: string, placeholder: string, maxLength: number) {
    return (
      <div className={"mg-field hist-" + key}>
        <InlineNotes
          aria-label={label}
          maxLength={maxLength}
          placeholder={placeholder}
          value={draft[key]}
          disabled={disabled}
          onChange={(e) => change(key, e.target.value)}
          onBlur={() => {
            if (!creating) save();
          }}
        />
      </div>
    );
  }
  function date(key: "startsOn" | "endsOn" | "saidOn", label: string, fallback: string) {
    return (
      <TaskDatePicker
        key={key}
        title={label}
        className="hist-date"
        value={draft[key]}
        onChange={(v) => change(key, v, true)}
      >
        {draft[key] ? label + " " + dataBr(draft[key]) : fallback}
      </TaskDatePicker>
    );
  }
  const kind = <Tag tone={TOM_DO_TIPO[draft.kind]}>{rotuloDoTipo(draft.kind)}</Tag>;
  return (
    <article
      id={"hist-" + item.id}
      className={"timeline-item hist-entry" + (item.status === "vigente" ? "" : " is-past")}
      data-new={creating}
    >
      {previous && (
        <p className="timeline-item__replaced">
          <RefreshCw size={14} />
          Substitui “{previous.title}” e mantém o registro anterior no histórico.
        </p>
      )}
      <div className="timeline-item__top">
        {canEdit ? (
          <>
            <SingleChoice
              title="Tipo de registro"
              buttonClass="hist-kind"
              value={draft.kind}
              disabled={disabled}
              options={() => TIMELINE_KINDS.map((k) => ({ id: k.value, label: k.label, hint: k.hint }))}
              choose={(v) => change("kind", v as TimelineKind, true)}
            >
              {kind}
            </SingleChoice>
            {date("startsOn", draft.kind === "marco" ? "Em" : "Desde", "Definir início")}
            {date("endsOn", "Até", "+ Término")}
          </>
        ) : (
          <>
            {kind}
            <span className="timeline-item__period">{periodoEmTexto(item)}</span>
          </>
        )}
        {item.status !== "vigente" && (
          <Tag tone={item.status === "alcancado" ? "green" : "slate"} outline>
            {rotuloDaSituacao(item.status)}
          </Tag>
        )}
      </div>
      {canEdit ? (
        <>
          {textField("title", "Título do registro", "Título do registro", 300)}
          {textField("detail", "Detalhe do registro", "Adicionar detalhes…", 4000)}
        </>
      ) : (
        <>
          <h4>{item.title}</h4>
          {item.detail && <p>{item.detail}</p>}
        </>
      )}
      {replacement && (
        <p className="timeline-item__replaced">
          <RefreshCw size={12} />
          Mudou para {replacement.title}
        </p>
      )}
      {canEdit ? (
        <div className="hist-origin">
          {date("saidOn", "Dito em", "+ Data da conversa")}
          {textField("sourceLabel", "Origem do registro", "Adicionar origem…", 200)}
          {item.createdByName && <small>por {item.createdByName}</small>}
          {!creating && <small role="status">{busy ? "Salvando…" : status === "saved" ? "Salvo" : ""}</small>}
        </div>
      ) : (
        <small className="timeline-item__origin">
          {[item.saidOn && "Dito em " + dataBr(item.saidOn), item.sourceLabel, item.createdByName]
            .filter(Boolean)
            .join(" · ")}
        </small>
      )}
      {error && (
        <p role="alert" className="pc-danger">
          {error} {saveFailed && !creating && <button onClick={() => save()}>Tentar de novo</button>}
        </p>
      )}
      {ConfirmDialog}
      {canEdit && !creating && (
        <Popover open={action === item.id} onOpenChange={(next) => setAction(next ? item.id : null)}>
          <PopoverTrigger className="mg-history-trigger" aria-label={"Opções de " + item.title}>
            <Ellipsis size={19} />
          </PopoverTrigger>
          <PopoverContent align="end" className="mg-history-menu choice-popup" finalFocus={false}>
            <div
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("button")) setAction(null);
              }}
            >
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  document
                    .getElementById("hist-" + item.id)
                    ?.querySelector("textarea")
                    ?.focus({ preventScroll: true })
                }
              >
                <Pencil size={13} />
                Editar
              </Button>
              {item.status === "vigente" ? (
                <>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => start(item)}>
                    <RefreshCw size={13} />
                    Mudou
                  </Button>
                  {(item.kind === "objetivo" || item.kind === "meta") && (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => save({ status: "alcancado" })}>
                      <Check size={13} />
                      Alcançado
                    </Button>
                  )}
                </>
              ) : (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => save({ status: "vigente" })}>
                  Voltar a valer
                </Button>
              )}
              {canDelete && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: "Apagar registro?",
                        message: "Para registrar uma mudança de rumo e manter o histórico, escolha Mudou.",
                        danger: true,
                        confirmLabel: "Apagar",
                      })
                    )
                      save(null);
                  }}
                >
                  <Trash2 size={13} />
                  Apagar
                </Button>
              )}
            </div>
          </PopoverContent>
        </Popover>
      )}
      {creating && (
        <div className="mg-tools">
          <button className="pc-manage" disabled={busy} onClick={cancel}>
            Cancelar
          </button>
          <button className="os-new" disabled={busy} onClick={() => save()}>
            {busy ? "Salvando…" : "Salvar registro"}
          </button>
        </div>
      )}
    </article>
  );
}
