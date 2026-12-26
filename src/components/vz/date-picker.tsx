"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays, X } from "lucide-react";
import { ptBR } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

function fromIso(value: string) {
  return value ? new Date(`${value}T12:00:00`) : undefined;
}
function toIso(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Selecionar data",
  className = "",
  disabled = false,
  min,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  /** O primeiro dia que pode ser escolhido. */
  min?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  function select(value: string) {
    onChange(value);
    setOpen(false);
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger disabled={disabled} className={`vz-date-picker ${value ? "has-value" : ""} ${className}`.trim()}>
        {children ?? (
          <>
            <CalendarDays size={13} />
            <span>{value ? fromIso(value)?.toLocaleDateString("pt-BR") : placeholder}</span>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="vz-date-picker__popover !w-auto !p-0">
        <Calendar
          mode="single"
          locale={ptBR}
          defaultMonth={fromIso(value)}
          disabled={min ? { before: fromIso(min)! } : undefined}
          startMonth={min ? fromIso(min) : undefined}
          selected={fromIso(value)}
          onSelect={(date) => date && select(toIso(date))}
        />
        {value ? (
          <button type="button" className="vz-date-picker__clear" onClick={() => select("")}>
            <X size={12} /> Limpar data
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
