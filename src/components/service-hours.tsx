"use client";
// Os dias e horários em que a loja atende. O tempo de resposta só conta dentro deles.
import { CalendarPlus, X } from "lucide-react";
import { useState } from "react";
import { Shell } from "@/components/crm-dialogs";
import { TaskDatePicker } from "@/components/task-options";
import { Switch } from "@/components/vz";
import { shortDate } from "@/lib/contract-summary";
import type { OpeningHours } from "@/lib/service/analysis";
import { checkHours, fromClock, toClock, WEEK_DAYS } from "@/lib/service/hours";

type Row = { key: string; name: string; on: boolean; open: string; close: string };
const row = (key: string, name: string, span?: OpeningHours[string]): Row => ({ key, name, on: Boolean(span), open: toClock(span?.[0] ?? 480), close: toClock(span?.[1] ?? 1080) });

export default function ServiceHours({ hours, close, save }: { hours: OpeningHours; close: () => void; save: (hours: OpeningHours) => Promise<string | undefined> }) {
  const [week, setWeek] = useState(() => WEEK_DAYS.map(({ day, name }) => row(String(day), name[0].toUpperCase() + name.slice(1), hours[day])));
  const [dates, setDates] = useState(() => Object.keys(hours).filter((key) => key.length > 1).sort().map((key) => row(key, shortDate(key), hours[key])));
  async function submit() {
    const next = checkHours(Object.fromEntries([...week, ...dates].map((item) => [item.key, item.on ? [fromClock(item.open), fromClock(item.close)] : null])));
    if (!next) return "Confira os horários: a loja precisa abrir antes de fechar, e em pelo menos um dia da semana.";
    const problem = await save(next);
    if (!problem) close();
    return problem;
  }
  const lines = (list: Row[], set: (list: Row[]) => void, removable = false) => (
    <ul className="pc-hours">
      {list.map((item) => {
        const change = (patch: Partial<Row>) => set(list.map((other) => (other === item ? { ...item, ...patch } : other)));
        return (
          <li key={item.key} data-off={!item.on}>
            <Switch aria-label={`${item.name}: aberto`} checked={item.on} onChange={(event) => change({ on: event.target.checked })} />
            <b>{item.name}</b>
            {item.on ? (
              <span>
                <input type="time" required aria-label={`${item.name}: abre às`} value={item.open} onChange={(event) => change({ open: event.target.value })} />
                às
                <input type="time" required aria-label={`${item.name}: fecha às`} value={item.close} onChange={(event) => change({ close: event.target.value })} />
              </span>
            ) : <span>Fechado</span>}
            {removable && <button type="button" aria-label={`Tirar ${item.name}`} onClick={() => set(list.filter((other) => other !== item))}><X size={16} /></button>}
          </li>
        );
      })}
    </ul>
  );
  return (
    <Shell title="Horário de atendimento" intro="O tempo de resposta conta só dentro destes horários." action="Salvar horário" close={close} submit={submit}>
      {lines(week, setWeek)}
      <h4 className="pc-hourshead">Feriados e dias diferentes</h4>
      {lines(dates, setDates, true)}
      <TaskDatePicker title="Dia diferente" value="" onChange={(day) => day && !dates.some((item) => item.key === day) && setDates([...dates, row(day, shortDate(day), null)].sort((a, b) => a.key.localeCompare(b.key)))}>
        <CalendarPlus size={16} /> Adicionar dia
      </TaskDatePicker>
    </Shell>
  );
}
