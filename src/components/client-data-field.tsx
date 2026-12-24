"use client";
import { Field, Input } from "@/components/vz";
import { CLIENT_FIELDS, type ClientField, type ClientFieldInfo } from "@/lib/client-fields";

/** Um dado do cliente, com a máscara e o aviso de número errado. */
export function ClientDataField({ field, value, change, disabled, autoFocus }: { field: ClientField; value: string; change: (value: string) => void; disabled?: boolean; autoFocus?: boolean }) {
  const info: ClientFieldInfo = CLIENT_FIELDS[field];
  return (
    <div className="ct-cell" data-field={field} data-wide={info.wide}>
      <Field label={info.label} hint={info.hint} error={info.problem?.(value) || undefined}>
        <Input
          autoFocus={autoFocus}
          disabled={disabled}
          value={value}
          type={info.type}
          inputMode={info.numeric ? "numeric" : undefined}
          placeholder={info.placeholder}
          autoComplete="off"
          onChange={(e) => change(info.format ? info.format(e.target.value) : e.target.value)}
        />
      </Field>
    </div>
  );
}
