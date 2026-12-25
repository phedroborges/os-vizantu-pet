"use client";
import { CalendarCheck2, Check } from "lucide-react";
import { dealWorth, KindIcon, stepWhen, type Act } from "@/components/crm-parts";
import { todayIso } from "@/lib/dates";
import { daysAdd } from "@/lib/finance/calculations";
import { contactTitle, openActivities } from "@/lib/crm/figures";
import type { CrmData } from "@/lib/crm/types";

export function CrmAgenda({ data, act, open }: { data: CrmData; act: Act; open: (id: string) => void }) {
  const today = todayIso();
  const [tomorrow, week] = [daysAdd(today, 1), daysAdd(today, 7)];
  const all = data.deals.flatMap((deal) => openActivities(deal).map((item) => ({ item, deal }))).sort((a, b) => (a.item.dueOn + (a.item.dueTime ?? "99")).localeCompare(b.item.dueOn + (b.item.dueTime ?? "99")));
  const groups = [
    { label: "Atrasado", late: true, items: all.filter(({ item }) => item.dueOn < today) },
    { label: "Hoje", items: all.filter(({ item }) => item.dueOn === today) },
    { label: "Amanhã", items: all.filter(({ item }) => item.dueOn === tomorrow) },
    { label: "Próximos dias", items: all.filter(({ item }) => item.dueOn > tomorrow && item.dueOn <= week) },
    { label: "Depois", items: all.filter(({ item }) => item.dueOn > week) },
  ].filter((group) => group.items.length);
  if (!groups.length) return <div className="rl-empty pl-surface"><CalendarCheck2 size={30} /><h2>Nada marcado</h2><p>Abra um lead e marque o próximo passo. Ele aparece aqui no dia certo.</p></div>;
  return (
    <div className="crm-agenda">
      {groups.map((group) => (
        <section className="pl-surface" key={group.label}>
          <h2 data-late={group.late}>{group.label} <small>{group.items.length}</small></h2>
          <ul>
            {group.items.map(({ item, deal }) => (
              <li key={item.id}>
                <button type="button" className="crm-check" aria-label={`Concluir ${item.title}`} title="Concluir" onClick={() => void act({ action: "concluir", activityId: item.id })}><Check size={14} /></button>
                <button type="button" onClick={() => open(deal.id)}>
                  <span className="cm-cell"><strong>{item.title}</strong><small><KindIcon kind={item.kind} size={13} /> {stepWhen(item, today)}</small></span>
                  <span className="cm-cell"><strong>{contactTitle(deal.contact)}</strong><small>{data.stages.find((stage) => stage.id === deal.stageId)?.name}{dealWorth(deal) ? ` · ${dealWorth(deal)}` : ""}</small></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
