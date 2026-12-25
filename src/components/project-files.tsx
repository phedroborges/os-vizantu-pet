"use client";
import { ArrowUpRight, CalendarDays, ChevronRight, Download, File, FileAudio, FileText, Folder, FolderCog, HardDrive, Layers, Lock, Play, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ManagementEmpty, ManagementTitle } from "@/components/project-management";
import { ProjectSelect } from "@/components/project-choice";
import { VzLoading } from "@/components/vz/loading";
import { isPrivateFolder, isWorkFolder, sizeLabel, suggestDrive, type DriveEntry, type DrivePlace, type DriveView } from "@/lib/drive/files";
import { networkError, responseError } from "@/lib/request-error";
import { jsonBody, sendRequest, type SendRequest } from "@/lib/send-request";
import type { Project } from "@/lib/types";

const ICONS = { pasta: Folder, imagem: File, video: Play, audio: FileAudio, pdf: FileText, editavel: Layers, google: FileText, outro: File };
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" }).replace(" de ", " ").replace(".", "") : "");

/** O drive compartilhado do cliente, aberto dentro do projeto. */
export function ProjectFiles({ project, canLink, request = sendRequest, fileUrl }: { project: Project; canLink: boolean; request?: SendRequest; fileUrl?: (id: string) => string }) {
  const router = useRouter();
  const params = useSearchParams();
  const url = `/api/projects/${project.id}/files`;
  const folder = params.get("pasta") ?? "";
  const month = params.has("mes");
  const [query, setQuery] = useState("");
  const [turn, setTurn] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; view: DriveView | null; problem: string } | null>(null);
  const [viewing, setViewing] = useState<DriveEntry | null>(null);
  const search = query.trim().length > 1 ? query.trim() : "";
  const key = search ? `busca=${encodeURIComponent(search)}` : month ? "mes=1" : folder ? `pasta=${encodeURIComponent(folder)}` : "";
  const place = `${key}#${turn}`;

  useEffect(() => {
    let live = true;
    const load = async () => {
      let view: DriveView | null = null, problem = "";
      try {
        const response = await request(`${url}${key ? `?${key}` : ""}`);
        if (response.ok) view = await response.json(); else problem = await responseError(response, "abrir os arquivos");
      } catch { problem = networkError("abrir os arquivos"); }
      if (live) setLoaded({ key: place, view, problem });
    };
    const timer = window.setTimeout(load, search ? 300 : 0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [key, place, request, search, url]);

  const href = (id?: string) => `?aba=arquivos${id ? `&pasta=${encodeURIComponent(id)}` : ""}`;
  // A pasta anterior fica na tela, mais clara, até a próxima chegar.
  const waiting = loaded?.key !== place;
  const view = loaded?.view;
  const file = (entry: DriveEntry, how = "") => fileUrl?.(entry.id) ?? `${url}/${entry.id}${how}`;

  if (!loaded) return <VzLoading label="Abrindo os arquivos…" />;
  if (!view) return <section className="mg-paper pf"><ManagementEmpty icon={HardDrive} title="Não deu para abrir os arquivos" detail={loaded.problem} /><div className="pf-again"><button type="button" className="pc-manage" onClick={() => (folder || month ? router.push(href(), { scroll: false }) : setTurn(turn + 1))}>{folder || month ? "Voltar ao início" : "Tentar de novo"}</button></div></section>;
  if (view.state === "sem-chave") return <section className="mg-paper pf"><ManagementEmpty icon={HardDrive} title="O Google Drive ainda não está ligado" detail="Falta colocar a chave do Google no servidor. Depois disso, cada projeto escolhe o seu drive." /></section>;
  if (view.state === "sem-drive") return <LinkDrive project={project} drives={view.drives} canLink={canLink} save={async (driveId) => {
    const response = await request(url, jsonBody("PUT", { driveId })).catch(() => null);
    if (!response) return networkError("ligar o drive");
    if (!response.ok) return responseError(response, "ligar o drive");
    setTurn(turn + 1);
  }} />;

  const { drive, path, entries } = view;
  const folders = entries.filter((entry) => entry.kind === "pasta");
  const pieces = entries.filter((entry) => entry.kind === "imagem" || entry.kind === "video");
  const papers = entries.filter((entry) => !folders.includes(entry) && !pieces.includes(entry));
  const here = path.at(-1);
  const step = pieces.findIndex((entry) => entry.id === viewing?.id);
  const open = (entry: DriveEntry) => setViewing(entry);
  return (
    <section className="mg-paper pf">
      <ManagementTitle title="Arquivos" description="Para enviar ou mudar um arquivo, abra no Drive.">
        <a className="pc-manage" href={`https://drive.google.com/drive/folders/${here?.id ?? drive.id}`} target="_blank" rel="noopener">Abrir no Drive <ArrowUpRight size={15} /></a>
      </ManagementTitle>
      <div className="pf-tools">
        <label className="pl-search"><Search size={16} /><input type="search" aria-label="Buscar arquivo" placeholder="Buscar arquivo ou pasta" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <Link className="pc-manage" href="?aba=arquivos&mes=1" scroll={false} prefetch={false} onClick={() => setQuery("")}><CalendarDays size={15} /> Mês atual</Link>
      </div>
      <nav className="pf-path" aria-label="Pasta aberta">
        {search ? <b>Resultados para “{search}”</b> : <>
          <Trail place={{ id: "", name: drive.name }} href={href()} last={!path.length} />
          {path.map((item, index) => <Trail key={item.id} place={item} href={href(item.id)} last={index === path.length - 1} />)}
        </>}
      </nav>
      <div className="pf-body" aria-busy={waiting}>
        {!entries.length ? <ManagementEmpty icon={search ? Search : Folder} title={search ? "Nada encontrado" : "Pasta vazia"} detail={search ? "Tente uma parte do nome, como o código da demanda." : "O que for colocado nesta pasta do Drive aparece aqui."} /> : null}
        {folders.length ? <ul className="pf-folders" data-root={!path.length && !search}>{folders.map((entry) => {
          const work = isWorkFolder(entry.name), locked = !path.length && isPrivateFolder(entry.name);
          return <li key={entry.id}><Link href={href(entry.id)} scroll={false} prefetch={false} data-work={work || undefined} onClick={() => setQuery("")}>{work ? <FolderCog size={20} /> : <Folder size={20} />}<span><b>{entry.name}</b>{entry.where !== undefined ? <small>{entry.where || drive.name}</small> : work ? <small>Arquivos editáveis</small> : null}</span>{locked ? <Lock size={14} aria-label="Só para quem vê contratos" /> : null}</Link></li>;
        })}</ul> : null}
        {pieces.length ? <ul className="pf-pieces">{pieces.map((entry) => <li key={entry.id}>
          <button type="button" onClick={() => open(entry)} aria-label={`Ver ${entry.name}`}><Thumb src={entry.thumb ? file(entry, "?miniatura=1") : ""} video={entry.kind === "video"} /></button>
          <span title={entry.name}><b>{entry.name}</b><small>{entry.where ?? [sizeLabel(entry.size), day(entry.updatedAt)].filter(Boolean).join(" · ")}</small></span>
        </li>)}</ul> : null}
        {papers.length ? <ul className="pf-papers">{papers.map((entry) => {
          const Icon = ICONS[entry.kind];
          const inDrive = entry.kind === "google";
          return <li key={entry.id}><a href={inDrive ? entry.url : file(entry, entry.kind === "pdf" ? "" : "?baixar=1")} {...(inDrive || entry.kind === "pdf" ? { target: "_blank", rel: "noopener" } : {})}><Icon size={18} /><span><b>{entry.name}</b><small>{entry.where ?? [sizeLabel(entry.size), day(entry.updatedAt)].filter(Boolean).join(" · ")}</small></span><em>{inDrive ? <>Abrir no Drive <ArrowUpRight size={14} /></> : entry.kind === "pdf" ? <>Abrir <ArrowUpRight size={14} /></> : <>Baixar <Download size={14} /></>}</em></a></li>;
        })}</ul> : null}
        {view.more ? <p className="mg-hint">Esta pasta tem mais de mil itens. Os outros estão no Drive.</p> : null}
      </div>
      <Dialog open={Boolean(viewing)} onOpenChange={(next) => !next && setViewing(null)}>
        <DialogContent className="os-create crm-viewer pf-viewer" onKeyDown={(event) => {
          if (viewing?.kind === "video" || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
          const next = pieces[step + (event.key === "ArrowRight" ? 1 : -1)];
          if (next) setViewing(next);
        }}>{viewing ? <>
          <DialogTitle>{viewing.name}</DialogTitle>
          {viewing.kind === "video"
            ? <video key={viewing.id} src={file(viewing)} poster={viewing.thumb ? file(viewing, "?miniatura=1") : undefined} controls playsInline preload="metadata" />
            // eslint-disable-next-line @next/next/no-img-element -- vem do Drive, sem tamanho conhecido
            : <img key={viewing.id} src={file(viewing)} alt={viewing.name} />}
          <footer>
            <span>{pieces.length > 1 && step >= 0 ? <><button type="button" className="pc-manage" disabled={!step} onClick={() => setViewing(pieces[step - 1])}>Anterior</button><button type="button" className="pc-manage" disabled={step === pieces.length - 1} onClick={() => setViewing(pieces[step + 1])}>Próximo</button><small>{step + 1} de {pieces.length}</small></> : null}</span>
            <a className="pc-manage" href={file(viewing, "?baixar=1")}><Download size={15} /> Baixar</a>
          </footer>
        </> : null}</DialogContent>
      </Dialog>
    </section>
  );
}

function Trail({ place, href, last }: { place: DrivePlace; href: string; last: boolean }) {
  return last ? <b aria-current="page">{place.name}</b> : <><Link href={href} scroll={false} prefetch={false}>{place.name}</Link><ChevronRight size={14} aria-hidden /></>;
}
function Thumb({ src, video }: { src: string; video: boolean }) {
  const [failed, setFailed] = useState(!src);
  return <>
    {/* eslint-disable-next-line @next/next/no-img-element -- vem do Drive, sem tamanho conhecido */}
    {failed ? null : <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />}
    {video ? <i><Play size={16} fill="currentColor" /></i> : failed ? <File size={22} /> : null}
  </>;
}
function LinkDrive({ project, drives, canLink, save }: { project: Project; drives: DrivePlace[]; canLink: boolean; save: (id: string) => Promise<string | void> }) {
  const [id, setId] = useState(suggestDrive(project.name, drives)?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  return (
    <section className="mg-paper pf">
      <ManagementEmpty icon={HardDrive} title="Qual é o drive deste cliente?" detail={!canLink ? "Quem planeja o projeto escolhe o drive compartilhado, e os arquivos aparecem aqui." : drives.length ? "Escolha uma vez. Depois disso, toda a equipe do projeto abre os arquivos por aqui." : "O sistema ainda não foi convidado para nenhum drive compartilhado. Adicione o e-mail dele como Leitor no drive do cliente."} />
      {canLink && drives.length ? <div className="pf-link">
        <ProjectSelect label="Escolha o drive" value={id} options={drives.map((drive) => ({ value: drive.id, label: drive.name }))} change={setId} />
        <button type="button" className="os-new" disabled={!id || busy} onClick={async () => { setBusy(true); setProblem((await save(id)) || ""); setBusy(false); }}>{busy ? "Ligando…" : "Usar este drive"}</button>
      </div> : null}
      {problem ? <p role="alert" className="pc-danger">{problem}</p> : null}
    </section>
  );
}
