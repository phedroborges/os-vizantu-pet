"use client";

// A base de conhecimento: o que qualquer IA lê antes de criar para um cliente.
// As regras e o texto que ela recebe moram em lib/knowledge/model.

import { ArrowLeft, Check, ChevronRight, ExternalLink, Pencil, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Avatar } from "@/components/avatar";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { LiveMarkdownEditor } from "@/components/live-markdown-editor";
import { DocText } from "@/components/doc-text";
import { ProjectSelect } from "@/components/project-choice";
import { CompletionMark, InlineNotes } from "@/components/project-controls";
import { SaveState, type Ask, type SettingsStart } from "@/components/settings-view";
import { foldText } from "@/components/task-options";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { VzLoading } from "@/components/vz/loading";
import { Switch } from "@/components/whatsapp-parts";
import { AREAS, topicOf, TOPICS, type Brief, type KnowledgeArea, type Learning } from "@/lib/knowledge/model";
import type { ClientKnowledge, KnowledgeClient, KnowledgeData } from "@/lib/knowledge/view";
import { jsonBody } from "@/lib/send-request";
import { rotuloDoTipo } from "@/lib/timeline/model";
import type { KnowledgeDoc } from "@/lib/types";
import { useAutosave } from "@/lib/use-autosave";

type Place = Omit<SettingsStart, "aba">;
type Editing = { learning?: Learning; where?: string };
type Tools = {
  data: KnowledgeData;
  ask: Ask;
  go: (where: Place) => void;
  reload: () => Promise<void>;
  teach: (editing: Editing) => void;
  decide: (learning: Learning, status: "valendo" | "recusado") => Promise<void>;
  remove: (learning: Learning) => Promise<void>;
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function KnowledgeBase({ place, go, ask, base }: { place: Place; go: (where: Place) => void; ask: Ask; base: string }) {
  const [data, setData] = useState<KnowledgeData>();
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Editing>();
  const { confirm, ConfirmDialog } = useConfirm();

  const reload = useCallback(async () => {
    const result = await ask<KnowledgeData>("/api/knowledge", "abrir a base");
    setError(result.error);
    if (result.data) setData(result.data);
  }, [ask]);
  useEffect(() => {
    // O resultado chega depois; nada muda na tela de forma síncrona.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  if (!data) return error ? <div className="rl-alert" role="alert"><span>{error}</span><button type="button" onClick={() => void reload()}>Tentar de novo</button></div> : <VzLoading label="Abrindo a base…" />;

  const tools: Tools = {
    data, ask, go, reload, teach: setEditing,
    async decide(learning, status) {
      const { error: problem } = await ask(`/api/knowledge/learnings/${encodeURIComponent(learning.id)}`, status === "valendo" ? "aprovar" : "recusar", jsonBody("PATCH", { status }));
      if (problem) return setError(problem);
      await reload();
    },
    async remove(learning) {
      const mine = learning.status === "pendente";
      if (!(await confirm({ title: mine ? "Retirar a sugestão?" : "Tirar da base?", message: `“${learning.text}” ${mine ? "sai da fila." : "deixa de valer para a equipe e para as IAs."}`, confirmLabel: mine ? "Retirar" : "Tirar da base", danger: true }))) return;
      const { error: problem } = await ask(`/api/knowledge/learnings/${encodeURIComponent(learning.id)}`, "tirar da base", { method: "DELETE" });
      if (problem) return setError(problem);
      await reload();
    },
  };
  const doc = data.docs.find((item) => item.id === place.doc);
  const client = data.clients.find((item) => item.id === place.cliente);
  return (
    <>
      {error ? <div className="rl-alert" role="alert"><span>{error}</span><button type="button" onClick={() => void reload()}>Atualizar</button></div> : null}
      {place.ver === "ia" ? <WhatAiGets key={place.cliente} tools={tools} client={client} /> : doc ? <DocPage key={doc.id} doc={doc} tools={tools} /> : client ? <ClientPage key={client.id} client={client} tools={tools} base={base} /> : <Home tools={tools} />}
      {editing ? <TeachDialog editing={editing} tools={tools} close={() => setEditing(undefined)} /> : null}
      {ConfirmDialog}
    </>
  );
}

const Back = ({ go, label = "Base de conhecimento", to = {} }: { go: Tools["go"]; label?: string; to?: Place }) => <button type="button" className="pc-back" onClick={() => go(to)}><ArrowLeft size={16} /> {label}</button>;
const placeOf = (learning: Learning, data: KnowledgeData) => (learning.projectId ? data.clients.find((client) => client.id === learning.projectId)?.name ?? "Cliente" : AREAS.find((area) => area.value === learning.area)?.label ?? "");

function Home({ tools }: { tools: Tools }) {
  const { data, go, teach } = tools;
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState<string>();
  const words = foldText(query);
  const pending = data.learnings.filter((item) => item.status === "pendente");
  return (
    <>
      <div className="pl-line pl-filters">
        <label className="pl-search sv-search">
          <Search size={16} />
          <input type="search" placeholder="Buscar na base" aria-label="Buscar na base" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query ? <button type="button" aria-label="Limpar busca" onClick={() => setQuery("")}><X size={14} /></button> : null}
        </label>
        <div className="pl-actions">
          <button type="button" className="pc-manage" onClick={() => go({ ver: "ia" })}><Sparkles size={16} /> Ver o que a IA recebe</button>
          <button type="button" className="os-new" onClick={() => teach({})}><Plus size={17} /> {data.canEdit ? "Ensinar algo" : "Sugerir algo"}</button>
        </div>
      </div>
      {words ? <Found words={words} tools={tools} /> : (
        <>
          {pending.length ? <Review pending={pending} tools={tools} /> : null}
          <div className="st-areas">
            {AREAS.map((area) => <Area key={area.value} area={area.value} tools={tools} write={setCreating} />)}
          </div>
          <Clients tools={tools} />
        </>
      )}
      {creating ? <NewDoc topic={creating} tools={tools} close={() => setCreating(undefined)} /> : null}
    </>
  );
}

function Review({ pending, tools }: { pending: Learning[]; tools: Tools }) {
  const { data, decide, remove, teach } = tools;
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const shown = all ? pending : pending.slice(0, pending.length === 6 ? 6 : 5);
  async function run(learning: Learning, status: "valendo" | "recusado") {
    setBusy(learning.id);
    await decide(learning, status);
    setBusy("");
  }
  return (
    <section className="pl-surface st-review">
      <header className="st-head"><div><h2>{data.canEdit ? "Para você revisar" : "Esperando aprovação"}</h2><p>{data.canEdit ? "Só passa a valer para a equipe e para as IAs depois do seu sim." : "O dono da conta revisa antes de valer."}</p></div><span className="rl-tag" data-tone="amber">{pending.length}</span></header>
      {shown.map((learning) => {
        const client = data.clients.find((item) => item.id === learning.projectId);
        return (
          <article key={learning.id} aria-busy={busy === learning.id}>
            {client ? <Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={38} /> : <span className="st-mark"><Sparkles size={17} /></span>}
            <div><strong>{learning.text}</strong><small>{[placeOf(learning, data), learning.origin].filter(Boolean).join(" · ")}</small></div>
            <div className="pl-actions">
              {data.canEdit ? (
                <>
                  <button type="button" className="pl-text" disabled={Boolean(busy)} onClick={() => void run(learning, "recusado")}>Recusar</button>
                  <button type="button" className="pl-text" disabled={Boolean(busy)} onClick={() => teach({ learning })}>Editar</button>
                  <button type="button" className="pc-manage st-yes" disabled={Boolean(busy)} onClick={() => void run(learning, "valendo")}><Check size={16} /> Aprovar</button>
                </>
              ) : <button type="button" className="pl-text" onClick={() => void remove(learning)}>Retirar</button>}
            </div>
          </article>
        );
      })}
      {pending.length > shown.length ? <button type="button" className="rl-more" onClick={() => setAll(true)}>Ver mais {pending.length - shown.length}</button> : null}
    </section>
  );
}

function Learned({ items, tools, empty }: { items: Learning[]; tools: Tools; empty?: string }) {
  if (!items.length) return empty ? <p className="st-note">{empty}</p> : null;
  return (
    <ul className="st-learned">
      {items.map((item) => (
        <li key={item.id}>
          <CompletionMark done filled />
          <span>{item.text}{item.origin ? <small>{item.origin}</small> : null}</span>
          {tools.data.canEdit ? <><button type="button" className="rl-icon" aria-label={`Editar: ${item.text}`} onClick={() => tools.teach({ learning: item })}><Pencil size={15} /></button><button type="button" className="rl-icon" data-danger aria-label={`Tirar da base: ${item.text}`} onClick={() => void tools.remove(item)}><Trash2 size={15} /></button></> : null}
        </li>
      ))}
    </ul>
  );
}

function Area({ area, tools, write }: { area: KnowledgeArea; tools: Tools; write: (topic: string) => void }) {
  const { data, go } = tools;
  const { label, hint } = AREAS.find((item) => item.value === area)!;
  const learned = data.learnings.filter((item) => item.area === area && item.status === "valendo");
  return (
    <section className="pl-surface st-area">
      <header className="st-head"><div><h2>{label}</h2><p>{hint}</p></div></header>
      {TOPICS.filter((topic) => topic.area === area).map((topic) => {
        const docs = data.docs.filter((doc) => doc.topic === topic.value);
        return (
          <div className="st-topic" key={topic.value}>
            <div><h3>{topic.label}{data.canEdit && docs.length ? <button type="button" className="rl-icon" aria-label={`Outro documento de ${topic.label}`} title="Outro documento" onClick={() => write(topic.value)}><Plus size={15} /></button> : null}</h3><small>{topic.hint}</small></div>
            <div>
              {docs.map((doc) => (
                <button type="button" className="st-doc" key={doc.id} onClick={() => go({ doc: doc.id })}><span>{doc.title}</span>{doc.shared ? null : <span className="rl-tag" data-tone="amber">Só você</span>}{doc.content.trim() ? null : <span className="rl-tag">Vazio</span>}<ChevronRight size={16} /></button>
              ))}
              {docs.length ? null : data.canEdit ? <button type="button" className="pl-text" onClick={() => write(topic.value)}><Plus size={15} /> Escrever</button> : <small>Ainda não foi escrito.</small>}
            </div>
          </div>
        );
      })}
      {learned.length ? <div className="st-learned-block"><h3>O que já aprendemos</h3><Learned items={learned} tools={tools} /></div> : null}
    </section>
  );
}

function Clients({ tools }: { tools: Tools }) {
  const { data, go } = tools;
  return (
    <section className="st-clients">
      <header className="st-head"><div><h2>Clientes</h2><p>Ninguém escreve de novo: vem do guia, da linha do tempo e do que foi aprovado.</p></div></header>
      {data.clients.length ? (
        <div className="pl-surface">
          <div className="pl-grid pl-head st-client"><span>Cliente</span><span>O que sabemos</span><span>Aprendizados</span><span /></div>
          {data.clients.map((client) => <ClientRow key={client.id} client={client} learned={data.learnings.filter((item) => item.projectId === client.id && item.status === "valendo").length} open={() => go({ cliente: client.id })} />)}
        </div>
      ) : <div className="rl-empty pl-surface"><h2>Nenhum cliente ainda</h2><p>Quando um projeto for criado, o que você souber dele aparece aqui.</p></div>}
    </section>
  );
}

function ClientRow({ client, learned, open }: { client: KnowledgeClient; learned: number; open: () => void }) {
  return (
    <button type="button" className="pl-grid pl-entry st-client" onClick={open}>
      <span className="pl-person"><Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={38} /><span><strong>{client.name}</strong></span></span>
      <span className="st-known"><span className="st-bar"><i style={{ width: `${(client.answered / client.total) * 100}%` }} /></span><small>{client.answered} de {client.total} respostas</small></span>
      <span className="cm-cell">{learned ? plural(learned, "aprendizado", "aprendizados") : <small>Nenhum ainda</small>}</span>
      <ChevronRight size={17} />
    </button>
  );
}

function Found({ words, tools }: { words: string; tools: Tools }) {
  const { data, go } = tools;
  const has = (text: string) => foldText(text).includes(words);
  const docs = data.docs.filter((doc) => has(`${doc.title} ${doc.content} ${topicOf(doc.topic).label}`));
  const learned = data.learnings.filter((item) => item.status === "valendo" && has(`${item.text} ${placeOf(item, data)}`));
  const clients = data.clients.filter((client) => has(client.name));
  if (!docs.length && !learned.length && !clients.length) return <div className="rl-empty pl-surface"><h2>Nada na base sobre isso</h2><p>Se vale para as próximas vezes, guarde agora.</p><button type="button" className="pc-manage" onClick={() => tools.teach({})}><Plus size={16} /> {data.canEdit ? "Ensinar algo" : "Sugerir algo"}</button></div>;
  return (
    <div className="pl-surface st-found">
      {clients.map((client) => <button type="button" key={client.id} onClick={() => go({ cliente: client.id })}><Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={30} /><span><strong>{client.name}</strong><small>Cliente</small></span><ChevronRight size={16} /></button>)}
      {docs.map((doc) => <button type="button" key={doc.id} onClick={() => go({ doc: doc.id })}><span><strong>{doc.title}</strong><small>{topicOf(doc.topic).label}</small></span><ChevronRight size={16} /></button>)}
      {learned.length ? <Learned items={learned} tools={tools} /> : null}
    </div>
  );
}

function DocPage({ doc, tools }: { doc: KnowledgeDoc; tools: Tools }) {
  const { data, ask, go, reload } = tools;
  const [draft, setDraft] = useState(doc);
  const { confirm, ConfirmDialog } = useConfirm();
  const { push, flush, state, error } = useAutosave<Partial<KnowledgeDoc>>(async (patch, last) => {
    const { error: problem } = await ask(`/api/knowledge/${doc.id}`, "salvar o documento", jsonBody("PATCH", patch));
    if (!problem && last()) void reload();
    return problem;
  });
  const change = (patch: Partial<KnowledgeDoc>, now = false) => {
    setDraft((current) => ({ ...current, ...patch }));
    if (patch.title === undefined || patch.title.trim()) push(patch, now);
  };
  const topic = topicOf(draft.topic);
  async function leave() {
    if (await flush()) go({});
  }
  async function erase() {
    if (!(await confirm({ title: "Excluir o documento?", message: `“${draft.title}” sai da base para sempre. Se quiser só esconder da equipe e das IAs, desligue a leitura.`, confirmLabel: "Excluir", danger: true }))) return;
    await flush();
    const { error: problem } = await ask(`/api/knowledge/${doc.id}`, "excluir o documento", { method: "DELETE" });
    if (!problem) { go({}); await reload(); }
  }
  if (!data.canEdit) return (
    <>
      <Back go={go} />
      <article className="pl-surface st-paper"><header><small>{topic.label}</small><h2>{doc.title}</h2></header><div className="st-text">{doc.content.trim() ? <DocText text={doc.content} /> : "Este documento ainda está vazio."}</div></article>
    </>
  );
  return (
    <>
      <button type="button" className="pc-back" onClick={() => void leave()}><ArrowLeft size={16} /> Base de conhecimento</button>
      <div className="st-docbar">
        <ProjectSelect label="Assunto" value={draft.topic} options={TOPICS.map((item) => ({ value: item.value, label: item.label, hint: item.hint, group: AREAS.find((area) => area.value === item.area)!.label }))} change={(next) => change({ topic: next }, true)} />
        <label className="st-reads"><Switch label="A equipe e as IAs leem" checked={draft.shared} change={(shared) => change({ shared }, true)} /><span>{draft.shared ? "A equipe e as IAs leem" : "Só você lê"}</span></label>
        <SaveState state={state} />
        <button type="button" className="rl-icon" data-danger aria-label="Excluir documento" title="Excluir documento" onClick={() => void erase()}><Trash2 size={17} /></button>
      </div>
      {error ? <div className="rl-alert" role="alert"><span>{error}</span><button type="button" onClick={() => void flush()}>Tentar de novo</button></div> : null}
      <article className="pl-surface st-paper">
        <div className="mg-field rl-headline"><InlineNotes aria-label="Título" placeholder="Título do documento" maxLength={140} value={draft.title} onChange={(e) => change({ title: e.target.value.replace(/\n/g, " ") })} onBlur={() => { if (!draft.title.trim()) setDraft({ ...draft, title: doc.title }); }} /></div>
        <LiveMarkdownEditor doc className="st-text" value={draft.content} onChange={(content) => change({ content })} placeholder="Escreva como você explicaria para alguém novo na equipe. Frases curtas e exemplos do que fazer e do que não fazer ajudam mais." />
      </article>
      <p className="st-note">{!draft.shared ? "Enquanto estiver só com você, nenhuma IA usa este documento." : topic.brief ? `Entra sempre que uma IA vai criar conteúdo${draft.topic === "formatos" ? ". Coloque o formato no título, como Reels ou Carrossel, para ela ler só o que precisa" : ""}.` : "A IA não recebe este assunto ao criar. Ela só lê se perguntarem."} Não escreva senhas aqui.</p>
      {ConfirmDialog}
    </>
  );
}

function ClientPage({ client, tools, base }: { client: KnowledgeClient; tools: Tools; base: string }) {
  const { data, ask, go, teach } = tools;
  const [known, setKnown] = useState<ClientKnowledge>();
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await ask<ClientKnowledge>(`/api/knowledge/clients/${client.id}`, "abrir o cliente");
    setError(result.error);
    if (result.data) setKnown(result.data);
  }, [ask, client.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  const learned = data.learnings.filter((item) => item.projectId === client.id && item.status === "valendo");
  const pending = data.learnings.filter((item) => item.projectId === client.id && item.status === "pendente");
  const project = `${base}/projetos/${client.id}`;
  return (
    <>
      <Back go={go} />
      <header className="sv-head">
        <Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={52} />
        <div><h2>{client.name}</h2><p>{client.answered} de {client.total} respostas do guia</p></div>
        <div className="pl-actions"><button type="button" className="os-new" onClick={() => go({ ver: "ia", cliente: client.id })}><Sparkles size={16} /> Ver o que a IA recebe</button></div>
      </header>
      {pending.length ? <Review pending={pending} tools={tools} /> : null}
      <section className="pl-surface st-block">
        <header className="st-head"><h2>O que já aprendemos</h2><button type="button" className="pc-manage" onClick={() => teach({ where: client.id })}><Plus size={16} /> {data.canEdit ? "Ensinar algo" : "Sugerir algo"}</button></header>
        <Learned items={learned} tools={tools} empty="Nada ainda. Quando o cliente pede o mesmo ajuste mais de uma vez, a sugestão aparece sozinha para revisão." />
      </section>
      {error ? <div className="rl-alert" role="alert"><span>{error}</span><button type="button" onClick={() => void load()}>Tentar de novo</button></div> : !known ? <VzLoading label="Juntando o que sabemos…" /> : (
        <div className="st-clientgrid">
          <section className="pl-surface st-block">
            <header className="st-head"><h2>Do guia</h2><Link className="pl-text" href={`${project}?aba=gestao`}>Editar no guia <ExternalLink size={14} /></Link></header>
            {known.answers.length ? <dl className="st-answers">{known.answers.map((answer) => <div key={answer.key}><dt>{answer.question}</dt><dd><DocText text={answer.text} /></dd></div>)}</dl> : <p className="st-note">O guia deste cliente ainda está vazio. Sem ele, a IA cria no escuro.</p>}
          </section>
          <div className="st-column">
            {known.missing.length ? <section className="pl-surface st-block"><h2>Falta saber</h2><p className="st-note">A IA recebe esta lista e é orientada a perguntar, não a supor.</p><ul className="st-missing">{known.missing.map((question) => <li key={question}>{question}</li>)}</ul></section> : null}
            <section className="pl-surface st-block"><header className="st-head"><h2>Momento atual</h2><Link className="pl-text" href={project}>Linha do tempo <ExternalLink size={14} /></Link></header>{known.timeline.length ? <dl className="st-answers">{known.timeline.map((item) => <div key={item.id}><dt><small>{rotuloDoTipo(item.kind)}</small>{item.title}</dt>{item.detail ? <dd>{item.detail}</dd> : null}</div>)}</dl> : <p className="st-note">Nada em andamento na linha do tempo.</p>}</section>
            <section className="pl-surface st-block"><h2>Últimos aprovados</h2>{known.approved.length ? <ul className="st-missing">{known.approved.map((item, index) => <li key={index}>{item.title}{item.format ? <small> {item.format}</small> : null}</li>)}</ul> : <p className="st-note">Nenhum conteúdo aprovado ainda.</p>}</section>
          </div>
        </div>
      )}
    </>
  );
}

function WhatAiGets({ tools, client }: { tools: Tools; client?: KnowledgeClient }) {
  const { data, ask, go } = tools;
  const [format, setFormat] = useState("");
  const [brief, setBrief] = useState<Brief>();
  const [error, setError] = useState("");
  const id = client?.id;
  useEffect(() => {
    if (!id) return;
    let current = true;
    void ask<Brief>(`/api/knowledge/brief?${new URLSearchParams({ cliente: id, ...(format ? { formato: format } : {}) })}`, "montar o texto").then((result) => {
      if (!current) return;
      setError(result.error);
      if (result.data) setBrief(result.data);
    });
    return () => { current = false; };
  }, [ask, id, format]);
  return (
    <>
      <Back go={go} label={client ? client.name : undefined} to={client ? { cliente: client.id } : {}} />
      <header className="st-gets">
        <div><h2>O que a IA recebe</h2><p>É este texto que o Claude lê sozinho quando está ligado. Em qualquer outra IA, copie e cole antes do pedido.</p></div>
        <div className="pl-actions">
          <ProjectSelect label="Escolher cliente" value={id ?? ""} options={data.clients.map((item) => ({ value: item.id, label: item.name, icon: <Avatar name={item.name} imageUrl={item.avatarUrl} color={item.avatarColor} size={28} /> }))} change={(cliente) => go({ ver: "ia", cliente })} />
          <ProjectSelect label="Tipo de peça" value={format} options={[{ value: "", label: "Qualquer tipo" }, ...data.formats.map((item) => ({ value: item, label: item }))]} change={setFormat} />
          {brief && id ? <CopyButton label="Copiar tudo" text={() => brief.text} /> : null}
        </div>
      </header>
      {error ? <div className="rl-alert" role="alert"><span>{error}</span></div> : null}
      {!id ? <div className="rl-empty pl-surface"><Sparkles size={28} /><h2>Escolha um cliente</h2><p>Você vê exatamente o que a IA vai ler antes de criar para ele.</p></div> : !brief ? (error ? null : <VzLoading label="Montando…" />) : (
        <div className="pl-surface st-brief">
          {brief.sections.map((section) => <section key={section.title}><header><h3>{section.title}</h3><small>{section.from}</small></header><div className="st-text"><DocText text={section.text} /></div></section>)}
          {brief.missing.length ? <section><header><h3>O que ainda não sabemos</h3><small>A IA é orientada a perguntar</small></header><ul className="st-missing">{brief.missing.map((question) => <li key={question}>{question}</li>)}</ul></section> : null}
        </div>
      )}
      <p className="st-note">Ficam sempre de fora: senhas, contratos, financeiro, verba, dados pessoais e a nossa opinião sobre o cliente. CPF, CNPJ, telefone e e-mail escritos no meio do texto são escondidos.</p>
    </>
  );
}

function TeachDialog({ editing, tools, close }: { editing: Editing; tools: Tools; close: () => void }) {
  const { data, ask, reload } = tools;
  const { learning } = editing;
  const [text, setText] = useState(learning?.text ?? "");
  const [where, setWhere] = useState(learning ? learning.projectId ?? learning.area : editing.where ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reviewing = learning?.status === "pendente";
  async function save() {
    if (!text.trim()) return setError("Escreva o que precisa ser lembrado.");
    if (!where) return setError("Escolha onde isso vale.");
    setBusy(true);
    const scope = where === "vizantu" || where === "pet" ? { area: where } : { area: "cliente", projectId: where };
    const { error: problem } = await ask(learning ? `/api/knowledge/learnings/${encodeURIComponent(learning.id)}` : "/api/knowledge/learnings", "guardar", learning ? jsonBody("PATCH", { text, ...scope, status: "valendo" }) : jsonBody("POST", { text, ...scope }));
    if (problem) { setError(problem); return setBusy(false); }
    await reload();
    close();
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[480px]">
        <DialogTitle>{reviewing ? "Ajustar antes de aprovar" : learning ? "Editar aprendizado" : data.canEdit ? "Ensinar algo" : "Sugerir algo"}</DialogTitle>
        <p>{learning?.origin ? learning.origin : data.canEdit ? "Uma ideia por vez. Vale na hora para a equipe e para as IAs." : "Uma ideia por vez. Passa a valer quando o dono aprovar."}</p>
        <div className="mg-field st-write"><InlineNotes aria-label="O que precisa ser lembrado" autoFocus maxLength={600} placeholder="Ex.: a Casa Caramelo não gosta de texto longo na capa" value={text} onChange={(e) => { setText(e.target.value); setError(""); }} /></div>
        <div className="st-field">Onde vale
          <ProjectSelect label="Escolher onde vale" value={where} options={[{ value: "vizantu", label: "Tudo que a Vizantu cria", group: "Geral" }, { value: "pet", label: "Todo cliente pet", group: "Geral" }, ...data.clients.map((client) => ({ value: client.id, label: client.name, group: "Só um cliente", icon: <Avatar name={client.name} imageUrl={client.avatarUrl} color={client.avatarColor} size={28} /> }))]} change={(next) => { setWhere(next); setError(""); }} />
        </div>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button>
          <button type="button" className="os-new" onClick={() => void save()} disabled={busy}>{busy ? "Guardando…" : reviewing ? "Aprovar assim" : learning ? "Salvar" : data.canEdit ? "Guardar" : "Enviar sugestão"}</button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function NewDoc({ topic: initial, tools, close }: { topic: string; tools: Tools; close: () => void }) {
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const topic = topicOf(initial);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return setError("Dê um título ao documento.");
    setBusy(true);
    const { data, error: problem } = await tools.ask<{ doc: KnowledgeDoc }>("/api/knowledge", "criar o documento", jsonBody("POST", { title, topic: topic.value }));
    if (!data) { setError(problem); return setBusy(false); }
    await tools.reload();
    close();
    tools.go({ doc: data.doc.id });
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent className="os-create pl-dialog rl-dialog st-dialog !max-w-[440px]">
        <DialogTitle>{topic.label}</DialogTitle>
        <p>{topic.hint}</p>
        <form onSubmit={save}>
          <label className="st-field">Título<input className="vz-input" autoFocus maxLength={140} placeholder={topic.value === "formatos" ? "Ex.: Padrão de Reels" : ""} value={title} onChange={(e) => { setTitle(e.target.value); setError(""); }} /></label>
          {error ? <p role="alert">{error}</p> : null}
          <footer><button type="button" className="pc-manage" onClick={close} disabled={busy}>Cancelar</button><button type="submit" className="os-new" disabled={busy}>{busy ? "Criando…" : "Criar e escrever"}</button></footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}
