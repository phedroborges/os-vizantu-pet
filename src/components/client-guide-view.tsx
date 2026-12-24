"use client";

import { ProjectSelect } from "./project-choice";
import { InlineNotes } from "./project-controls";
import { useEffect } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Contact,
  NotepadText,
  FileText,
  Loader2,
  Mic,
  PencilLine,
  Plus,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useRef, useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { CLIENT_GUIDE_BLOCKS, guideCompletion, type GuideField } from "@/lib/client-guide";
import { networkError, responseError } from "@/lib/request-error";
import { PROJECT_SOURCE_KINDS, type ProjectProfile, type ProjectSource, type ProjectSourceKind } from "@/lib/types";
import { Button, Callout, Card, EmptyState, Field, Input, Tag, Textarea } from "@/components/vz";

const AUTOSAVE_MS = 700;

// Mesmo teto da rota de transcrição (src/app/api/assistant/transcribe/route.ts),
// que por sua vez existe por causa do limite de 25MB do whisper.
const MAX_AUDIO_BYTES = 24 * 1024 * 1024;

export function ClientGuideView({
  preview = false,
  projectId,
  initialProfile,
  initialSources,
  canEdit,
  aiEnabled,
  cadastro,
  identificacao,
  acesso,
  resumo,
  onProfileChange,
}: {
  projectId: string;
  initialProfile: Partial<ProjectProfile>;
  initialSources: ProjectSource[];
  canEdit: boolean;
  aiEnabled: boolean;
  // O cadastro (CNPJ, endereço, quem decide) continua existindo, mas recolhido:
  // é consulta esporádica e estava competindo com o que a equipe lê todo dia.
  preview?: boolean;
  cadastro: React.ReactNode;
  // Nome, cliente, cidade e afins. Só aparece na edição.
  identificacao?: React.ReactNode;
  // Pausar a página do cliente. Só o dono recebe.
  acesso?: React.ReactNode;
  // Quem guarda o perfil fora daqui precisa saber o que mudou, senão trocar de
  // aba e voltar mostraria o texto antigo.
  onProfileChange?: (patch: Partial<ProjectProfile>) => void;
  // O resumo do cliente, que abre a aba. Recebe o guia como está agora (uma
  // resposta recém-editada ou gerada já aparece nele) e como abrir as perguntas.
  resumo?: (guia: Partial<ProjectProfile>, completar?: () => void) => React.ReactNode;
}) {
  const [profile, setProfile] = useState<Partial<ProjectProfile>>(initialProfile);
  const [sources, setSources] = useState<ProjectSource[]>(initialSources);
  const [completando, setCompletando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [saving, savingNow] = useState(false);
  const [saved, didSave] = useState(false);
  const [registration, showRegistration] = useState(false);
  const [jump, setJump] = useState("");
  const inFlight = useRef(0);
  useEffect(() => {
    if (!jump) return;
    const el = document.getElementById(jump);
    if (el) {
      el.scrollIntoView?.({ block: "start" });
      el.focus({ preventScroll: true });
    }
  }, [jump, completando, registration]);
  function goTo(id: string) {
    if (id === "cadastro") showRegistration(true);
    else if (id !== "anotacoes") setCompletando(true);
    setJump(id);
    window.setTimeout(() => setJump(""), 100);
  }
  useEffect(() => {
    if (preview) sessionStorage.setItem("demo-sources-" + projectId, JSON.stringify(sources));
  }, [preview, projectId, sources]);

  const [erro, setErro] = useState("");
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [abrindoFonte, setAbrindoFonte] = useState(false);
  // Um relógio por campo: com um só, passar para o próximo campo antes de
  // salvar descartava o que tinha sido digitado no anterior.
  const debounceRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const { confirm, ConfirmDialog } = useConfirm();

  const progresso = guideCompletion(profile);
  const manuais = new Set(profile.guideManualFields ?? []);
  const podeMontar = canEdit && aiEnabled;

  // Só o campo alterado vai no PATCH. Mandar o objeto inteiro marcaria os
  // dezoito campos como corrigidos à mão e a IA nunca mais encostaria neles.
  async function persistir(key: string, value: string) {
    debounceRef.current.delete(key);
    inFlight.current++;
    try {
      const response = await fetch(`/api/projects/${projectId}/profile`, {
        keepalive: true,
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      if (!response.ok) return setErro(await responseError(response, "salvar o guia"));
      setErro("");
      setProfile((atual) => ({
        ...atual,
        guideManualFields: Array.from(new Set([...(atual.guideManualFields ?? []), key])),
      }));
      const salvo = (await response.json()).profile as ProjectProfile | undefined;
      if (salvo) onProfileChange?.({ guideManualFields: salvo.guideManualFields });
    } catch {
      setErro(networkError("salvar o guia"));
    } finally {
      inFlight.current--;
      if (inFlight.current === 0 && !debounceRef.current.size) {
        savingNow(false);
        didSave(true);
      }
    }
  }

  function setCampo(key: string, value: string) {
    setProfile((atual) => ({ ...atual, [key]: value }));
    if (!canEdit) return;
    onProfileChange?.({ [key]: value });
    if (preview) {
      didSave(true);
      return;
    }
    savingNow(true);
    clearTimeout(debounceRef.current.get(key));
    debounceRef.current.set(
      key,
      setTimeout(() => persistir(key, value), AUTOSAVE_MS),
    );
  }

  async function montarGuia() {
    setGerando(true);
    setErro("");
    setAviso("");
    try {
      const response = await fetch(`/api/projects/${projectId}/guide`, { method: "POST" });
      if (!response.ok) {
        setErro(await responseError(response, "montar o guia"));
        return;
      }
      const data = await response.json();
      setProfile(data.profile);
      onProfileChange?.(data.profile);
      const n = data.camposPreenchidos?.length ?? 0;
      const falhou: string[] = data.blocosComErro ?? [];
      setAviso(
        `A IA leu ${data.fontesLidas} fonte${data.fontesLidas === 1 ? "" : "s"}, entre reuniões e registros do sistema, e preencheu ${n} campo${n === 1 ? "" : "s"}. Revise antes de tratar como verdade.` +
          (falhou.length
            ? ` Não consegui gerar ${falhou.length === 1 ? "o bloco" : "os blocos"} ${falhou.join(" e ")}, tente montar de novo.`
            : "") +
          (n < 10
            ? " O que ficou em branco é o que contrato, planos e tarefas não contam: adicione a anotação de uma reunião em Reuniões e anotações e monte outra vez."
            : ""),
      );
    } catch {
      setErro(networkError("montar o guia"));
    } finally {
      setGerando(false);
    }
  }

  async function removerFonte(source: ProjectSource) {
    const ok = await confirm({
      title: "Remover fonte",
      message: `Remover "${source.title}"? O guia já escrito continua, mas essa reunião não será mais considerada quando você montar de novo.`,
      confirmLabel: "Remover",
      danger: true,
    });
    if (!ok) return;
    if (preview) {
      setSources((current) => current.filter((item) => item.id !== source.id));
      return;
    }
    try {
      const response = await fetch(`/api/projects/${projectId}/sources?sourceId=${source.id}`, { method: "DELETE" });
      if (!response.ok) return setErro(await responseError(response, "remover a fonte"));
      setSources((atual) => atual.filter((item) => item.id !== source.id));
    } catch {
      setErro(networkError("remover a fonte"));
    }
  }

  const pending = progresso.total - progresso.preenchidos;
  return (
    <section className="mg-guide">
      {ConfirmDialog}
      {resumo?.(profile, canEdit ? () => setCompletando(true) : undefined)}
      <aside className="mg-index">
        <div className="mg-progress">
          <span>Progresso do guia</span>
          <div>
            <strong>{progresso.preenchidos}</strong> de {progresso.total} respondidas
          </div>
          <div aria-hidden className="mg-segments">
            {Array.from({ length: progresso.total }, (_, i) => (
              <i data-full={i < progresso.preenchidos} key={i} />
            ))}
          </div>
          <small>
            {pending ? pending + " " + (pending === 1 ? "pergunta em aberto" : "perguntas em aberto") : "Guia completo"}
          </small>
        </div>
        <nav aria-label="Seções do guia">
          {progresso.porBloco.map((b, i) => (
            <button key={b.key} onClick={() => goTo("guia-" + b.key)}>
              <small>{String(i + 1).padStart(2, "0")}</small>
              {b.titulo}
              <span>
                {b.preenchidos}/{b.total}
              </span>
            </button>
          ))}
        </nav>
        <div className="mg-shortcuts">
          <button onClick={() => goTo("cadastro")}>
            <Contact size={16} />
            Dados cadastrais
          </button>
          {canEdit && (
            <button onClick={() => goTo("anotacoes")}>
              <NotepadText size={16} />
              Reuniões e anotações
            </button>
          )}
        </div>
      </aside>
      <div className="mg-paper">
        <header className="mg-heading">
          <div>
            <h2>Guia do cliente</h2>
            <p>
              {canEdit
                ? "Clique no texto para editar. O guia salva sozinho."
                : "Informações compartilhadas com a equipe."}
            </p>
          </div>
          <div className="mg-tools">
            {canEdit && aiEnabled && (
              <button className="mg-quiet" disabled={gerando || !podeMontar || saving} onClick={montarGuia}>
                {gerando ? <Loader2 size={15} /> : <Sparkles size={15} />}
                {gerando ? "Montando…" : progresso.preenchidos ? "Atualizar com a IA" : "Montar guia com a IA"}
              </button>
            )}
            <button className="pc-manage" onClick={() => setCompletando(!completando)} aria-expanded={completando}>
              {completando ? "Só respondidas" : "Ver todas as perguntas"}
              <ChevronDown size={15} />
            </button>
          </div>
        </header>
        <div className="mg-notice" data-alert={!!erro} role="status">
          {erro ? (
            <Callout tone="danger" icon={<TriangleAlert size={16} />}>
              {erro}
            </Callout>
          ) : saving ? (
            "Salvando…"
          ) : saved ? (
            preview ? (
              "Salvo nesta aba"
            ) : (
              "Alterações salvas"
            )
          ) : (
            ""
          )}
        </div>
        {aviso && (
          <Callout tone="brand" icon={<Sparkles size={16} />}>
            {aviso}
          </Callout>
        )}
        {!completando && !progresso.preenchidos && (
          <EmptyState
            icon={<BookOpen />}
            title="O guia deste cliente ainda não foi escrito"
            description={
              canEdit
                ? "Abra todas as perguntas para começar pelo que você já sabe."
                : "A equipe ainda não preencheu o guia."
            }
          />
        )}
        {CLIENT_GUIDE_BLOCKS.map((block, i) => {
          const fields = completando
            ? block.campos
            : block.campos.filter((c) => profile[c.key]?.trim() || editando === c.key);
          if (!fields.length) return null;
          const info = progresso.porBloco[i];
          return (
            <section className="mg-chapter" tabIndex={-1} id={"guia-" + block.key} key={block.key}>
              <h3>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {block.titulo}
                <small>
                  {info.preenchidos}/{info.total}
                </small>
              </h3>
              {fields.map((c) => (
                <CampoDoGuia
                  key={c.key}
                  campo={c}
                  valor={profile[c.key] || ""}
                  escritoPelaIa={Boolean(profile.guideGeneratedAt && !manuais.has(c.key) && profile[c.key])}
                  canEdit={canEdit && !gerando}
                  onAbrir={() => setEditando(c.key)}
                  onFechar={() => {
                    setEditando(null);
                    const timer = debounceRef.current.get(c.key);
                    if (timer) {
                      clearTimeout(timer);
                      void persistir(c.key, profile[c.key] || "");
                    }
                  }}
                  onChange={(v) => setCampo(c.key, v)}
                />
              ))}
            </section>
          );
        })}
        <section className="mg-data" id="cadastro" tabIndex={-1}>
          <button
            className="mg-disclosure"
            aria-expanded={registration}
            onClick={() => showRegistration(!registration)}
          >
            <Contact size={19} />
            Dados cadastrais
            <ChevronRight size={17} />
          </button>
          {registration && (
            <>
              {identificacao}
              {cadastro}
            </>
          )}
        </section>
        {acesso}
        {canEdit && (
          <section className="mg-data" id="anotacoes" tabIndex={-1}>
            <FontesDoGuia
              preview={preview}
              projectId={projectId}
              sources={sources}
              setSources={setSources}
              canEdit={canEdit}
              onRemover={removerFonte}
              aberto={abrindoFonte}
              setAberto={setAbrindoFonte}
              setErro={setErro}
            />
          </section>
        )}
      </div>
    </section>
  );
}

// O controle não é trocado ao receber foco. O navegador conserva a posição
// do cursor, a seleção de palavras e o histórico nativo de desfazer.
function CampoDoGuia({
  campo,
  valor,
  escritoPelaIa,
  canEdit,
  onAbrir,
  onFechar,
  onChange,
}: {
  campo: GuideField;
  valor: string;
  escritoPelaIa: boolean;
  canEdit: boolean;
  onAbrir: () => void;
  onFechar: () => void;
  onChange: (v: string) => void;
}) {
  return (
    <div className="guia-campo mg-field">
      <div className="guia-campo__pergunta">
        <strong>{campo.pergunta}</strong>
        {escritoPelaIa && (
          <Tag tone="violet" icon={<Sparkles size={11} />}>
            IA
          </Tag>
        )}
        {canEdit && <PencilLine size={13} />}
      </div>
      {!canEdit ? (
        <p>{valor || "Sem resposta"}</p>
      ) : campo.kind === "escolha" ? (
        <ProjectSelect
          label={campo.pergunta}
          value={valor}
          options={[
            { label: "Não informado", value: "" },
            ...(campo.opcoes || []).map((value) => ({ value, label: value })),
          ]}
          change={onChange}
        />
      ) : (
        <InlineNotes
          aria-label={campo.pergunta}
          placeholder={campo.ajuda}
          value={valor}
          onFocus={onAbrir}
          onBlur={onFechar}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

function FontesDoGuia({
  preview,
  projectId,
  sources,
  setSources,
  canEdit,
  onRemover,
  aberto,
  setAberto,
  setErro,
}: {
  projectId: string;
  preview: boolean;
  sources: ProjectSource[];
  setSources: React.Dispatch<React.SetStateAction<ProjectSource[]>>;
  canEdit: boolean;
  onRemover: (source: ProjectSource) => void;
  aberto: boolean;
  setAberto: (aberto: boolean) => void;
  setErro: (erro: string) => void;
}) {
  const [form, setForm] = useState<{ title: string; kind: ProjectSourceKind; happenedOn: string; content: string }>({
    title: "",
    kind: "reuniao",
    happenedOn: "",
    content: "",
  });
  const [salvando, setSalvando] = useState(false);
  const [transcrevendo, setTranscrevendo] = useState(false);
  const audioRef = useRef<HTMLInputElement | null>(null);

  // Whisper recusa acima de 25MB e a rota corta em 24MB. Uma reunião de uma
  // hora em mp3 de 128kbps passa de 50MB, então a checagem é no navegador:
  // esperar o upload inteiro pra receber erro é o pior jeito de descobrir.
  async function transcrever(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (file.size > MAX_AUDIO_BYTES) {
      const mb = Math.round(file.size / 1024 / 1024);
      return setErro(
        `O áudio tem ${mb}MB e o limite é 24MB. Comprima o arquivo ou corte em partes, salvando uma fonte por parte. A IA junta tudo depois.`,
      );
    }

    setTranscrevendo(true);
    setErro("");
    try {
      const formData = new FormData();
      formData.append("audio", file, file.name);
      const response = await fetch("/api/assistant/transcribe", { method: "POST", body: formData });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Falha ao transcrever o áudio.");
      setForm((atual) => ({
        ...atual,
        title: atual.title || file.name.replace(/\.[^.]+$/, ""),
        kind: "transcricao",
        content: atual.content.trim() ? `${atual.content.trim()}\n\n${result.text}` : result.text,
      }));
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha ao transcrever o áudio.");
    } finally {
      setTranscrevendo(false);
    }
  }

  async function salvar() {
    if (!form.title.trim() || !form.content.trim()) {
      return setErro("Dê um nome à fonte e cole o conteúdo antes de salvar.");
    }
    if (preview) {
      const source = { ...form, projectId, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      setSources((prev) => [...prev, source]);
      setAberto(false);
      setForm({ title: "", kind: "reuniao", happenedOn: "", content: "" });
      setErro("");
      return;
    }
    setSalvando(true);
    try {
      const response = await fetch(`/api/projects/${projectId}/sources`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!response.ok) return setErro(await responseError(response, "salvar a fonte"));
      const data = await response.json();
      setSources((atual) => [...atual, data.source]);
      setForm({ title: "", kind: "reuniao", happenedOn: "", content: "" });
      setAberto(false);
      setErro("");
    } catch {
      setErro(networkError("salvar a fonte"));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card className="guia-fontes">
      <header className="guia-bloco__head">
        <div>
          <h3>
            <BookOpen size={15} /> Reuniões e anotações
          </h3>
          <p className="vz-caption">Registre decisões e detalhes das conversas com o cliente.</p>
        </div>
        {canEdit ? (
          <div className="guia-fontes__acoes">
            <Button variant="ghost" onClick={() => setAberto(!aberto)}>
              <Plus size={14} /> Adicionar
            </Button>
          </div>
        ) : null}
      </header>

      {aberto && canEdit ? (
        <div className="guia-fonte-form">
          <Field label="Nome">
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="1ª reunião de alinhamento"
            />
          </Field>
          <Field label="Tipo">
            <ProjectSelect
              label="Tipo"
              value={form.kind}
              options={PROJECT_SOURCE_KINDS.filter((k) => k.value !== "migrado")}
              change={(v) => setForm({ ...form, kind: v as ProjectSourceKind })}
            />
          </Field>
          <Field label="Quando aconteceu">
            <Input
              type="date"
              value={form.happenedOn}
              onChange={(e) => setForm({ ...form, happenedOn: e.target.value })}
            />
          </Field>
          <Field label="Conteúdo" hint="Cole a transcrição ou a sua anotação. Pode ser bagunçado, a IA organiza.">
            <Textarea rows={8} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
            {!preview && (
              <div className="guia-fonte-form__audio">
                <input ref={audioRef} type="file" accept="audio/*" hidden onChange={transcrever} />
                <Button variant="soft" size="sm" onClick={() => audioRef.current?.click()} disabled={transcrevendo}>
                  {transcrevendo ? <Loader2 size={13} className="vz-spin" /> : <Mic size={13} />}
                  {transcrevendo ? "Transcrevendo..." : "Enviar o áudio da reunião"}
                </Button>
                <span className="vz-caption">
                  Até 24MB. A transcrição entra no campo acima e você pode editar antes de salvar.
                </span>
              </div>
            )}
          </Field>
          <div className="guia-fonte-form__acoes">
            <Button variant="ghost" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={salvar} disabled={salvando}>
              {salvando ? <Loader2 size={14} className="vz-spin" /> : <Check size={14} />} Salvar fonte
            </Button>
          </div>
        </div>
      ) : null}

      {sources.length ? (
        <ul className="guia-fonte-lista">
          {sources.map((source) => (
            <li key={source.id}>
              <FileText size={14} />
              <div>
                <details>
                  <summary>{source.title}</summary>
                  <p style={{ whiteSpace: "pre-wrap" }}>{source.content}</p>
                </details>
                <span className="vz-caption">
                  {PROJECT_SOURCE_KINDS.find((kind) => kind.value === source.kind)?.label}
                  {source.happenedOn ? ` · ${source.happenedOn.split("-").reverse().join("/")}` : ""}
                  {` · ${source.content.length.toLocaleString("pt-BR")} caracteres`}
                </span>
              </div>
              {canEdit ? (
                <button type="button" onClick={() => onRemover(source)} aria-label={`Remover ${source.title}`}>
                  <Trash2 size={14} />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : aberto ? null : (
        <p className="vz-caption guia-fontes__vazio">Nenhuma reunião registrada ainda.</p>
      )}
    </Card>
  );
}
