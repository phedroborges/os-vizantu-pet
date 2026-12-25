import type { TimerAction } from "./task-timer";

// O play responde na hora: um som curto e uma onda roxa que sai do botão e
// cobre a demanda inteira.

const SOUND_KEY = "vz:play-som";
export function soundOn(): boolean {
  try { return localStorage.getItem(SOUND_KEY) !== "nao"; } catch { return true; }
}
export function setSoundOn(on: boolean) {
  try { localStorage.setItem(SOUND_KEY, on ? "sim" : "nao"); } catch { /* vale só até recarregar */ }
}

type Note = { hz: number; at: number; length: number; gain: number };
// Notas de marimba: começar sobe um acorde, pausar desce, retomar sobe curto.
const NOTES: Record<TimerAction, Note[]> = {
  comecar: [
    { hz: 523.25, at: 0, length: 0.5, gain: 0.2 },
    { hz: 659.25, at: 0.075, length: 0.55, gain: 0.2 },
    { hz: 783.99, at: 0.15, length: 0.6, gain: 0.2 },
    { hz: 1046.5, at: 0.24, length: 1, gain: 0.24 },
  ],
  pausar: [
    { hz: 659.25, at: 0, length: 0.35, gain: 0.17 },
    { hz: 440, at: 0.1, length: 0.6, gain: 0.17 },
  ],
  retomar: [
    { hz: 587.33, at: 0, length: 0.35, gain: 0.18 },
    { hz: 880, at: 0.09, length: 0.7, gain: 0.2 },
  ],
};

export function scheduleNotes(context: BaseAudioContext, action: TimerAction, start = context.currentTime) {
  const out = context.createGain();
  out.gain.value = 0.7;
  out.connect(context.destination);
  for (const note of NOTES[action])
    // A nota e um brilho agudo que some antes: é o que dá o toque de madeira.
    for (const [ratio, level, fade] of [[1, 1, 1], [3.98, 0.22, 0.28]]) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      const at = start + note.at;
      osc.frequency.value = note.hz * ratio;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(note.gain * level, at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + note.length * fade);
      osc.connect(gain).connect(out);
      osc.start(at);
      osc.stop(at + note.length * fade + 0.02);
    }
}

let context: AudioContext | undefined;
function playSound(action: TimerAction) {
  if (!soundOn()) return;
  try {
    context ??= new AudioContext();
    void context.resume();
    scheduleNotes(context, action, context.currentTime + 0.01);
  } catch { /* sem áudio no aparelho, a animação basta */ }
}

/** A onda nasce no botão e preenche a demanda ([data-demanda]) em volta dele. */
function wave(button: HTMLElement) {
  const surface = button.closest<HTMLElement>("[data-demanda]");
  if (!surface?.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const box = surface.getBoundingClientRect();
  const from = button.getBoundingClientRect();
  const x = from.left + from.width / 2 - box.left;
  const y = from.top + from.height / 2 - box.top;
  const radius = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
  const layer = document.createElement("div");
  layer.className = "play-wave";
  layer.setAttribute("aria-hidden", "true");
  // Na lista, um filho direto da linha viraria coluna.
  (surface instanceof HTMLTableRowElement ? surface.cells[surface.cells.length - 1] : surface).append(layer);
  layer.animate(
    { clipPath: [`circle(${from.width / 2}px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
    { duration: 520, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" },
  );
  layer
    .animate({ opacity: [1, 0] }, { duration: 420, delay: 300, easing: "ease", fill: "forwards" })
    .finished.catch(() => undefined)
    .finally(() => layer.remove());
}

export function playEffect(action: TimerAction, button: HTMLElement) {
  playSound(action);
  if (action !== "pausar") wave(button);
}
