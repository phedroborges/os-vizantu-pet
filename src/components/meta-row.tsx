import type { ReactNode } from "react";

export function MetaRow({ icon, label, hint, children }: { icon: ReactNode; label: string; /** O "i" que explica o campo. */ hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="meta-row">
      <span className="meta-row-label">
        {icon}
        {label}
        {hint}
      </span>
      <div className="meta-row-value">{children}</div>
    </div>
  );
}
