import type { ReactNode } from "react";
import { Check, Clock3, Lock, PenLine, RotateCcw, Send, type LucideIcon } from "lucide-react";
import type { ApprovalStep, StepTone } from "@/lib/client-steps";

const STEP_ICONS: Record<StepTone, LucideIcon> = {
  done: Check,
  client: Clock3,
  adjust: RotateCcw,
  ready: Send,
  missing: PenLine,
  locked: Lock,
  working: PenLine,
};

/** A trilha texto → material. É a mesma para a equipe (Planos) e para o cliente (portal). */
export function ApprovalSteps({ steps, children }: { steps: ApprovalStep[]; children?: ReactNode }) {
  return (
    <ol className="pl-steps">
      {steps.map(({ label, tone }, i) => {
        const StepIcon = STEP_ICONS[tone];
        return (
          <li key={i} data-tone={tone}>
            <i aria-hidden="true">
              <StepIcon size={14} />
            </i>
            <small>{i ? "Material" : "Texto"}</small>
            <strong>{label}</strong>
            {i === 1 ? children : null}
          </li>
        );
      })}
    </ol>
  );
}
