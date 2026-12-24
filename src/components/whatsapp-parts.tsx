"use client";
// As peças da comunicação, iguais no projeto e na área geral.
import { CheckCheck, Minus, Plus } from "lucide-react";
import type { ReactNode } from "react";

export function WhatsappIcon() {
  return (
    <span className="mg-wa-icon">
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
        <path d="M3 21l1.3-4.6A9.4 9.4 0 1 1 8 20Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path
          fill="currentColor"
          d="M7.8 6.9c.4-.4 1.3-.4 1.6.1l1 2.3c.2.5-.2.9-.8 1.5-.4.4 1 2.4 3.2 3.3.4.2.6.1 1-.4l.7-.9c.3-.3.6-.3 1-.1l2 1c.5.2.4.8.3 1.3-.4 1.8-2.6 2.1-3.8 1.7-3.4-1-6.2-3.9-7.1-6.3-.5-1.3 0-2.8.9-3.5Z"
        />
      </svg>
    </span>
  );
}

/** O texto como o WhatsApp mostra: *negrito* e links. */
export function ChatText({ children }: { children: string }) {
  return (
    <div className="mg-chat">
      {children.split(/(\*[^*\n]+\*|https?:\/\/[^\s]+)/g).map((part, i) =>
        part.length > 2 && part.startsWith("*") && part.endsWith("*") ? (
          <strong key={i}>{part.slice(1, -1)}</strong>
        ) : part.startsWith("http") ? (
          <u key={i}>{part}</u>
        ) : (
          part
        ),
      )}
    </div>
  );
}

export function PhonePreview({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="mg-phone" aria-label="Prévia da mensagem">
      <div>
        <span>{title.slice(0, 1)}</span>
        <strong>{title}</strong>
      </div>
      {children}
    </aside>
  );
}

export function ChatBubble({ text, media }: { text: string; media?: ReactNode }) {
  return (
    <div className="mg-bubble">
      {media}
      <ChatText>{text}</ChatText>
      <span>
        <CheckCheck size={15} />
      </span>
    </div>
  );
}

export function Stepper({
  label,
  value,
  min,
  max,
  unit,
  change,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  change: (value: number) => void;
  disabled?: boolean;
}) {
  const choose = (next: number) => change(Math.min(max, Math.max(min, Math.round(next) || min)));
  return (
    <div className="mg-stepper">
      <button
        type="button"
        aria-label={"Diminuir " + label.toLowerCase()}
        disabled={disabled || value <= min}
        onClick={() => choose(value - 1)}
      >
        <Minus size={15} />
      </button>
      <input
        aria-label={label}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        disabled={disabled}
        value={value || ""}
        onChange={(e) => change(Number(e.target.value))}
        onBlur={() => {
          if (value < min || value > max || !Number.isInteger(value)) choose(value);
        }}
      />
      <span>{unit}</span>
      <button
        type="button"
        aria-label={"Aumentar " + label.toLowerCase()}
        disabled={disabled || value >= max}
        onClick={() => choose(value + 1)}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

export function Switch({
  label,
  checked,
  change,
  disabled,
}: {
  label: string;
  checked: boolean;
  change: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      className="rl-switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => change(!checked)}
    >
      <i />
    </button>
  );
}
