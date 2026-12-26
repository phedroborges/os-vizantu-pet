"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AutoTextarea } from "@/components/auto-textarea";
import { LiveMarkdownEditor } from "@/components/live-markdown-editor";
import { renderMarkdownLite } from "@/components/markdown-lite";
import { imageMarkdown, imagesFromTransfer, uploadImageFile } from "@/lib/upload-image";

/** Onde a imagem entra no texto de agora, que pode ter mudado desde que foi colada. */
export function placeFor(pasted: string, current: string, start: number, end: number): { at: number; to: number } {
  // Colada no fim, fica no fim: não corta a frase que a pessoa continuou.
  if (start === pasted.length) return { at: current.length, to: current.length };
  if (current.startsWith(pasted.slice(0, start))) return { at: start, to: current.startsWith(pasted.slice(0, end)) ? end : start };
  const tail = pasted.length - end;
  if (current.endsWith(pasted.slice(end))) return { at: current.length - tail, to: current.length - tail };
  return { at: current.length, to: current.length };
}

// Campo de texto das seções da descrição. Um <textarea> não consegue mostrar
// **negrito** formatado, então o campo tem dois estados: parado ele renderiza o
// markdown-lite; ao clicar (ou dar Tab até ele) vira o mesmo AutoTextarea de
// antes, com o texto cru, e sai da edição no blur.
//
// Só o modo de exibição é novo — a edição continua sendo textarea puro, então
// autosave, altura automática e o valor salvo no banco não mudam em nada.
//
// Imagem entra por Ctrl+V ou arrastando, direto no ponto do cursor: sobe pro
// storage e vira um ![](url) no texto. É por isso que a imagem fica ONDE foi
// colada, em vez de ir pra faixa de anexos no topo da tarefa.
//
// `renderView` deixa quem chama trocar SÓ a exibição por algo melhor que
// texto corrido — hoje, o roteiro de vídeo virando tabela. Devolvendo null
// ele cai no markdown-lite de sempre, e a edição continua sendo o mesmo
// textarea com o mesmo texto cru: a tabela é uma leitura do texto, nunca um
// segundo lugar onde o roteiro é guardado.
export function RichTextField({
  value,
  onChange,
  onError,
  placeholder,
  disabled,
  className,
  maxLength,
  renderView,
  alwaysEditing = false,
}: {
  value: string;
  onChange: (value: string) => void;
  onError?: (message: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  maxLength?: number;
  renderView?: (value: string) => ReactNode | null;
  /** Mantém o textarea exposto, sem exigir um clique para começar a editar. */
  alwaysEditing?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  // A imagem demora a subir e a pessoa continua escrevendo: quando ela chega, vale
  // o texto de agora, não o da hora em que foi colada.
  const latest = useRef({ value, onChange });
  useEffect(() => { latest.current = { value, onChange }; }, [value, onChange]);

  // Entrou em edição: foca e deixa o cursor no fim, em vez de selecionar tudo
  // (um Ctrl+A acidental não apaga um roteiro inteiro).
  useEffect(() => {
    if (!editing) return;
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  // Insere as imagens na posição pedida, mantendo cada uma em linha própria.
  // O texto ao redor é preservado: o que estava selecionado é substituído,
  // igual a colar qualquer outra coisa.
  async function insertImages(files: File[], start: number, end: number) {
    const pasted = value;
    setIsUploading(true);
    try {
      const urls: string[] = [];
      for (const file of files) urls.push(await uploadImageFile(file));

      const { value: current, onChange: write } = latest.current;
      const { at, to } = placeFor(pasted, current, start, end);
      const before = current.slice(0, at);
      const after = current.slice(to);
      const prefix = !before || before.endsWith("\n") ? "" : "\n";
      const suffix = !after || after.startsWith("\n") ? "" : "\n";
      const snippet = `${prefix}${urls.map(imageMarkdown).join("\n")}${suffix}`;
      // Cursor logo depois da imagem — dá pra continuar escrevendo sem
      // precisar clicar de novo no lugar certo. Quem já escrevia mais adiante
      // continua onde estava.
      const typing = ref.current?.selectionEnd ?? to;
      const caret = typing < at ? typing : Math.max(typing, to) + snippet.length - (to - at);
      write(before + snippet + after);
      window.requestAnimationFrame(() => ref.current?.setSelectionRange(caret, caret));
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Não foi possível enviar a imagem.");
    } finally {
      setIsUploading(false);
    }
  }

  function onPaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const files = imagesFromTransfer(event.clipboardData);
    if (!files.length) return; // Colar texto segue sendo colar texto.
    event.preventDefault();
    const el = event.currentTarget;
    insertImages(files, el.selectionStart, el.selectionEnd);
  }

  function onDrop(event: React.DragEvent) {
    const files = imagesFromTransfer(event.dataTransfer);
    setIsDragging(false);
    if (!files.length) return;
    event.preventDefault();
    // Soltar no textarea usa o ponto onde o cursor parou durante o arrasto;
    // soltar na prévia (fora de edição) anexa no fim do que já está escrito.
    const el = ref.current;
    const at = editing && el ? el.selectionStart : value.length;
    const to = editing && el ? el.selectionEnd : value.length;
    insertImages(files, at, to);
  }

  function onDragOver(event: React.DragEvent) {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    setIsDragging(true);
  }

  const dropProps = disabled
    ? {}
    : { onDrop, onDragOver, onDragLeave: () => setIsDragging(false) };
  const stateClass = `${isDragging ? " is-drop-target" : ""}${isUploading ? " is-uploading" : ""}`;
  const isInteractiveChild = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest("a, button, input, select, textarea"));

  if (alwaysEditing && !disabled) {
    return <LiveMarkdownEditor
      className={className}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      onFiles={(files) => insertImages(files, value.length, value.length)}
    />;
  }

  if (editing && !disabled) {
    return (
      <AutoTextarea
        ref={ref}
        className={`${className || ""}${stateClass}`}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        onPaste={onPaste}
        // Sair do campo enquanto a imagem sobe desmontaria o textarea no meio
        // do caminho e o cursor se perderia — o blur espera o upload acabar.
        onBlur={() => { if (!alwaysEditing && !isUploading) setEditing(false); }}
        {...dropProps}
      />
    );
  }

  const empty = !value.trim();
  const custom = empty ? null : renderView?.(value) ?? null;
  return (
    <div
      className={`${className || ""} rich-text-view${custom ? " has-custom-view" : ""}${empty ? " is-empty" : ""}${disabled ? " is-disabled" : ""}${stateClass}`}
      // Sem o disabled o campo continua alcançável por teclado, igual ao
      // textarea que ele substitui.
      tabIndex={disabled ? undefined : 0}
      role={disabled ? undefined : "textbox"}
      onClick={disabled ? undefined : (event) => { if (!isInteractiveChild(event.target)) setEditing(true); }}
      onFocus={disabled ? undefined : (event) => { if (event.target === event.currentTarget) setEditing(true); }}
      {...dropProps}
    >
      {empty ? placeholder : custom ?? renderMarkdownLite(value)}
    </div>
  );
}
