"use client";

import { ChevronLeft, ChevronRight, ExternalLink, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DriveMedia } from "@/lib/drive-media";

async function fetchMaterial(taskId: string, signal: AbortSignal): Promise<DriveMedia[]> {
  const response = await fetch("/api/c/material?taskId=" + encodeURIComponent(taskId), { signal });
  return response.ok ? ((await response.json()).files ?? []) : [];
}

/** A capa fica por cima até a pessoa dar play: o Drive só entrega a imagem sem
 * o endereço de origem, e o `poster` do vídeo não permite pedir assim. */
function ClientVideo({ file, src, onUnplayable }: { file: DriveMedia; src: string; onUnplayable: () => void }) {
  const [started, setStarted] = useState(false);
  const [cover, setCover] = useState(Boolean(file.poster));
  const video = useRef<HTMLVideoElement>(null);
  return (
    <div className="cd-video">
      <video
        ref={video}
        src={src}
        aria-label={file.name}
        controls={started}
        playsInline
        preload="metadata"
        onPlay={(e) => {
          setStarted(true);
          e.currentTarget.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
        }}
        onError={onUnplayable}
      />
      {started ? null : (
        <button
          type="button"
          aria-label="Assistir ao vídeo"
          onClick={() => {
            setStarted(true);
            video.current?.play().catch(() => {});
          }}
        >
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- a capa vem do Drive do cliente
            <img src={file.poster} alt="" referrerPolicy="no-referrer" onError={() => setCover(false)} />
          ) : null}
          <i>
            <Play size={26} fill="currentColor" />
          </i>
        </button>
      )}
    </div>
  );
}

/** A arte e o vídeo da pasta do Drive, dentro do portal. Se a pasta não puder
 * ser lida, sobra o botão de abrir no Drive: o cliente nunca fica sem ver. */
export function ClientMaterial({
  taskId,
  link,
  format,
  sample,
}: {
  taskId: string;
  link: string;
  format: string;
  /** Arquivos de exemplo da prévia local. */
  sample?: DriveMedia[];
}) {
  const [loaded, setLoaded] = useState<DriveMedia[] | null>(null);
  const [broken, setBroken] = useState<string[]>([]);
  // Formato que o aparelho não toca: fica o player do Google.
  const [unplayable, setUnplayable] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    fetchMaterial(taskId, controller.signal)
      .then(setLoaded)
      .catch(() => {
        if (!controller.signal.aborted) setLoaded([]);
      });
    return () => controller.abort();
  }, [taskId, sample]);
  const files = (sample ?? loaded)?.filter((file) => !broken.includes(file.id));
  function go(to: number) {
    const el = strip.current;
    el?.scrollTo({ left: to * el.clientWidth, behavior: "smooth" });
  }
  return (
    <div className="cd-material">
      {!files ? (
        <div className="cd-material-loading" role="status">
          Carregando o material…
        </div>
      ) : files.length ? (
        <figure>
          <div
            className="cd-material-strip"
            ref={strip}
            onScroll={(e) =>
              setIndex(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))
            }
          >
            {files.map((file, i) =>
              file.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- a imagem vem do Drive do cliente
                <img
                  key={file.id}
                  src={file.src}
                  alt={file.name}
                  loading={i ? "lazy" : "eager"}
                  referrerPolicy="no-referrer"
                  onError={() => setBroken((current) => [...current, file.id])}
                />
              ) : file.kind === "video" && !unplayable.includes(file.id) ? (
                <ClientVideo
                  key={file.id}
                  file={file}
                  src={file.stream ?? `/api/c/material/video?${new URLSearchParams({ taskId, id: file.id })}`}
                  onUnplayable={() => setUnplayable((current) => [...current, file.id])}
                />
              ) : (
                <iframe
                  key={file.id}
                  src={file.src}
                  title={file.name}
                  loading={i ? "lazy" : "eager"}
                  allow="autoplay; fullscreen"
                />
              ),
            )}
          </div>
          {files.length > 1 ? (
            <figcaption>
              <button type="button" aria-label="Arquivo anterior" disabled={index <= 0} onClick={() => go(index - 1)}>
                <ChevronLeft size={18} />
              </button>
              <span>
                {Math.min(index + 1, files.length)} de {files.length}
              </span>
              <button
                type="button"
                aria-label="Próximo arquivo"
                disabled={index >= files.length - 1}
                onClick={() => go(index + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </figcaption>
          ) : null}
        </figure>
      ) : null}
      <a
        className={files?.length === 0 ? "cd-material-link" : "cd-material-open"}
        href={link}
        target="_blank"
        rel="noreferrer"
      >
        <ExternalLink size={files?.length === 0 ? 16 : 14} />
        {files?.length === 0 ? (
          <span>
            <strong>Abrir material para revisar</strong>
            <small>Confira o {format} antes de responder.</small>
          </span>
        ) : (
          "Abrir no Drive"
        )}
      </a>
    </div>
  );
}
