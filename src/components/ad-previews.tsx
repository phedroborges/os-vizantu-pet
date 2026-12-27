"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { coverFromFile, coverFromSource } from "@/lib/results/ad-frame";
import { ImagePlus, ChevronLeft, ChevronRight, Maximize2, Play, X } from "lucide-react";
import type { AdPreview } from "@/lib/results/types";

type Row = {
  name: string;
  preview?: AdPreview | null;
  cells: { label: string; value: string; detail?: string }[];
};

export function AdPreviews({
  rows: source,
  title,
  children,
  endpoint,
  onCover,
}: {
  endpoint?: string;
  onCover?: (key: string, poster: string) => void;
  rows: Row[];
  title: string;
  children: (label: (index: number) => ReactNode) => ReactNode;
}) {
  const router = useRouter();
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [message, notify] = useState("");
  const [busy, setBusy] = useState("");
  const [selected, select] = useState<number | null>(null);
  const [failed, fail] = useState<string[]>([]);
  const rows = source.map((row) => {
    const key = row.preview?.key;
    return key && covers[key] ? { ...row, preview: { ...row.preview, poster: covers[key] } } : row;
  });
  const list = rows.flatMap(({ preview }, i) => (preview?.poster && !failed.includes(preview.poster) ? [i] : []));
  const attempted = useRef(new Set<string>());
  async function save(key: string, poster: string) {
    if (endpoint) {
      const result = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, poster }),
      });
      if (!result.ok) throw new Error("Falha ao salvar");
      if (endpoint.startsWith("/design-system/")) router.refresh();
      onCover?.(key, poster);
    }
    setCovers((old) => ({ ...old, [key]: poster }));
  }
  // O cliente também pode visualizar o primeiro quadro, sem escrever no servidor.
  useEffect(() => {
    for (const { preview } of rows) {
      if (!preview?.key || attempted.current.has(preview.key)) continue;
      const unavailable = !preview.poster || failed.includes(preview.poster);
      const temporary = endpoint && preview.poster?.startsWith("https://");
      if (!(unavailable && preview.video) && !temporary) continue;
      const key = preview.key;
      attempted.current.add(key);
      void coverFromSource(preview)
        .then((poster) => save(key, poster))
        .catch(() => {
          if (endpoint) notify("Algumas capas não foram salvas. Confira a mídia do anúncio.");
        });
    }
  });
  async function upload(key: string, file: File) {
    setBusy(key);
    notify("");
    try {
      await save(key, await coverFromFile(file));
    } catch {
      notify("Não foi possível salvar a capa. Tente uma imagem ou vídeo compatível.");
    } finally {
      setBusy("");
    }
  }
  const missing = rows.filter(({ preview }, i) => preview?.key && !list.includes(i)).length;
  const active = selected === null ? undefined : rows[selected];
  const index = selected === null ? -1 : list.indexOf(selected);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (active && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      dialog.current.querySelector<HTMLButtonElement>(".ad-close")?.focus({ preventScroll: true });
    }
  }, [active]);
  const step = (delta: number) => select(list[(index + delta + list.length) % list.length]);
  return (
    <>
      {endpoint && missing > 0 && (
        <p className="ad-pending">
          {missing === 1 ? "1 anúncio sem capa" : missing + " anúncios sem capa"} · Escolha uma imagem ou vídeo na linha
          do anúncio. Só a capa será salva.
        </p>
      )}
      {message && (
        <p role="alert" className="pc-danger">
          {message}
        </p>
      )}
      {list.length > 0 && (
        <div className="ad-strip" role="group" aria-label={"Prévias · " + title}>
          {list.map((i) => {
            const media = rows[i].preview!;
            return (
              <button key={i} type="button" onClick={() => select(i)} aria-label={"Ver prévia de " + rows[i].name}>
                <span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={media.poster}
                    alt=""
                    loading="lazy"
                    onError={() => fail((prev) => [...prev, media.poster!])}
                  />
                  {media.video ? <Play size={15} fill="currentColor" /> : <Maximize2 size={15} />}
                </span>
                {media.title || rows[i].name}
              </button>
            );
          })}
        </div>
      )}
      {children((i) =>
        list.includes(i) ? (
          <button className="ad-link" type="button" onClick={() => select(i)} aria-label={"Abrir " + rows[i].name}>
            {rows[i].preview?.video ? <Play size={13} fill="currentColor" /> : <Maximize2 size={13} />}
            {rows[i].name}
          </button>
        ) : endpoint && rows[i].preview?.key ? (
          <span className="ad-empty">
            {rows[i].name}
            <label>
              <ImagePlus size={14} />
              {busy === rows[i].preview?.key ? "Salvando…" : "Adicionar capa"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,video/*"
                disabled={!!busy}
                aria-label={"Adicionar capa a " + rows[i].name}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void upload(rows[i].preview!.key!, file);
                  e.target.value = "";
                }}
              />
            </label>
          </span>
        ) : (
          rows[i].name
        ),
      )}
      {active?.preview && (
        <dialog
          ref={dialog}
          className="ad-view"
          aria-label={"Prévia de " + active.name}
          onClose={() => select(null)}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close();
          }}
          onKeyDown={(e) => {
            if ((e.target as HTMLElement).tagName === "VIDEO") return;
            if (e.key === "ArrowLeft") step(-1);
            if (e.key === "ArrowRight") step(1);
          }}
        >
          <div>
            <AdMedia key={active.preview.poster} media={active.preview} name={active.name} />
            <div className="ad-caption">
              <button
                className="ad-close"
                type="button"
                aria-label="Fechar prévia"
                onClick={() => dialog.current?.close()}
              >
                <X size={19} />
              </button>
              <div aria-live="polite">
                <span>{title}</span>
                <h3>{active.preview.title || active.name}</h3>
                {active.preview.title && <small>{active.name}</small>}
                <dl>
                  {active.cells.map(({ label, value, detail }) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>
                        {value}
                        {detail && <small>{detail}</small>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              {list.length > 1 && (
                <div className="ad-pager">
                  <button type="button" aria-label="Prévia anterior" onClick={() => step(-1)}>
                    <ChevronLeft size={18} />
                  </button>
                  {index + 1} de {list.length}
                  <button type="button" aria-label="Próxima prévia" onClick={() => step(1)}>
                    <ChevronRight size={18} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

function AdMedia({ media, name }: { media: AdPreview; name: string }) {
  const [error, setError] = useState(false);
  return (
    <div className="ad-media">
      {media.video && !error ? (
        <video
          aria-label={"Trecho sem áudio · " + name}
          src={media.video}
          poster={media.poster}
          autoPlay
          muted
          playsInline
          controls
          onError={() => setError(true)}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt={name} src={media.poster} />
      )}
      {error && <span role="status">Vídeo indisponível</span>}
    </div>
  );
}
